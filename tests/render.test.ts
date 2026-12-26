import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { BUILTIN_FORMATS, labelParts, newDesign, pairShapes, pairView, parseDesigns, parseFormat, refit, sameSize, serializeDesigns, usesCounter, type Design, type El } from "../src/lib/model";
import { renderForPrint } from "../src/lib/render";

/** Klein canvas met echte pixels, net genoeg voor renderForPrint. Een onbekende tekenopdracht geeft een fout. */
class FakeCanvas {
  width = 0;
  height = 0;
  private px?: Uint8ClampedArray;
  get data() {
    return (this.px ??= new Uint8ClampedArray(this.width * this.height * 4));
  }
  getContext() {
    let m = [1, 0, 0, 1, 0, 0];
    const { data, width, height } = this;
    const put = (x: number, y: number, rgba: ArrayLike<number>) => {
      const tx = Math.floor(m[0] * x + m[2] * y + m[4] + 1e-6);
      const ty = Math.floor(m[1] * x + m[3] * y + m[5] + 1e-6);
      if (rgba[3] && tx >= 0 && ty >= 0 && tx < width && ty < height) data.set(rgba, (ty * width + tx) * 4);
    };
    return {
      fillStyle: "",
      imageSmoothingEnabled: true,
      fillRect(x: number, y: number, w: number, h: number) {
        const c = this.fillStyle === "#fff" ? 255 : 0;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i + 0.5, y + j + 0.5, [c, c, c, 255]);
      },
      translate(x: number, y: number) {
        m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      },
      rotate(a: number) {
        const [c, s] = [Math.cos(a), Math.sin(a)];
        m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]];
      },
      drawImage(src: FakeCanvas, x: number, y: number) {
        for (let j = 0; j < src.height; j++)
          for (let i = 0; i < src.width; i++) {
            const at = (j * src.width + i) * 4;
            put(x + i + 0.5, y + j + 0.5, src.data.subarray(at, at + 4));
          }
      },
      getImageData: () => ({ data, width, height }),
      putImageData: () => {},
    };
  }
}

beforeEach(() => vi.stubGlobal("document", { createElement: () => new FakeCanvas() }));
afterEach(() => vi.unstubAllGlobals());

const DPMM = 8;
const cable = { ...BUILTIN_FORMATS[0], w: 25, h: 76, fold: true, tail: 0 };
const pair = BUILTIN_FORMATS.find((f) => f.name === "cable-white")!;
const rows = async (d: Design): Promise<string[]> => {
  const c = (await renderForPrint(d, DPMM, 1, { offsetX: 0, offsetY: 0 })) as unknown as FakeCanvas;
  return Array.from({ length: c.height }, (_, y) =>
    Array.from({ length: c.width }, (_, x) => (c.data[(y * c.width + x) * 4] ? "." : "#")).join(""),
  );
};
const cases = [0, 16].flatMap((tail) => [true, false].map((landscape) => ({ tail, landscape })));

test.each(cases)("de vouwlijn en de staart komen nooit op de afdruk (staart $tail, liggend $landscape)", async ({ tail, landscape }) => {
  const empty = await rows({ ...newDesign({ ...cable, tail }), landscape });
  expect(empty).toHaveLength(76 * DPMM);
  expect(empty.every((r) => r === ".".repeat(25 * DPMM))).toBe(true);
});

test.each(cases)("beide helften staan na het vouwen rechtop (staart $tail, liggend $landscape)", async ({ tail, landscape }) => {
  const box: El = { id: "a", type: "box", x: 2, y: 3, w: 6, h: 4, rot: 0, stroke: 0, fill: true };
  const out = await rows({ ...newDesign({ ...cable, tail }), landscape, elements: [box] });
  const half = ((76 - tail) / 2) * DPMM;
  const first = out.slice(0, half);
  const black = (r: string[]) => r.join("").replaceAll(".", "").length;
  expect(black(first)).toBe(6 * 4 * DPMM * DPMM);
  // Liggend loopt de tekst mee met de vouwrichting: een gewone kopie. Staand draait de tweede helft 180 graden.
  expect(out.slice(half, 2 * half)).toEqual(landscape ? first : first.map((r) => [...r].reverse().join("")).reverse());
  expect(black(out.slice(2 * half))).toBe(0);
});

test("de delen op het scherm volgen de vouw en de staart van het formaat", () => {
  expect(labelParts(cable)).toEqual({ design: 0.5, copy: 0.5, tail: 0 });
  expect(labelParts({ ...cable, tail: 19 })).toEqual({ design: 0.375, copy: 0.375, tail: 0.25 });
  expect(labelParts(BUILTIN_FORMATS[0])).toEqual({ design: 1, copy: 0, tail: 0 });
});

