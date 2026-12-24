import { LabelType } from "@mmote/niimbluelib";

/** Alle maten in een ontwerp zijn in millimeter. */
export interface LabelFormat {
  id: string;
  name: string;
  /** Breedte dwars op de printkop. */
  w: number;
  /** Lengte in de richting waarin het label uit de printer komt. */
  h: number;
  type: LabelType;
  color: string;
  /** Vouwlabel: de tweede helft krijgt dezelfde inhoud, zo gedraaid dat ze na het vouwen rechtop staat. */
  fold?: boolean;
  /** Stuk aan het einde (in mm) waarop niets gedrukt wordt, zoals de staart van een kabellabel. */
  tail?: number;
  custom?: boolean;
}

export type Rotation = 0 | 90 | 180 | 270;
export type Align = "left" | "center" | "right";
export type VAlign = "top" | "middle" | "bottom";
export type FontId = "inter" | "condensed" | "hand";

interface Base {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: Rotation;
}
export interface TextEl extends Base {
  type: "text";
  text: string;
  font: FontId;
  bold: boolean;
  align: Align;
  /** Ontbreekt in ontwerpen van voor deze keuze bestond; dan staat de tekst in het midden. */
  valign?: VAlign;
  /** Letterhoogte in mm; null = zo groot mogelijk binnen het kader. */
  size: number | null;
}
export interface IconEl extends Base {
  type: "icon";
  /** Volledige SVG, zodat een ontwerp ook zonder de iconenlijst werkt. */
  svg: string;
  name: string;
}
export interface ImageEl extends Base {
  type: "image";
  src: string;
}
export interface QrEl extends Base {
  type: "qr";
  text: string;
}
export interface BarcodeEl extends Base {
  type: "barcode";
  text: string;
  showText: boolean;
}
export interface BoxEl extends Base {
  type: "box";
  stroke: number;
  fill: boolean;
}
export type El = TextEl | IconEl | ImageEl | QrEl | BarcodeEl | BoxEl;

export interface Design {
  id: string;
  name: string;
  format: LabelFormat;
  /** Liggend: het ontwerp wordt bij het afdrukken een kwartslag gedraaid. */
  landscape: boolean;
  elements: El[];
  updated: number;
}

/** Niet crypto.randomUUID: dat bestaat enkel op HTTPS, en de app moet ook via http op het thuisnetwerk openen. */
export const uid = (): string =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

const f = (
  name: string,
  w: number,
  h: number,
  type: LabelType = LabelType.WithGaps,
  color = "#ffffff",
  extra: Partial<LabelFormat> = {},
): LabelFormat => ({ id: `${name}-${w}x${h}`, name, w, h, type, color, ...extra });

// Van kabellabels is nog niet nagemeten waar de vouw en de staart zitten; beide zijn instelbaar in de app.
const cable = { fold: true, tail: 0 };

export const BUILTIN_FORMATS: LabelFormat[] = [
  f("white", 40, 30),
  f("white", 50, 30),
  f("clear", 40, 60, LabelType.Transparent, "#e9f1f5"),
  f("cable-white", 25, 76, LabelType.WithGaps, "#ffffff", cable),
  f("cable-yellow", 25, 76, LabelType.WithGaps, "#ffe26b", cable),
  f("cable-blue", 25, 76, LabelType.WithGaps, "#a9d3f5", cable),
  f("white", 30, 20),
  f("white", 40, 20),
  f("white", 50, 20),
  f("white", 40, 60),
  f("white", 50, 40),
  f("white", 50, 50),
  f("white", 50, 70),
  f("white", 50, 80),
];

/** Ontwerpvlak: het deel van het label waarop je tekent. */
export const designSize = (d: Pick<Design, "format" | "landscape">): { w: number; h: number } => {
  const { w, h, fold, tail = 0 } = d.format;
  const len = (h - tail) / (fold ? 2 : 1);
  return d.landscape ? { w: len, h: w } : { w, h: len };
};

/** Waar de delen van het hele label liggen, als fractie van de lengte: ontwerpvlak, gedraaide helft en staart. */
export const labelParts = ({ h, fold, tail = 0 }: LabelFormat): { design: number; copy: number; tail: number } => {
  const design = (h - tail) / (fold ? 2 : 1) / h;
  return { design, copy: fold ? design : 0, tail: tail / h };
};

export const defaultLandscape = (format: LabelFormat): boolean => {
  const { w, h } = designSize({ format, landscape: false });
  return h > w;
};

export const newDesign = (format: LabelFormat, name = ""): Design => ({
  id: uid(),
  name,
  format,
  landscape: defaultLandscape(format),
  elements: [],
  updated: Date.now(),
});

