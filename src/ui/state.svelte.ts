import type { NiimbotAbstractClient, PrintTaskName } from "@mmote/niimbluelib";
import { BUILTIN_FORMATS, currentSize, type Design, type LabelFormat } from "../lib/model";
import { createClient, FALLBACK_PROFILE, findModel, identifyRoll, readsRolls, transports, type Roll, type Transport } from "../lib/printer";
import { isIos } from "../lib/ios-web";
import { all, loadSettings, put, remove, saveSettings, type CustomIcon, type KnownRoll } from "../lib/store";

class AppState {
  settings = $state(loadSettings());
  designs = $state<Design[]>([]);
  formats = $state<LabelFormat[]>([]);
  rolls = $state<KnownRoll[]>([]);
  icons = $state<CustomIcon[]>([]);
  transports: Transport[] = transports();

  status = $state<"off" | "connecting" | "on">("off");
  client = $state.raw<NiimbotAbstractClient>();
  roll = $state<Roll>();
  battery = $state<number>();
  readingRoll = $state(false);
  error = $state("");
  toast = $state("");
  private toastTimer?: ReturnType<typeof setTimeout>;

  /** Gekozen label als er geen rol herkend is. */
  chosen = $state<LabelFormat>(BUILTIN_FORMATS[0]);

  nl = $derived(this.settings.lang === "nl");
  allFormats = $derived([...this.formats, ...BUILTIN_FORMATS]);
  format = $derived(this.roll?.format ?? this.chosen);

  t = (nl: string, en: string): string => (this.nl ? nl : en);

  formatName = (f: LabelFormat): string => {
    const names: Record<string, [string, string]> = {
      white: ["Wit", "White"],
      clear: ["Transparant", "Clear"],
      "cable-white": ["Kabel wit", "Cable white"],
      "cable-yellow": ["Kabel geel", "Cable yellow"],
      "cable-blue": ["Kabel blauw", "Cable blue"],
      detected: ["Gelezen van rol", "Read from roll"],
    };
    const n = names[f.name];
    return n && (!f.custom || f.name === "detected") ? this.t(...n) : f.name;
  };

  async load(): Promise<void> {
    [this.designs, this.formats, this.rolls, this.icons] = await Promise.all([
      all("designs"),
      all("formats"),
      all("rolls"),
      all("icons"),
    ]);
    this.designs = this.designs.map((d) => ({ ...d, format: currentSize(d.format) }));
    this.rolls = this.rolls.map((r) => ({ ...r, format: currentSize(r.format) }));
    this.designs.sort((a, b) => b.updated - a.updated);
    const last = this.settings.recentFormats[0];
    this.chosen = this.allFormats.find((f) => f.id === last || (f.pair && last?.startsWith(`${f.name}-`))) ?? BUILTIN_FORMATS[0];
  }

  save(): void {
    saveSettings($state.snapshot(this.settings));
  }

