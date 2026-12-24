import {
  ImageEncoder,
  LabelType,
  NiimbotBluetoothClient,
  NiimbotSerialClient,
  PageColorType,
  PrinterModel,
  modelsLibrary,
  type CombinedRfidInfo,
  type EncodedImage,
  type NiimbotAbstractClient,
  type PrintPacketProgressEvent,
  type PrintProgressEvent,
  type PrintTaskName,
  type PrinterModelMeta,
} from "@mmote/niimbluelib";
import { Capacitor } from "@capacitor/core";
import { DemoClient } from "./demo";
import { IosWebClient, isIos } from "./ios-web";
import { BUILTIN_FORMATS, type LabelFormat } from "./model";
import type { KnownRoll } from "./store";

export type Transport = "bluetooth" | "usb" | "demo";

export const transports = (): Transport[] => {
  const list: Transport[] = [];
  if (Capacitor.isNativePlatform() || NiimbotBluetoothClient.isAvailable()) list.push("bluetooth");
  if (!Capacitor.isNativePlatform() && "serial" in navigator) list.push("usb");
  if (new URLSearchParams(location.search).has("demo")) list.push("demo");
  return list;
};

export const createClient = async (t: Transport): Promise<NiimbotAbstractClient> => {
  if (t === "demo") return new DemoClient(new URLSearchParams(location.search).get("demo") || undefined);
  if (t === "usb") return new NiimbotSerialClient();
  if (Capacitor.isNativePlatform()) return new (await import("./ble-native")).NativeBleClient();
  return isIos ? new IosWebClient() : new NiimbotBluetoothClient();
};

/** Wat er over de geplaatste rol bekend is. */
export interface Roll {
  barcode?: string;
  used?: number;
  total?: number;
  type?: LabelType;
  /** Formaat, als de rol eerder gekozen is of de printer het zelf doorgeeft. */
  format?: LabelFormat;
}

export const identifyRoll = (info: CombinedRfidInfo, known: KnownRoll[]): Roll => {
  const tag = info.labelRfidInfo;
  const paper = info.paperInfo;
  const roll: Roll = {};
  if (tag?.tagPresent) {
    roll.barcode = tag.barCode || undefined;
    if (tag.usedPaper >= 0) roll.used = tag.usedPaper;
    if (tag.allPaper > 0) roll.total = tag.allPaper;
    if (LabelType[tag.consumablesType] && tag.consumablesType !== LabelType.Invalid) roll.type = tag.consumablesType;
  }
  roll.format = known.find((k) => k.barcode === roll.barcode)?.format;
  if (!roll.format && paper?.valid && paper.paperWidth && paper.paperHeight) {
    const [w, h] = [paper.paperWidth, paper.paperHeight];
    const type = roll.type ?? paper.paperType ?? LabelType.WithGaps;
    const match = BUILTIN_FORMATS.find((f) => f.w === w && f.h === h && f.type === type);
    // Een kleur is niet uit de printer te lezen; bij meerdere kleuren telt alleen het formaat.
    roll.format = match ?? { id: `detected-${w}x${h}`, name: "detected", w, h, type, color: "#ffffff", custom: true };
  }
  return roll;
};

/** Modelnummer 256 hoort bij meerdere printers; de B3S is daarvan de gangbare, niimbluelib kiest de eerste. */
export const findModel = (id: number | undefined): PrinterModelMeta | undefined => {
  const matches = modelsLibrary.filter((m) => id !== undefined && m.id.includes(id));
  return matches.find((m) => m.model === PrinterModel.B3S) ?? matches[0];
};

/**
 * De gewone B3S (256, 260, 262) geeft geen rolgegevens door: op elke RFID-vraag antwoordt hij "niet ondersteund",
 * en ook in de modellenlijst van Niimbot staat hij zonder RFID. De B3S_P (272) en B3S_A (275) staan er met RFID.
 */
export const readsRolls = (id: number | undefined): boolean => id === undefined || ![256, 260, 262].includes(id);

/** De B3S heeft in niimbluelib geen vast profiel; volgens gebruikers werkt B1. */
export const FALLBACK_PROFILE: PrintTaskName = "B1";

export interface PrintJob {
  /** Een functie wordt pas uitgevoerd als de pagina aan de beurt is, zodat een lange reeks weinig geheugen vraagt. */
  pages: (HTMLCanvasElement | (() => Promise<HTMLCanvasElement>))[];
  /** Aantal exemplaren per pagina. */
  copies: number;
  density: number;
  labelType: LabelType;
  profile: PrintTaskName;
  onProgress: (percent: number) => void;
  /** Stopt meteen, ook midden in een label. */
  signal: AbortSignal;
  /** Meldt na elk label hoeveel er klaar zijn. Het volgende label vertrekt dan pas als het vorige gedrukt is. */
  onPrinted?: (labels: number) => void;
  /** Stopt na het label dat bezig is; enkel samen met onPrinted. */
  finishAfter?: AbortSignal;
}

