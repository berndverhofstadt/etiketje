import JsBarcode from "jsbarcode";
import qrcode from "qrcode-generator";
import { designSize, fillTokens, pairShapes, type Align, type Design, type El, type FontId, type TextEl, type VAlign } from "./model";
import { dither, threshold } from "./raster";

export const FONTS: Record<FontId, string> = {
  inter: '"Inter Variable", sans-serif',
  condensed: '"Roboto Condensed Variable", sans-serif',
  hand: '"Patrick Hand", cursive',
};

const LINE_HEIGHT = 1.15;

// De bibliotheek kent standaard enkel Latin-1; met UTF-8 blijven accenten en emoji leesbaar.
qrcode.stringToBytes = (s) => [...new TextEncoder().encode(s)];

const makeCanvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext("2d", { willReadFrequently: true })!];
};

const images = new Map<string, Promise<HTMLImageElement>>();
const loadImage = (src: string): Promise<HTMLImageElement> => {
  let p = images.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image failed to load"));
      img.src = src;
    });
    if (images.size > 200) images.clear();
    images.set(src, p);
  }
  return p;
};

/** SVG als afbeelding laden: scripts en externe bestanden in een SVG worden dan niet uitgevoerd. */
const svgUrl = (svg: string, w: number, h: number): string => {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg") throw new Error("invalid svg");
  if (!root.getAttribute("viewBox")) {
    const ow = parseFloat(root.getAttribute("width") ?? "") || 24;
    const oh = parseFloat(root.getAttribute("height") ?? "") || 24;
    root.setAttribute("viewBox", `0 0 ${ow} ${oh}`);
  }
  root.setAttribute("width", String(w));
  root.setAttribute("height", String(h));
  root.setAttribute("style", "color:#000");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(root))}`;
};

export const wrapText = (text: string, maxWidth: number, measure: (s: string) => number): string[] =>
  text.split("\n").flatMap((para) => {
    const lines: string[] = [];
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > maxWidth) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  });

/** Bovenkant van het tekstblok binnen het kader. */
export const textTop = (valign: VAlign | undefined, boxHeight: number, textHeight: number): number =>
  valign === "top" ? 0 : valign === "bottom" ? boxHeight - textHeight : (boxHeight - textHeight) / 2;

const drawText = (ctx: CanvasRenderingContext2D, el: TextEl, text: string, w: number, h: number, dpmm: number): void => {
  const setFont = (px: number) => (ctx.font = `${el.bold ? 700 : 400} ${px}px ${FONTS[el.font]}`);
  const layout = (px: number) => {
    setFont(px);
    const lines = wrapText(text, w, (s) => ctx.measureText(s).width);
    const width = Math.max(...lines.map((l) => ctx.measureText(l).width));
    return { lines, fits: width <= w && lines.length * px * LINE_HEIGHT <= h };
  };

  let px = el.size === null ? 0 : el.size * dpmm;
  if (el.size === null) {
    let lo = 4;
    let hi = Math.max(5, h);
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (layout(mid).fits) lo = mid;
      else hi = mid;
    }
    px = lo;
  }
  const { lines } = layout(px);
  const x: Record<Align, number> = { left: 0, center: w / 2, right: w };
  ctx.textAlign = el.align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#000";
  const top = textTop(el.valign, h, lines.length * px * LINE_HEIGHT);
  lines.forEach((l, i) => ctx.fillText(l, x[el.align], top + (i + 0.5) * px * LINE_HEIGHT));
};

const drawQr = (ctx: CanvasRenderingContext2D, text: string, w: number, h: number): void => {
  if (!text) return;
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  // Hele pixels per blokje: anders wordt de code onscherp en slecht leesbaar.
  const cell = Math.floor(Math.min(w, h) / n);
  if (cell < 1) throw new Error("qr too small");
  const ox = Math.floor((w - cell * n) / 2);
  const oy = Math.floor((h - cell * n) / 2);
  ctx.fillStyle = "#000";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
};

const drawBarcode = (ctx: CanvasRenderingContext2D, text: string, showText: boolean, w: number, h: number): void => {
  if (!text) return;
  const result: { encodings?: { data: string; text: string }[] } = {};
  JsBarcode(result, text, { format: "CODE128" });
  const bits = (result.encodings ?? []).map((e) => e.data).join("");
  const bar = Math.floor(w / bits.length);
  if (!bits || bar < 1) throw new Error("barcode too small");
  const textPx = showText ? Math.min(h * 0.28, 28) : 0;
  const ox = Math.floor((w - bar * bits.length) / 2);
  ctx.fillStyle = "#000";
  [...bits].forEach((b, i) => b === "1" && ctx.fillRect(ox + i * bar, 0, bar, Math.floor(h - textPx * 1.15)));
  if (showText) {
    ctx.font = `600 ${textPx}px ${FONTS.inter}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(text, w / 2, h, w);
  }
};

