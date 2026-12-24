import { fillTokens, usesCounter, type BarcodeEl, type Design, type QrEl, type TextEl } from "./model";
import { FONTS, renderDesign, wrapText } from "./render";

/** Hoe de geplakte lijst in kolommen verdeeld wordt; "" = één kolom, de hele regel is één waarde. */
export type Separator = "" | "\t" | ";" | ",";
export type Field = TextEl | QrEl | BarcodeEl;
/** Per element-id de kolom die het vult; -1 laat het element zoals het in het ontwerp staat. */
export type Mapping = Record<string, number>;

/** Zoveel labels tegelijk is vast een vergissing, en past ook op geen enkele rol. */
export const MAX_LABELS = 2000;

/** Leest tekst uit een lijst, rekenblad of CSV. Lege regels blijven als [""] staan. */
export const parseRows = (input: string, separator: Separator): string[][] => {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // Aanhalingstekens tellen enkel als ze het hele vak omsluiten: "Oma" koekjes blijft letterlijk staan.
  const end = separator ? `[${separator}\\n]` : "\\n";
  const quoted = new RegExp(`[^\\S\\n\\t]*"((?:[^"]|"")*)"[^\\S\\n\\t]*(?=${end}|$)`, "y");
  const plain = new RegExp(separator ? `[^${separator}\\n]*` : "[^\\n]*", "y");
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  for (;;) {
    quoted.lastIndex = plain.lastIndex = at;
    const q = quoted.exec(text);
    const m = q ?? plain.exec(text)!;
    row.push((q ? q[1].replaceAll('""', '"') : m[0]).trim());
    at += m[0].length;
    if (at < text.length && text[at] === separator) {
      at++;
      continue;
    }
    rows.push(row);
    row = [];
    if (at >= text.length) return rows;
    at++;
  }
};

const isEmpty = (row: string[]): boolean => row.every((c) => !c);

/** Tekst, QR-code en streepjescode, in de volgorde waarin je kolommen verwacht: eerst teksten, van boven naar onder. */
export const fieldsOf = (d: Design): Field[] =>
  d.elements
    .filter((e): e is Field => e.type === "text" || e.type === "qr" || e.type === "barcode")
    .sort((a, b) => Number(a.type !== "text") - Number(b.type !== "text") || a.y - b.y || a.x - b.x);

/** Velden met {datum} of {nr} vullen zichzelf al in; die komen pas na de gewone velden aan de beurt. */
const isOpen = (f: Field): boolean => fillTokens(f.text, 1) === f.text;

/**
 * Een tab komt enkel uit een rekenblad. Een komma of puntkomma kan gewoon bij de tekst horen ("Zout, grof"):
 * die telt alleen als het ontwerp meerdere velden heeft en elke regel evenveel kolommen oplevert.
 */
export const detectSeparator = (text: string, d: Design): Separator => {
  if (text.includes("\t")) return "\t";
  if (fieldsOf(d).filter(isOpen).length < 2) return "";
  return (
    ([";", ","] as const).find((s) => {
      const counts = new Set(parseRows(text, s).filter((r) => !isEmpty(r)).map((r) => r.length));
      return counts.size === 1 && !counts.has(1);
    }) ?? ""
  );
};

export interface List {
  rows: string[][];
  columns: number;
  /** Lege regels tussen de andere; lege regels aan het einde tellen niet mee. */
  skipped: number;
}

export const readList = (text: string, separator: Separator, header: boolean): List => {
  const all = parseRows(text, separator);
  while (all.length && isEmpty(all[all.length - 1])) all.pop();
  const filled = all.filter((r) => !isEmpty(r));
  return {
    rows: header ? filled.slice(1) : filled,
    columns: Math.max(0, ...filled.map((r) => r.length)),
    skipped: all.length - filled.length,
  };
};

export const defaultMapping = (d: Design, columns: number): Mapping => {
  const fields = fieldsOf(d);
  const order = [...fields.filter(isOpen), ...fields.filter((f) => !isOpen(f))];
  return Object.fromEntries(order.map((f, i) => [f.id, i < columns ? i : -1]));
};