  say(message: string): void {
    this.toast = message;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = ""), 3500);
  }

  async saveDesign(d: Design): Promise<void> {
    const copy = { ...$state.snapshot(d), updated: Date.now() } as Design;
    await put("designs", copy);
    this.designs = [copy, ...this.designs.filter((x) => x.id !== copy.id)];
  }

  async deleteDesign(id: string): Promise<void> {
    await remove("designs", id);
    this.designs = this.designs.filter((d) => d.id !== id);
  }

  async addFormat(f: LabelFormat): Promise<void> {
    await put("formats", $state.snapshot(f) as LabelFormat);
    this.formats = [f, ...this.formats.filter((x) => x.id !== f.id)];
  }

  async addIcon(icon: CustomIcon): Promise<void> {
    await put("icons", icon);
    this.icons = [icon, ...this.icons];
  }

  /** Kiest een label en onthoudt het voor deze rol, zodat ze de volgende keer herkend wordt. */
  async chooseFormat(f: LabelFormat): Promise<void> {
    const plain = $state.snapshot(f) as LabelFormat;
    this.chosen = plain;
    this.settings.recentFormats = [f.id, ...this.settings.recentFormats.filter((x) => x !== f.id)].slice(0, 6);
    this.save();
    if (!this.roll) return;
    // Het type uit de chip gaat voor: daarop stelt de printer zijn papiersensor in.
    const format = this.roll.type ? { ...plain, type: this.roll.type } : plain;
    this.roll = { ...this.roll, format };
    if (this.roll.barcode) {
      const known = { barcode: this.roll.barcode, format };
      await put("rolls", known);
      this.rolls = [known, ...this.rolls.filter((r) => r.barcode !== known.barcode)];
    }
  }

  async forgetRoll(barcode: string): Promise<void> {
    await remove("rolls", barcode);
    this.rolls = this.rolls.filter((r) => r.barcode !== barcode);
  }

  /** Of de verbonden printer de chip in een rol kan lezen. */
  readsRolls = $state(true);

  /** Laatst gebruikte labels om met één tik te wisselen, als de printer het niet zelf weet. */
  quickFormats = $derived(
    this.roll?.format
      ? []
      : this.settings.recentFormats
          .flatMap((id) => this.allFormats.find((f) => f.id === id) ?? [])
          .filter((f) => f.id !== this.format.id)
          .slice(0, 5),
  );

  private updateRoll(client: NiimbotAbstractClient): void {
    this.readsRolls = readsRolls(client.getPrinterInfo().modelId);
    if (!this.readsRolls) {
      this.roll = undefined;
      return;
    }
    const next = identifyRoll(client.getRfidInfo(), $state.snapshot(this.rolls) as KnownRoll[]);
    // Zonder chip blijft een handmatige keuze staan, bijvoorbeeld na elke afdruk.
    if (!next.format && !next.barcode && !this.roll?.barcode) next.format = this.roll?.format;
    this.roll = next;
  }

  async connect(transport: Transport): Promise<boolean> {
    if (this.status !== "off") return false;
    this.status = "connecting";
    this.error = "";
    try {
      const client = await createClient(transport);
      client.on("heartbeat", (e) => (this.battery = e.data.batteryPercents ?? this.battery));
      client.on("rfidinfofetched", () => this.updateRoll(client));
      client.on("disconnect", () => {
        if (this.client !== client) return;
        this.status = "off";
        this.client = undefined;
        this.roll = undefined;
      });
      await client.connect();
      this.client = client;
      this.updateRoll(client);
      this.battery = client.getPrinterInfo().batteryPercents;
      this.status = "on";
      return true;
    } catch (e) {
      this.status = "off";
      // Zelf het keuzevenster sluiten is geen fout.
      const message = e instanceof Error ? e.message : String(e);
      const cancelled = (e instanceof DOMException && e.name === "NotFoundError") || /requestDevice cancell?ed/i.test(message);
      // Op iPhone meldt een browser een leeg of mislukt keuzevenster soms ook als "geannuleerd"; toon dat dus wel.
      const name = e instanceof Error || e instanceof DOMException ? e.name : "";
      if (!cancelled || isIos) this.error = isIos && name && name !== "Error" ? `${name}: ${message}` : message;
      return false;
    }
  }

  async disconnect(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    this.status = "off";
    this.roll = undefined;
    await client?.disconnect();
  }

  async rereadRoll(): Promise<void> {
    if (!this.client || this.readingRoll) return;
    this.readingRoll = true;
    try {
      await this.client.fetchRfidInfo();
    } finally {
      this.readingRoll = false;
    }
  }

  model() {
    return findModel(this.client?.getPrinterInfo().modelId);
  }

  /** Punten per mm: 8 bij 203 dpi, 11,81 bij 300 dpi. */
  dpmm(): number {
    return this.model()?.dpi === 300 ? 11.81 : 8;
  }

  profile(): PrintTaskName {
    if (this.settings.profile !== "auto") return this.settings.profile as PrintTaskName;
    return this.client?.getPrintTaskType() ?? FALLBACK_PROFILE;
  }

  modelName(): string {
    return this.model()?.model.replaceAll("_", " ") ?? this.t("Printer", "Printer");
  }
}

export const app = new AppState();
