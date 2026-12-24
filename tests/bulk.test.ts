import { LabelType, type RawPacketSentEvent } from "@mmote/niimbluelib";
import { describe, expect, test } from "vitest";
import {
  advance, defaultMapping, detectSeparator, fieldsOf, fillDesign, labelsLeft, lazyPages, needsCounter, parseRows, readList, textFits,
} from "../src/lib/bulk";
import { DemoClient, demoDump } from "../src/lib/demo";
import { BUILTIN_FORMATS, newDesign, type Design, type El } from "../src/lib/model";
import { print } from "../src/lib/printer";
import { text } from "../src/lib/starters";

const design = (...elements: El[]): Design => ({ ...newDesign(BUILTIN_FORMATS[0]), elements });
const qr = (value: string): El => ({ id: "qr", type: "qr", x: 0, y: 0, w: 20, h: 20, rot: 0, text: value });
const name = { ...text(0, 10, 40, 10, "Naam"), id: "name" };
const place = { ...text(0, 20, 40, 10, "Plaats"), id: "place" };
const date = { ...text(0, 0, 40, 10, "{datum}"), id: "date" };

describe("lijst lezen", () => {
  test("één label per regel, met leestekens die gewoon bij de tekst horen", () => {
    expect(parseRows('Zout, grof\r\n"Oma" koekjes\n5" buis; kort', "")).toEqual([["Zout, grof"], ['"Oma" koekjes'], ['5" buis; kort']]);
  });
  test("aanhalingstekens: scheidingsteken, regeleinde en dubbele aanhalingstekens binnen een vak", () => {
    expect(parseRows('a;"b;c"\n"regel 1\nregel 2";"zeg ""hallo"""', ";")).toEqual([["a", "b;c"], ["regel 1\nregel 2", 'zeg "hallo"']]);
    expect(parseRows('"a" , "b"', ",")).toEqual([["a", "b"]]);
  });
  test("lege vakken blijven op hun plaats", () => {
    expect(parseRows("a\t\tc\n\tb\t", "\t")).toEqual([["a", "", "c"], ["", "b", ""]]);
    expect(parseRows("", ";")).toEqual([[""]]);
  });
  test("lege regels worden overgeslagen en geteld, behalve aan het einde", () => {
    expect(readList("\uFEFFa\n\n  \nb\n\n", "", false)).toEqual({ rows: [["a"], ["b"]], columns: 1, skipped: 2 });
    expect(readList("Naam;Plaats\nZout;Kast", ";", true).rows).toEqual([["Zout", "Kast"]]);
    expect(readList("", "", false)).toEqual({ rows: [], columns: 0, skipped: 0 });
  });
  test("scheidingsteken herkennen", () => {
    const [one, two] = [design(name, date), design(name, place)];
    expect(detectSeparator("a\tb", one)).toBe("\t");
    expect(detectSeparator("Zout, grof\nPeper, fijn", one)).toBe("");
    expect(detectSeparator("Zout, grof\nPeper", two)).toBe("");
    expect(detectSeparator("Zout,Kast 1\n\nPeper,Kast 2\n", two)).toBe(",");
    expect(detectSeparator("Zout, grof;Kast\nPeper, fijn;Lade", two)).toBe(";");
  });
});

describe("ontwerp invullen", () => {
  test("kolommen gaan eerst naar teksten van boven naar onder, dan codes, dan velden die zichzelf invullen", () => {
    const d = design(qr("x"), place, date, name);
    expect(fieldsOf(d).map((f) => f.id)).toEqual(["date", "name", "place", "qr"]);
    expect(defaultMapping(d, 1)).toEqual({ name: 0, place: -1, qr: -1, date: -1 });
    expect(defaultMapping(d, 4)).toEqual({ name: 0, place: 1, qr: 2, date: 3 });
    expect(defaultMapping(design(date), 1)).toEqual({ date: 0 });
  });
  test("vult enkel de gekozen velden en laat het ontwerp zelf ongemoeid", () => {
    const d = design(name, place, qr("vast"));
    const filled = fillDesign(d, { name: 1, place: 5, qr: -1 }, ["a", "b"]);
    expect(filled.elements.map((e) => "text" in e && e.text)).toEqual(["b", "", "vast"]);
    expect(d.elements[0]).toMatchObject({ text: "Naam" });
  });
  test("een nummer mag ook uit de lijst komen", () => {
    const d = design(name);
    expect(needsCounter([fillDesign(d, { name: 0 }, ["Doos {nr:3}"])])).toBe(true);
    expect(needsCounter([fillDesign(d, { name: 0 }, ["Doos"])])).toBe(false);
  });
  test("tekst die niet past", () => {
    const measure = (s: string, size: number) => s.length * size;
    const box = text(0, 0, 12, 4, "");
    expect(textFits(box, "123456", measure)).toBe(true);
    expect(textFits(box, "1234567", measure)).toBe(false);
    expect(textFits(box, "1234 1234 1234", measure)).toBe(false);
    expect(textFits({ ...box, size: 3 }, "12345", measure)).toBe(false);
    expect(textFits({ ...box, rot: 90 }, "123456", measure)).toBe(false);
  });
});

