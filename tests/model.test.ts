import { describe, expect, test } from "vitest";
import { BUILTIN_FORMATS, designSize, fillTokens, newDesign, parseDesigns, refit, serializeDesigns, usesCounter, wifiText } from "../src/lib/model";
import { textTop } from "../src/lib/render";
import { STARTERS, fromStarter, text } from "../src/lib/starters";

const now = new Date(2026, 11, 23);

describe("invulvelden", () => {
  test("datum, datum met verschuiving en nummer", () => {
    expect(fillTokens("{datum}", 1, now)).toBe("23/12/2026");
    expect(fillTokens("{datum+30}", 1, now)).toBe("22/01/2027");
    expect(fillTokens("Doos {nr} {nr:3}", 7, now)).toBe("Doos 7 007");
    expect(fillTokens("{onbekend}", 7, now)).toBe("{onbekend}");
  });
  test("wifi-tekens worden ontsnapt", () => {
    expect(wifiText('Thuis;"1"', "a:b")).toBe('WIFI:T:WPA;S:Thuis\\;\\"1\\";P:a\\:b;;');
    expect(wifiText("Gast", "")).toBe("WIFI:T:nopass;S:Gast;;");
  });
});

describe("labels", () => {
  test("vouwlabel gebruikt de helft als ontwerpvlak", () => {
    const cable = BUILTIN_FORMATS.find((f) => f.name === "cable-white")!;
    expect(designSize(newDesign(cable))).toEqual({ w: 38, h: 25 });
    expect(designSize({ format: { ...cable, tail: 16 }, landscape: false })).toEqual({ w: 25, h: 30 });
  });
  test.each(BUILTIN_FORMATS)("voorbeelden en omzetten blijven binnen $id", (format) => {
    for (const s of STARTERS) {
      const d = fromStarter(s, format, true);
      for (const target of [d, ...BUILTIN_FORMATS.map((f) => refit(d, f))]) {
        const size = designSize(target);
        for (const e of target.elements) {
          expect(e.w).toBeGreaterThan(0);
          expect(e.h).toBeGreaterThan(0);
          expect(e.x).toBeGreaterThanOrEqual(-1e-6);
          expect(e.y).toBeGreaterThanOrEqual(-1e-6);
          expect(e.x + e.w).toBeLessThanOrEqual(size.w + 1e-6);
          expect(e.y + e.h).toBeLessThanOrEqual(size.h + 1e-6);
        }
      }
    }
  });
});

test("verticale plaats van tekst in het kader", () => {
  expect(textTop("top", 100, 40)).toBe(0);
  expect(textTop("middle", 100, 40)).toBe(30);
  expect(textTop("bottom", 100, 40)).toBe(60);
  // Oude ontwerpen: gecentreerd, ook als de tekst hoger is dan het kader.
  expect(textTop(undefined, 100, 40)).toBe(30);
  expect(textTop(undefined, 40, 100)).toBe(-30);
});

describe("delen", () => {
  const d = { ...newDesign(BUILTIN_FORMATS[0], "Soep"), elements: [text(1, 1, 10, 5, "{nr}")] };
  test("heen en terug", () => {
    const [back] = parseDesigns(serializeDesigns([d]));
    expect(back.name).toBe("Soep");
    expect(back.elements[0]).toMatchObject({ type: "text", text: "{nr}", w: 10 });
    expect(back.id).not.toBe(d.id);
    expect(usesCounter(back)).toBe(true);
  });
  test("tekst zonder verticale uitlijning blijft ongewijzigd en in het midden", () => {
    const [old] = parseDesigns(serializeDesigns([d]));
    expect(old.elements[0]).not.toHaveProperty("valign");
    expect({ ...old.elements[0], id: "" }).toEqual({ ...d.elements[0], id: "" });
  });
  test.each(["top", "middle", "bottom"] as const)("verticale uitlijning %s blijft bewaard", (valign) => {
    const [back] = parseDesigns(serializeDesigns([{ ...d, elements: [text(1, 1, 10, 5, "x", { valign })] }]));
    expect(back.elements[0]).toMatchObject({ valign });
  });
  test.each(["center", "", null, 1])("weigert verticale uitlijning %j", (valign) => {
    const bad = text(1, 1, 10, 5, "x", { valign: valign as never });
    expect(() => parseDesigns(serializeDesigns([{ ...d, elements: [bad] }]))).toThrow("invalid option");
  });
  test("weigert foute bestanden en externe afbeeldingen", () => {
    const image = { ...text(0, 0, 5, 5, ""), type: "image", src: "https://example.com/x.png" };
    expect(() => parseDesigns("{}")).toThrow();
    expect(() => parseDesigns(serializeDesigns([{ ...d, elements: [image as never] }]))).toThrow("invalid image");
    expect(() => parseDesigns(serializeDesigns([{ ...d, format: { ...d.format, w: 9999 } }]))).toThrow();
  });
});