describe("kabellabels per twee", () => {
  const box: El = { id: "a", type: "box", x: 2, y: 3, w: 6, h: 4, rot: 0, stroke: 0, fill: true };
  const pixels = async (d: Design, second?: Design) => {
    const c = (await renderForPrint(d, DPMM, 1, { offsetX: 0, offsetY: 0 }, second && { design: second, nr: 1 })) as unknown as FakeCanvas;
    return Array.from({ length: c.height }, (_, y) => Array.from({ length: c.width }, (_, x) => (c.data[(y * c.width + x) * 4] ? "." : "#")).join(""));
  };
  const cut = (r: string[], s: { x: number; y: number; w: number; h: number }) =>
    r.slice(s.y * DPMM, (s.y + s.h) * DPMM).map((l) => l.slice(s.x * DPMM, (s.x + s.w) * DPMM));
  const black = (r: string[]) => r.join("").replaceAll(".", "").length;

  test.each([true, false])(
    "vier gelijke vlakken in dezelfde leesrichting, niets op de staarten (liggend: %s)",
    async (landscape) => {
      const out = await pixels({ ...newDesign(pair), landscape, elements: [box] });
      expect([out[0].length, out.length]).toEqual([35 * DPMM, 76 * DPMM]);
      const [a, b, c, d] = pairShapes().filter((s) => s.kind === "panel").map((s) => cut(out, s));
      expect(black(a)).toBe(6 * 4 * DPMM * DPMM);
      expect(b).toEqual(a);
      expect(c).toEqual(a);
      expect(d).toEqual(a);
      expect(black(out)).toBe(4 * black(a));
    },
  );

  test("op het tweede label kan iets anders staan", async () => {
    const out = await pixels({ ...newDesign(pair), elements: [box], second: [] });
    expect(black(out)).toBe(2 * 6 * 4 * DPMM * DPMM);
    expect(black(out.slice(38 * DPMM))).toBe(0);
  });

  test("vlakken en staarten overlappen niet en blijven op het papier", () => {
    {
      const all = pairShapes();
      expect(all).toHaveLength(6);
      for (const s of all) expect(s.x >= 0 && s.y >= 0 && s.x + s.w <= 35 && s.y + s.h <= 76).toBe(true);
      for (const [i, p] of all.entries())
        for (const q of all.slice(i + 1)) {
          const [ox, oy] = [Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x), Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y)];
          expect(ox > 0.01 && oy > 0.01).toBe(false);
        }
    }
  });

  test("een gedeeld sjabloon houdt het soort label, met vaste maten", () => {
    expect(parseFormat(JSON.parse(JSON.stringify(pair)))).toMatchObject({ pair: true, w: 35, h: 76 });
    expect(parseFormat({ ...pair, w: 90 })).toMatchObject({ w: 35 });
    expect(sameSize(pair, { ...pair, pair: undefined })).toBe(false);
  });

  test("liggend ligt label 1 links met zijn staart rechtsboven, zoals in de app van de fabrikant", () => {
    const view = pairView(true);
    expect(view.filter((s) => s.label === 0)).toEqual([
      { kind: "panel", label: 0, x: 0, y: 0, w: 38, h: 12.5 },
      { kind: "tail", label: 0, x: 38, y: 2.75, w: 38, h: 7 },
      { kind: "panel", label: 0, x: 0, y: 12.5, w: 38, h: 12.5 },
    ]);
    expect(view.filter((s) => s.label === 1 && s.kind === "panel").map((s) => [s.x, s.y])).toEqual([[38, 10], [38, 22.5]]);
  });

  test("eigen inhoud van label 2 blijft bij draaien, delen en tellen", () => {
    const text: El = { ...box, id: "t", type: "qr", text: "{nr}" } as El;
    const d = { ...newDesign(pair), elements: [box], second: [text] };
    expect(usesCounter(d)).toBe(true);
    expect(refit(d, pair, !d.landscape).second).toHaveLength(1);
    expect(refit(d, BUILTIN_FORMATS[0]).second).toBeUndefined();
    expect(parseDesigns(serializeDesigns([d]))[0].second).toMatchObject([{ type: "qr", text: "{nr}" }]);
    expect(parseDesigns(serializeDesigns([{ ...d, second: undefined }]))[0]).not.toHaveProperty("second");
  });
});