/** Bij deze profielen is de paginateller van de printer niet tussendoor op te vragen. */
const NO_PAGE_STATUS: PrintTaskName[] = ["B21_V1", "D11_V1", "B21_L2B"];

/**
 * Het protocol geeft het aantal herhalingen van een lijn door in één byte. niimbluelib splitst langere
 * stukken niet, waardoor een groot leeg of zwart vlak (meer dan 255 lijnen, 32 mm) fout zou afdrukken.
 */
export const splitRuns = (image: EncodedImage): EncodedImage => ({
  ...image,
  rowsData: image.rowsData.flatMap((row) => {
    const parts = [];
    for (let done = 0; done < row.repeat; done += 255) {
      parts.push({ ...row, rowNumber: row.rowNumber + done, repeat: Math.min(255, row.repeat - done) });
    }
    return row.repeat > 255 ? parts : [row];
  }),
});

/** Zo lang mag de printer niets van zich laten horen voor we het afdrukken stopzetten. */
const STALL_MS = 15_000;

export const print = async (client: NiimbotAbstractClient, job: PrintJob): Promise<void> => {
  const total = job.pages.length * job.copies;
  let fail!: (e: Error) => void;
  const stopped = new Promise<never>((_, reject) => (fail = reject));
  stopped.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = "";
  let printed = 0;
  const alive = (state: string) => {
    if (state === last) return;
    last = state;
    clearTimeout(timer);
    timer = setTimeout(() => fail(new Error("stalled")), STALL_MS);
  };
  const onSend = (e: PrintPacketProgressEvent) => {
    alive(`send ${e.progress}`);
    job.onProgress(Math.round(job.onPrinted ? ((printed + e.progress / 200) / total) * 100 : e.progress * 0.5));
  };
  const onPrint = (e: PrintProgressEvent) => {
    alive(`print ${e.page} ${e.pagePrintProgress} ${e.pageFeedProgress}`);
    if (!job.onPrinted) job.onProgress(50 + Math.min(50, Math.round((e.page / total) * 50)));
  };
  const onDisconnect = () => fail(new Error("disconnected"));
  const onAbort = () => fail(new Error("cancelled"));

  client.stopHeartbeat();
  client.on("printpacketprogress", onSend);
  client.on("printprogress", onPrint);
  client.on("disconnect", onDisconnect);
  job.signal.addEventListener("abort", onAbort);
  if (client instanceof DemoClient) client.expectPages(total);

  /** De meeste profielen wachten enkel op het einde van de hele opdracht; dit wacht op één label. */
  const pageDone = (page: number) => {
    client.protocol.setPacketTimeout(8_000);
    return client.protocol.waitUntilPrintFinishedByStatusPoll(page, 200).finally(() => client.protocol.setDefaultPacketTimeout());
  };

  const run = async () => {
    const task = client.protocol.newPrintTask(job.profile, {
      totalPages: total,
      density: job.density,
      labelType: job.labelType,
      statusPollIntervalMs: 200,
      statusTimeoutMs: 8_000,
      pageColor: PageColorType.SingleColor,
    });
    await task.printInit();
    for (const [i, source] of job.pages.entries()) {
      alive(`page ${i}`);
      const page = typeof source === "function" ? await Promise.race([source(), stopped]) : source;
      const image = splitRuns(ImageEncoder.encodeCanvas(page, PageColorType.SingleColor, "top"));
      await Promise.race([task.printPage(image, job.copies), stopped]);
      if (job.onPrinted && client instanceof DemoClient) client.expectPages(printed + job.copies);
      await Promise.race([task.waitForPageFinished(), stopped]);
      if (!job.onPrinted) continue;
      const sent = printed + job.copies;
      if (!NO_PAGE_STATUS.includes(job.profile)) await Promise.race([pageDone(sent), stopped]);
      printed = sent;
      job.onProgress(Math.round((printed / total) * 100));
      job.onPrinted(printed);
      if (job.finishAfter?.aborted) return;
    }
    await Promise.race([task.waitForFinished(), stopped]);
  };

  try {
    alive("start");
    await Promise.race([run(), stopped]);
  } finally {
    clearTimeout(timer);
    // Ook na een fout: anders blijft de printer in de afdrukstand staan.
    if (client.isConnected()) {
      await client.protocol.printEnd().catch((e: unknown) => console.warn("printEnd", e));
      client.startHeartbeat();
    }
    client.off("printpacketprogress", onSend);
    client.off("printprogress", onPrint);
    client.off("disconnect", onDisconnect);
    job.signal.removeEventListener("abort", onAbort);
  }
};