test("posities tellen rijen en exemplaren", () => {
  expect(labelsLeft(10, 3, { row: 2, copies: 1 })).toBe(23);
  expect(advance({ row: 2, copies: 1 }, 4, 3)).toEqual({ row: 3, copies: 2 });
  expect(advance({ row: 0, copies: 0 }, 30, 3)).toEqual({ row: 10, copies: 0 });
});

/** Elke rij is te herkennen aan haar hoogte. */
const rowHeight = (row: number) => 8 + row;
const fakeCanvas = (row: number): HTMLCanvasElement => {
  const [width, height] = [16, rowHeight(row)];
  const data = new Uint8ClampedArray(width * height * 4);
  return { width, height, getContext: () => ({ getImageData: () => ({ data, width, height }) }) } as never;
};

const setup = async (client = new DemoClient()) => {
  const packets: Uint8Array[] = [];
  await client.connect();
  client.on("rawpacketsent", (e: RawPacketSentEvent) => packets.push(e.data));
  const rendered: number[] = [];
  const run = async (rows: number, copies: number, from = { row: 0, copies: 0 }, on: (n: number) => void = () => {}, finish = new AbortController()) => {
    let at = from;
    const progress: number[] = [];
    const pages = lazyPages(rows, copies, from, async (row) => {
      rendered.push(row);
      return fakeCanvas(row);
    });
    const error = await print(client, {
      pages, copies: 1, density: 3, labelType: LabelType.WithGaps, profile: "B1",
      onProgress: (p) => progress.push(p), signal: new AbortController().signal, finishAfter: finish.signal,
      onPrinted: (n) => {
        at = advance(from, n, copies);
        on(n);
      },
    }).then(() => undefined, (e: Error) => e.message);
    return { at, error, progress };
  };
  /** De rijen die echt verstuurd zijn, afgeleid uit de hoogte van elke pagina. */
  const sent = () => packets.filter((p) => p[2] === 0x13).map((p) => ((p[4] << 8) | p[5]) - 8);
  const ends = () => packets.filter((p) => p[2] === 0xf3).length;
  return { client, run, rendered, sent, ends };
};

describe("reeks afdrukken", () => {
  test("alle rijen en exemplaren, elke rij één keer en pas op tijd getekend", async () => {
    const s = await setup();
    const ahead: number[] = [];
    const { at, error, progress } = await s.run(3, 2, undefined, (n) => ahead.push(s.rendered.length - Math.ceil(n / 2)));
    expect(error).toBeUndefined();
    expect(s.sent()).toEqual([0, 0, 1, 1, 2, 2]);
    expect(s.rendered).toEqual([0, 1, 2]);
    expect(ahead).toEqual([0, 0, 0, 0, 0, 0]);
    expect(at).toEqual({ row: 3, copies: 0 });
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBe(100);
    expect(s.ends()).toBe(1);
    await s.client.disconnect();
  });

  test("stoppen maakt het label af; verdergaan slaat niets over en drukt niets dubbel", async () => {
    const s = await setup();
    const finish = new AbortController();
    const first = await s.run(3, 2, undefined, (n) => n === 3 && finish.abort(), finish);
    expect(first).toMatchObject({ error: undefined, at: { row: 1, copies: 1 } });
    expect(s.ends()).toBe(1);
    const second = await s.run(3, 2, first.at);
    expect(second.at).toEqual({ row: 3, copies: 0 });
    expect(s.sent()).toEqual([0, 0, 1, 1, 2, 2]);
    await s.client.disconnect();
  });

  test("valt de verbinding weg, dan is geweten vanaf welk label het verder moet", async () => {
    const s = await setup();
    const first = await s.run(4, 1, undefined, (n) => n === 2 && void s.client.disconnect());
    expect(first).toMatchObject({ error: "disconnected", at: { row: 2, copies: 0 } });
    const again = await setup();
    expect((await again.run(4, 1, first.at)).error).toBeUndefined();
    expect(again.sent()).toEqual([2, 3]);
    await again.client.disconnect();
  });

  test("een printerfout telt het mislukte label niet mee", async () => {
    // Na twee labels meldt de printer dat het papier op is (fout 2).
    class EmptyRoll extends DemoClient {
      expectPages(pages: number): void {
        super.expectPages(pages);
        if (pages === 3) this.loadHexDump(demoDump("", 2).replace(/(>> 5555a3\*\n<< )\w+/, "$15555b30a00026464000002000000b9aaaa"));
      }
    }
    const s = await setup(new EmptyRoll());
    const { at, error } = await s.run(4, 1);
    expect(error).toContain("Print error 2");
    expect(at).toEqual({ row: 2, copies: 0 });
    await s.client.disconnect();
  });
});

test("per twee: opeenvolgende labels samen, en het laatste vult zo nodig de lege plaats", async () => {
  const pairs = async (rows: number, copies: number, from = { row: 0, copies: 0 }) => {
    const seen: number[][] = [];
    for (const page of lazyPages(rows, copies, from, async (...r) => (seen.push(r), {} as HTMLCanvasElement), 2)) await page();
    return seen;
  };
  expect(await pairs(4, 1)).toEqual([[0, 1], [2, 3]]);
  expect(await pairs(3, 1)).toEqual([[0, 1], [2, 2]]);
  expect(await pairs(2, 3)).toEqual([[0, 0], [0, 1], [1, 1]]);
  expect(await pairs(3, 1, { row: 1, copies: 0 })).toEqual([[1, 2]]);
});