const drawElement = async (ctx: CanvasRenderingContext2D, el: El, w: number, h: number, dpmm: number, nr: number) => {
  switch (el.type) {
    case "text":
      return drawText(ctx, el, fillTokens(el.text, nr), w, h, dpmm);
    case "qr":
      return drawQr(ctx, fillTokens(el.text, nr), w, h);
    case "barcode":
      return drawBarcode(ctx, fillTokens(el.text, nr), el.showText, w, h);
    case "box": {
      ctx.fillStyle = "#000";
      if (el.fill) return ctx.fillRect(0, 0, w, h);
      const s = Math.max(1, Math.round(el.stroke * dpmm));
      ctx.fillRect(0, 0, w, s);
      ctx.fillRect(0, h - s, w, s);
      ctx.fillRect(0, 0, s, h);
      return ctx.fillRect(w - s, 0, s, h);
    }
    case "icon":
      return ctx.drawImage(await loadImage(svgUrl(el.svg, w, h)), 0, 0, w, h);
    case "image": {
      const img = await loadImage(el.src);
      const s = Math.min(w / img.width, h / img.height);
      const [c, cc] = makeCanvas(img.width * s, img.height * s);
      cc.fillStyle = "#fff";
      cc.fillRect(0, 0, c.width, c.height);
      cc.drawImage(img, 0, 0, c.width, c.height);
      const data = cc.getImageData(0, 0, c.width, c.height);
      dither(data);
      cc.putImageData(data, 0, 0);
      return ctx.drawImage(c, Math.floor((w - c.width) / 2), Math.floor((h - c.height) / 2));
    }
  }
};

/** Bij een kwartslag wisselen breedte en hoogte van het kader; het midden blijft staan. */
const innerSize = (el: El): { w: number; h: number } => (el.rot % 180 ? { w: el.h, h: el.w } : { w: el.w, h: el.h });

export interface RenderResult {
  canvas: HTMLCanvasElement;
  /** Id's van elementen die niet getekend konden worden, bijvoorbeeld een te kleine QR-code. */
  failed: string[];
}

/** Tekent het ontwerpvlak, zoals je het in de editor ziet, in puur zwart en wit. */
export const renderDesign = async (d: Design, dpmm: number, nr = 1): Promise<RenderResult> => {
  const size = designSize(d);
  const [canvas, ctx] = makeCanvas(size.w * dpmm, size.h * dpmm);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const failed: string[] = [];
  for (const el of d.elements) {
    const inner = innerSize(el);
    const w = Math.max(1, Math.round(inner.w * dpmm));
    const h = Math.max(1, Math.round(inner.h * dpmm));
    const [layer, lctx] = makeCanvas(w, h);
    try {
      await drawElement(lctx, el, w, h, dpmm, nr);
    } catch (e) {
      console.warn("element not drawn", el.type, e);
      failed.push(el.id);
      continue;
    }
    const turned = rotate(layer, el.rot);
    ctx.drawImage(turned, Math.round(el.x * dpmm), Math.round(el.y * dpmm));
  }
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  threshold(data);
  ctx.putImageData(data, 0, 0);
  return { canvas, failed };
};

const rotate = (src: HTMLCanvasElement, deg: number): HTMLCanvasElement => {
  if (deg === 0) return src;
  const swap = deg % 180 !== 0;
  const [c, ctx] = makeCanvas(swap ? src.height : src.width, swap ? src.width : src.height);
  ctx.imageSmoothingEnabled = false;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
};

export interface PrintLayout {
  headPixels?: number;
  offsetX: number;
  offsetY: number;
  /** Kabellabels per twee: de staart zit aan de andere kant. */
  mirror?: boolean;
}

/** Een ontwerp met het nummer voor {nr}. */
export interface Numbered {
  design: Design;
  nr: number;
}

/** Twee kabellabels op één stuk: beide vlakken van een label krijgen dezelfde inhoud, het tweede label staat ondersteboven. */
const renderPair = async (labels: Numbered[], dpmm: number, layout: PrintLayout): Promise<HTMLCanvasElement> => {
  const { w, h } = labels[0].design.format;
  const [out, ctx] = makeCanvas(Math.round(w * dpmm), Math.round(h * dpmm));
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  for (const [i, { design, nr }] of labels.entries()) {
    const { canvas } = await renderDesign(design, dpmm, nr);
    const part = rotate(canvas, ((design.landscape ? 90 : 0) + i * 180) % 360);
    for (const s of pairShapes(!!layout.mirror)) {
      if (s.kind !== "panel" || s.label !== i) continue;
      ctx.drawImage(part, Math.round((s.x + layout.offsetX) * dpmm), Math.round((s.y + layout.offsetY) * dpmm));
    }
  }
  return out;
};

/** Het volledige label zoals de printer het krijgt: gedraaid, gevouwen en op de breedte van de printkop. */
export const renderForPrint = async (d: Design, dpmm: number, nr: number, layout: PrintLayout, second?: Numbered): Promise<HTMLCanvasElement> => {
  if (d.format.pair) return renderPair([{ design: d, nr }, second ?? { design: d, nr: nr + 1 }], dpmm, layout);
  const { canvas } = await renderDesign(d, dpmm, nr);
  const part = d.landscape ? rotate(canvas, 90) : canvas;
  const fullW = Math.round(d.format.w * dpmm);
  const fullH = Math.round(d.format.h * dpmm);
  const outW = Math.min(fullW, layout.headPixels ?? fullW);
  const [out, ctx] = makeCanvas(outW, fullH);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, outW, fullH);
  // Een label breder dan de printkop wordt links en rechts evenveel afgesneden.
  const x = Math.round((outW - part.width) / 2 + layout.offsetX * dpmm);
  const y = Math.round(layout.offsetY * dpmm);
  ctx.drawImage(part, x, y);
  // Gevouwen en omgedraaid als een blad moet de achterkant rechtop staan. Loopt de tekst mee met de lengte
  // (liggend), dan is dat een gewone kopie; loopt ze over de breedte (staand), dan moet ze 180 graden draaien.
  if (d.format.fold) ctx.drawImage(d.landscape ? part : rotate(part, 180), x, y + part.height);
  return out;
};

export const loadFonts = async (): Promise<void> => {
  await Promise.all(
    Object.values(FONTS).flatMap((family) => [400, 700].map((w) => document.fonts.load(`${w} 20px ${family}`, "Aé€"))),
  );
};
