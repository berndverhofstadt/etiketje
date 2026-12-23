import { designSize, newDesign, uid, type Design, type El, type LabelFormat, type TextEl } from "./model";

export const text = (x: number, y: number, w: number, h: number, value: string, extra: Partial<TextEl> = {}): TextEl => ({
  id: uid(), type: "text", x, y, w, h, rot: 0, text: value, font: "inter", bold: true, align: "center", size: null, ...extra,
});

const svg = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
// Tabler Icons (MIT): box en snowflake.
const BOX = svg('<path d="M12 3l8 4.5v9l-8 4.5l-8 -4.5v-9l8 -4.5"/><path d="M12 12l8 -4.5"/><path d="M12 12v9"/><path d="M12 12l-8 -4.5"/>');
const SNOW = svg('<path d="M10 4l2 1l2 -1"/><path d="M12 2v6.5l3 1.72"/><path d="M17.928 6.268l.134 2.232l1.866 1.232"/><path d="M20.66 7l-5.629 3.25l.01 3.458"/><path d="M19.928 14.268l-1.866 1.232l-.134 2.232"/><path d="M20.66 17l-5.629 -3.25l-2.99 1.738"/><path d="M14 20l-2 -1l-2 1"/><path d="M12 22v-6.5l-3 -1.72"/><path d="M6.072 17.732l-.134 -2.232l-1.866 -1.232"/><path d="M3.34 17l5.629 -3.25l-.01 -3.458"/><path d="M4.072 9.732l1.866 -1.232l.134 -2.232"/><path d="M3.34 7l5.629 3.25l2.99 -1.738"/>');

export interface Starter {
  id: string;
  nl: string;
  en: string;
  build: (w: number, h: number, nl: boolean) => El[];
}

const icon = (x: number, y: number, s: number, value: string, name: string): El => ({
  id: uid(), type: "icon", x, y, w: s, h: s, rot: 0, svg: value, name,
});

/** Startsjablonen worden per formaat opgebouwd, zodat ze op elk label passen. */
export const STARTERS: Starter[] = [
  {
    id: "text", nl: "Grote tekst", en: "Large text",
    build: (w, h, nl) => [text(2, 2, w - 4, h - 4, nl ? "Tekst" : "Text")],
  },
  {
    id: "icon-text", nl: "Icoon en tekst", en: "Icon and text",
    build: (w, h, nl) => {
      if (w / h > 1.15) {
        const s = Math.min(h - 6, w * 0.36);
        return [icon(2, (h - s) / 2, s, BOX, "box"), text(s + 4, 2, w - s - 6, h - 4, nl ? "Voorraad" : "Storage", { align: "left" })];
      }
      const s = Math.min(w - 6, h * 0.55);
      return [icon((w - s) / 2, 2, s, BOX, "box"), text(2, s + 3, w - 4, h - s - 5, nl ? "Voorraad" : "Storage")];
    },
  },
  {
    id: "freezer", nl: "Diepvries met datum", en: "Freezer with date",
    build: (w, h, nl) => {
      const s = Math.min(w * 0.22, h * 0.4);
      return [
        icon(2, 2, s, SNOW, "snowflake"),
        text(s + 4, 2, w - s - 6, h * 0.55, nl ? "Soep" : "Soup", { align: "left" }),
        text(2, h * 0.62, w - 4, h * 0.38 - 2, "{datum}", { bold: false }),
      ];
    },
  },
  {
    id: "qr", nl: "QR-code en tekst", en: "QR code and text",
    build: (w, h, nl) => {
      const wide = w / h > 1.15;
      const s = wide ? Math.min(h - 4, w * 0.5) : Math.min(w - 4, h * 0.66);
      const qr: El = { id: uid(), type: "qr", x: wide ? 2 : (w - s) / 2, y: wide ? (h - s) / 2 : 2, w: s, h: s, rot: 0, text: "https://example.com" };
      return [qr, wide ? text(s + 4, 2, w - s - 6, h - 4, "Scan") : text(2, s + 3, w - 4, h - s - 5, nl ? "Scan mij" : "Scan me")];
    },
  },
  {
    id: "number", nl: "Doorlopend nummer", en: "Serial number",
    build: (w, h, nl) => [
      text(2, 2, w - 4, h * 0.28, nl ? "Doos" : "Box", { bold: false }),
      text(2, h * 0.32, w - 4, h * 0.68 - 2, "{nr:3}"),
    ],
  },
];

export const fromStarter = (s: Starter, format: LabelFormat, nl: boolean): Design => {
  const d = newDesign(format, nl ? s.nl : s.en);
  const { w, h } = designSize(d);
  return { ...d, elements: s.build(w, h, nl) };
};