/** Zet een ontwerp over op een ander label en schaalt de inhoud mee. */
export const refit = (d: Design, format: LabelFormat, landscape = defaultLandscape(format)): Design => {
  const from = designSize(d);
  const to = designSize({ format, landscape });
  const s = Math.min(to.w / from.w, to.h / from.h);
  const ox = (to.w - from.w * s) / 2;
  const oy = (to.h - from.h * s) / 2;
  return {
    ...d,
    format,
    landscape,
    elements: d.elements.map((e) => {
      const next = { ...e, x: ox + e.x * s, y: oy + e.y * s, w: e.w * s, h: e.h * s };
      if (next.type === "text" && next.size !== null) next.size *= s;
      return next;
    }),
  };
};

export const sameSize = (a: LabelFormat, b: LabelFormat): boolean => a.w === b.w && a.h === b.h && !!a.fold === !!b.fold;

export const usesCounter = (d: Design): boolean => d.elements.some((e) => "text" in e && /\{nr(:\d+)?\}/.test(e.text));

/** Vult {datum}, {datum+30} en {nr} of {nr:3} (met voorloopnullen) in. */
export const fillTokens = (text: string, nr: number, now = new Date()): string =>
  text
    .replace(/\{(?:datum|date)([+-]\d{1,4})?\}/g, (_, off?: string) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(off ?? 0));
      return [d.getDate(), d.getMonth() + 1, d.getFullYear()].map((n) => String(n).padStart(2, "0")).join("/");
    })
    .replace(/\{nr(?::(\d{1,2}))?\}/g, (_, pad?: string) => String(nr).padStart(Number(pad ?? 0), "0"));

const esc = (s: string): string => s.replace(/([\\;,:"])/g, "\\$1");
export const wifiText = (ssid: string, password: string): string =>
  password ? `WIFI:T:WPA;S:${esc(ssid)};P:${esc(password)};;` : `WIFI:T:nopass;S:${esc(ssid)};;`;

// ---- Import ----

const num = (v: unknown, min: number, max: number): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new Error("invalid number");
  return v;
};
const str = (v: unknown, max: number): string => {
  if (typeof v !== "string" || v.length > max) throw new Error("invalid text");
  return v;
};
const oneOf = <T>(v: unknown, options: readonly T[]): T => {
  if (!options.includes(v as T)) throw new Error("invalid option");
  return v as T;
};

const parseElement = (raw: any): El => {
  const base = {
    id: uid(),
    x: num(raw.x, -500, 500),
    y: num(raw.y, -500, 500),
    w: num(raw.w, 0.1, 500),
    h: num(raw.h, 0.1, 500),
    rot: oneOf(raw.rot, [0, 90, 180, 270] as const),
  };
  switch (raw.type) {
    case "text":
      return {
        ...base,
        type: "text",
        text: str(raw.text, 5000),
        font: oneOf(raw.font, ["inter", "condensed", "hand"] as const),
        bold: raw.bold === true,
        align: oneOf(raw.align, ["left", "center", "right"] as const),
        ...(raw.valign === undefined ? {} : { valign: oneOf(raw.valign, ["top", "middle", "bottom"] as const) }),
        size: raw.size === null ? null : num(raw.size, 0.1, 500),
      };
    case "icon":
      return { ...base, type: "icon", svg: str(raw.svg, 500_000), name: str(raw.name, 200) };
    case "image": {
      const src = str(raw.src, 10_000_000);
      // Alleen ingesloten afbeeldingen: een gedeeld sjabloon mag niets van het internet laden.
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(src)) throw new Error("invalid image");
      return { ...base, type: "image", src };
    }
    case "qr":
      return { ...base, type: "qr", text: str(raw.text, 2000) };
    case "barcode":
      return { ...base, type: "barcode", text: str(raw.text, 200), showText: raw.showText === true };
    case "box":
      return { ...base, type: "box", stroke: num(raw.stroke, 0, 50), fill: raw.fill === true };
    default:
      throw new Error("unknown element");
  }
};

export const parseFormat = (raw: any): LabelFormat => ({
  id: str(raw.id, 200),
  name: str(raw.name, 200),
  w: num(raw.w, 5, 120),
  h: num(raw.h, 5, 300),
  type: num(raw.type, 1, 11),
  color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : "#ffffff",
  fold: raw.fold === true,
  tail: raw.tail === undefined ? 0 : num(raw.tail, 0, raw.h - 5),
  custom: raw.custom === true,
});

/** Leest een gedeeld bestand. Gooit een fout als er iets niet klopt. */
export const parseDesigns = (json: string): Design[] => {
  const data = JSON.parse(json);
  if (data?.app !== "etiketje" || !Array.isArray(data.designs)) throw new Error("not an Etiketje file");
  return data.designs.map((raw: any) => {
    if (!Array.isArray(raw.elements) || raw.elements.length > 200) throw new Error("invalid elements");
    return {
      id: uid(),
      name: str(raw.name, 200),
      format: parseFormat(raw.format),
      landscape: raw.landscape === true,
      elements: raw.elements.map(parseElement),
      updated: Date.now(),
    };
  });
};

export const serializeDesigns = (designs: Design[]): string => JSON.stringify({ app: "etiketje", version: 1, designs });
