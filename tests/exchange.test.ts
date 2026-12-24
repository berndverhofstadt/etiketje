import { afterEach, describe, expect, test, vi } from "vitest";
import { ImportError, importDesigns } from "../src/lib/import";
import { BUILTIN_FORMATS, newDesign, serializeDesigns, type Design } from "../src/lib/model";
import { canShareFiles, copyFrom, shareFile, templateFile } from "../src/ui/files";

vi.mock("../src/ui/ShareSheet.svelte", () => ({ default: {} }));
afterEach(() => vi.unstubAllGlobals());

const design = (name: string) => newDesign(BUILTIN_FORMATS[0], name);
const failure = (p: Promise<unknown>): Promise<ImportError> => p.then(() => { throw new Error("had moeten mislukken"); }, (e) => e);

describe("sjablonen toevoegen", () => {
  test("voegt toe zonder bestaande sjablonen te raken", async () => {
    const soep = design("Soep");
    const store = new Map<string, Design>([[soep.id, soep]]);
    const save = async (d: Design) => void store.set(d.id, d);
    const added = await importDesigns(serializeDesigns([soep, design("Soep"), design("Saus")]), ["Soep"], save);
    expect(added.map((d) => d.name)).toEqual(["Soep (2)", "Soep (3)", "Saus"]);
    expect(store.size).toBe(4);
    expect(store.get(soep.id)).toBe(soep);
  });
  test("bewaart van achter naar voor, zodat het eerste sjabloon vooraan komt", async () => {
    const saved: string[] = [];
    await importDesigns(serializeDesigns([design("A"), design("B")]), [], async (d) => void saved.push(d.name));
    expect(saved).toEqual(["B", "A"]);
  });
  test("een lange dubbele naam blijft opnieuw te importeren", async () => {
    const name = "x".repeat(200);
    const save = async () => {};
    const [copy] = await importDesigns(serializeDesigns([design(name)]), [name], save);
    await expect(importDesigns(serializeDesigns([copy]), [], save)).resolves.toHaveLength(1);
  });
  test("leest ook geplakte tekst met een bericht errond", async () => {
    const text = `\uFEFFHier is mijn sjabloon:\n${serializeDesigns([design("Soep")])}\nGroeten`;
    await expect(importDesigns(text, [], async () => {})).resolves.toHaveLength(1);
  });
  test.each([
    ["foreign", ""],
    ["foreign", "zomaar tekst"],
    ["foreign", '{"app":"iets anders","designs":[]}'],
    ["damaged", serializeDesigns([design("Soep")]).slice(0, -20)],
    ["damaged", serializeDesigns([design("Goed"), { ...design("Fout"), elements: [{ type: "?" } as never] }])],
    ["empty", serializeDesigns([])],
  ])("%s: bewaart niets", async (problem, text) => {
    const save = vi.fn(async () => {});
    const e = await failure(importDesigns(text, [], save));
    expect(e).toBeInstanceOf(ImportError);
    expect(e.problem).toBe(problem);
    expect(save).not.toHaveBeenCalled();
  });
  test("meldt hoeveel er bewaard is als de opslag vol raakt", async () => {
    const save = vi.fn(async () => {}).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("quota"));
    expect(await failure(importDesigns(serializeDesigns([design("A"), design("B")]), [], save))).toMatchObject({ problem: "storage", added: 1 });
  });
});

describe("bewaren en delen", () => {
  test("bestandsnaam zonder vreemde tekens, inhoud weer in te lezen", async () => {
    const file = templateFile([design("Soep")], "Soep / été?");
    expect(file.name).toBe("Soep  été.json");
    expect(templateFile([], "??").name).toBe("etiketje.json");
    await expect(importDesigns(await file.text(), [], async () => {})).resolves.toHaveLength(1);
  });
  test("delen enkel als de browser bestanden aankan", () => {
    const share = () => {};
    vi.stubGlobal("navigator", {});
    expect(canShareFiles()).toBe(false);
    vi.stubGlobal("navigator", { share, canShare: () => false });
    expect(canShareFiles()).toBe(false);
    vi.stubGlobal("navigator", { share, canShare: () => { throw new TypeError(); } });
    expect(canShareFiles()).toBe(false);
    vi.stubGlobal("navigator", { share, canShare: (d: ShareData) => d.files?.length === 1 });
    expect(canShareFiles()).toBe(true);
  });
  test("annuleren is geen fout, weigeren wel", async () => {
    const file = templateFile([], "");
    vi.stubGlobal("navigator", { share: async () => { throw new DOMException("", "AbortError"); } });
    await expect(shareFile(file)).resolves.toBeUndefined();
    vi.stubGlobal("navigator", { share: async () => { throw new DOMException("", "NotAllowedError"); } });
    await expect(shareFile(file)).rejects.toThrow();
  });
  test("kopiëren valt terug op selecteren als het klembord ontbreekt", async () => {
    const area = { value: "abc", focus: vi.fn(), setSelectionRange: vi.fn() } as unknown as HTMLTextAreaElement;
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("document", { execCommand: () => false });
    expect(await copyFrom(area)).toBe(false);
    expect(area.setSelectionRange).toHaveBeenCalledWith(0, 3);
  });
});