export const fillDesign = (d: Design, mapping: Mapping, row: string[]): Design => ({
  ...d,
  elements: d.elements.map((e) => ("text" in e && (mapping[e.id] ?? -1) >= 0 ? { ...e, text: row[mapping[e.id]] ?? "" } : e)),
});

export const needsCounter = (designs: Design[]): boolean => designs.some(usesCounter);

/** Kleiner dan dit (in mm) is tekst op een label amper leesbaar. */
const MIN_TEXT = 2;
/** Zelfde regelhoogte als in render.ts. */
const LINE_HEIGHT = 1.15;

/** Past de tekst in het kader, op de gekozen grootte of (bij automatisch vullen) op een nog leesbare grootte? */
export const textFits = (el: TextEl, text: string, measure: (s: string, size: number) => number): boolean => {
  const size = el.size ?? MIN_TEXT;
  const [w, h] = el.rot % 180 ? [el.h, el.w] : [el.w, el.h];
  const lines = wrapText(text, w, (s) => measure(s, size));
  return lines.every((l) => measure(l, size) <= w) && lines.length * size * LINE_HEIGHT <= h;
};

let ruler: CanvasRenderingContext2D | null | undefined;
/** Tekstbreedte in mm. */
const measureWith = (el: TextEl) => (s: string, size: number): number => {
  ruler ??= document.createElement("canvas").getContext("2d");
  ruler!.font = `${el.bold ? 700 : 400} 100px ${FONTS[el.font]}`;
  return (ruler!.measureText(s).width / 100) * size;
};

export type Problem = "empty" | "small" | "code";

/** Zoekt wat er op een ingevuld label misgaat; enkel in de velden die uit de lijst komen. */
export const findProblem = async (d: Design, mapping: Mapping, nr: number, dpmm: number): Promise<Problem | undefined> => {
  const filled = fieldsOf(d).filter((f) => (mapping[f.id] ?? -1) >= 0);
  if (filled.some((f) => !f.text)) return "empty";
  if (filled.some((f) => f.type === "text" && !textFits(f, fillTokens(f.text, nr), measureWith(f)))) return "small";
  const codes = filled.filter((f) => f.type !== "text");
  if (!codes.length) return undefined;
  const { canvas, failed } = await renderDesign({ ...d, elements: codes }, dpmm, nr);
  // Op iPhone is het geheugen voor canvassen krap; zo komt het meteen vrij.
  canvas.width = canvas.height = 0;
  return failed.length ? "code" : undefined;
};

/** Waar het afdrukken staat: eerst alle exemplaren van een rij, dan de volgende rij. */
export interface Position {
  row: number;
  /** Hoeveel exemplaren van deze rij al klaar zijn. */
  copies: number;
}

export const labelsLeft = (rows: number, copies: number, from: Position): number => Math.max(0, (rows - from.row) * copies - from.copies);

export const advance = (from: Position, printed: number, copies: number): Position => {
  const done = from.row * copies + from.copies + printed;
  return { row: Math.floor(done / copies), copies: done % copies };
};

/** Zitten er meer labels op één stuk, dan komen opeenvolgende labels samen; schiet er op het einde één plaats over, dan
 * komt het laatste label er nog eens op.
 * De pagina's vanaf een positie. Elke rij wordt pas getekend als ze aan de beurt is, en er blijft er één in het geheugen. */
export const lazyPages = (
  rows: number,
  copies: number,
  from: Position,
  render: (row: number, second: number) => Promise<HTMLCanvasElement>,
  perPage = 1,
): (() => Promise<HTMLCanvasElement>)[] => {
  let last: { row: number; second: number; canvas: HTMLCanvasElement } | undefined;
  const total = labelsLeft(rows, copies, from);
  return Array.from({ length: Math.ceil(total / perPage) }, (_, i) => async () => {
    const { row } = advance(from, i * perPage, copies);
    const { row: second } = advance(from, Math.min((i + 1) * perPage, total) - 1, copies);
    if (last?.row !== row || last.second !== second) {
      if (last) last.canvas.width = last.canvas.height = 0;
      last = { row, second, canvas: await render(row, second) };
    }
    return last.canvas;
  });
};
