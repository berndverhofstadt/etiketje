import { LabelType, type RawPacketSentEvent } from "@mmote/niimbluelib";
import { expect, test } from "vitest";
import { DemoClient } from "../src/lib/demo";
import { BUILTIN_FORMATS } from "../src/lib/model";
import { findModel, identifyRoll, print, readsRolls } from "../src/lib/printer";
import { dither, threshold } from "../src/lib/raster";

type Black = (x: number, y: number) => boolean;
const fakeCanvas = (width: number, height: number, black: Black): HTMLCanvasElement => {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (black(x, y)) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { width, height, getContext: () => ({ getImageData: () => ({ data, width, height }) }) } as never;
};

const job = (pages: HTMLCanvasElement[], copies = 1) => ({
  pages, copies, density: 3, labelType: LabelType.WithGaps, profile: "B1" as const,
  onProgress: () => {}, signal: new AbortController().signal,
});

/** Bouwt het beeld opnieuw op uit de verstuurde pakketten, zoals de printer dat doet. */
const decode = (packets: Uint8Array[], width: number, height: number): string[] => {
  const rows = Array.from({ length: height }, () => "?".repeat(width));
  for (const p of packets) {
    const [cmd, data] = [p[2], p.slice(4, 4 + p[3])];
    const at = (data[0] << 8) | data[1];
    let bits: string | undefined;
    let repeat = 0;
    if (cmd === 0x84) [bits, repeat] = ["0".repeat(width), data[2]];
    if (cmd === 0x85) [bits, repeat] = [[...data.slice(6)].map((b) => b.toString(2).padStart(8, "0")).join(""), data[5]];
    if (cmd === 0x83) {
      const on = new Set<number>();
      for (let i = 6; i < data.length; i += 2) on.add((data[i] << 8) | data[i + 1]);
      bits = Array.from({ length: width }, (_, i) => (on.has(i) ? "1" : "0")).join("");
      repeat = data[5];
    }
    if (bits) for (let r = 0; r < repeat; r++) rows[at + r] = bits;
  }
  return rows;
};

const connect = async (barcode?: string) => {
  const client = new DemoClient(barcode);
  const packets: Uint8Array[] = [];
  await client.connect();
  client.on("rawpacketsent", (e: RawPacketSentEvent) => packets.push(e.data));
  return { client, packets };
};

test("een lang label met grote vlakken komt pixel voor pixel aan", async () => {
  const [w, h] = [200, 608];
  // Meer dan 255 gelijke zwarte lijnen, dan meer dan 255 lege, en onderaan losse punten.
  const black: Black = (x, y) => (y < 290 ? x >= 16 && x < 40 : y >= 600 && x === y - 600);
  const { client, packets } = await connect();
  await print(client, job([fakeCanvas(w, h, black)]));
  await client.disconnect();
  const expected = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (black(x, y) ? "1" : "0")).join(""));
  expect(decode(packets, w, h)).toEqual(expected);
});

test("exemplaren en pagina's worden goed doorgegeven", async () => {
  const { client, packets } = await connect();
  const page = fakeCanvas(16, 8, (x) => x < 8);
  await print(client, job([page, page], 3));
  await client.disconnect();
  const start = packets.find((p) => p[2] === 0x01)!;
  expect((start[4] << 8) | start[5]).toBe(6);
  const sizes = packets.filter((p) => p[2] === 0x13).map((p) => [...p.slice(4, 10)]);
  expect(sizes).toEqual([[0, 8, 0, 16, 0, 3], [0, 8, 0, 16, 0, 3]]);
  expect(packets.filter((p) => p[2] === 0xf3)).toHaveLength(1);
});

test("annuleren stopt en sluit de afdruk netjes af", async () => {
  const { client, packets } = await connect();
  const abort = new AbortController();
  const running = print(client, { ...job([fakeCanvas(16, 8, () => true)]), signal: abort.signal });
  abort.abort();
  await expect(running).rejects.toThrow("cancelled");
  expect(packets.some((p) => p[2] === 0xf3)).toBe(true);
  await client.disconnect();
});

test("een bekende rol wordt herkend, een onbekende niet", async () => {
  const { client } = await connect("ABC123");
  const info = client.getRfidInfo();
  const format = BUILTIN_FORMATS[1];
  expect(identifyRoll(info, [])).toMatchObject({ barcode: "ABC123", used: 41, total: 276, format: undefined });
  expect(identifyRoll(info, [{ barcode: "ABC123", format }]).format).toBe(format);
  await client.disconnect();
});

test("zonder leesbare chip blijft de rol onbekend, tenzij de printer het formaat geeft", () => {
  const known = [{ barcode: "ABC123", format: BUILTIN_FORMATS[0] }];
  expect(identifyRoll({}, known)).toEqual({ format: undefined });
  const paper = { valid: true, paperWidth: 50, paperHeight: 30, paperType: 1 };
  expect(identifyRoll({ paperInfo: paper }, known).format).toBe(BUILTIN_FORMATS[1]);
  expect(identifyRoll({ paperInfo: { ...paper, paperWidth: 33 } }, known).format).toMatchObject({ w: 33, h: 30 });
});

test("rasteren geeft enkel zwart en wit en houdt de grijswaarde", () => {
  const img = { width: 40, height: 40, data: new Uint8ClampedArray(6400).map((_, i) => (i % 4 === 3 ? 255 : 128)) };
  dither(img);
  const black = Array.from({ length: 1600 }, (_, i) => img.data[i * 4]).filter((v) => v === 0).length;
  expect(new Set(img.data.filter((_, i) => i % 4 !== 3))).toEqual(new Set([0, 255]));
  expect(black / 1600).toBeGreaterThan(0.35);
  expect(black / 1600).toBeLessThan(0.65);
  const clear = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  threshold(clear);
  expect([...clear.data]).toEqual([255, 255, 255, 255]);
});

test("modelnummer 256 is een B3S, ook al delen andere modellen het", () => {
  for (const id of [256, 260, 262]) expect(findModel(id)).toMatchObject({ model: "B3S", dpi: 203 });
  expect(findModel(4096)?.model).toBe("B1");
  expect(findModel(undefined)).toBeUndefined();
});

test("de gewone B3S leest geen rollen, de B3S_P en B3S_A wel", () => {
  expect([256, 260, 262].map(readsRolls)).toEqual([false, false, false]);
  expect([272, 275, 4096, undefined].map(readsRolls)).toEqual([true, true, true, true]);
});
