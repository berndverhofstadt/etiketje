import { NiimbotVirtualClient } from "@mmote/niimbluelib";

const packet = (cmd: number, data: number[]): string => {
  const sum = data.reduce((a, b) => a ^ b, cmd ^ data.length);
  return [0x55, 0x55, cmd, data.length, ...data, sum, 0xaa, 0xaa].map((b) => b.toString(16).padStart(2, "0")).join("");
};
const ascii = (s: string): number[] => [s.length, ...new TextEncoder().encode(s)];
const u16 = (n: number): number[] => [n >> 8, n & 0xff];

/** Rol in de demoprinter; leeg = chip onleesbaar, "geen" = een B3S die geen chips leest. */
export const demoDump = (barcode: string, pages: number): string => {
  const rfid = barcode && barcode !== "geen"
    ? [1, 2, 3, 4, 5, 6, 7, 8, ...ascii(barcode), ...ascii("DEMO000000000001"), ...u16(276), ...u16(41), 1, ...u16(230)]
    : [0];
  const lines: [string, string][] = [
    [`03${packet(0xc1, [1])}`, packet(0xc2, [1])],
    [packet(0x40, [8]), packet(0x48, u16(barcode === "geen" ? 262 : 272))],
    [packet(0x40, [0x0b]), packet(0x4b, ascii("DEMO").slice(1))],
    [packet(0x40, [0x0a]), packet(0x4a, [3])],
    [packet(0xdc, [3]), packet(0xde, [37, 1, 37, 7, ...u16(384), 2, 2, 1, 0])],
    [packet(0xdc, [1]), packet(0xdd, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, barcode ? 1 : 0])],
    [packet(0x1a, [1]), packet(0x1b, rfid)],
    ["555521*", packet(0x31, [1])],
    ["555523*", packet(0x33, [1])],
    ["555501*", packet(0x02, [1])],
    ["555503*", packet(0x04, [1])],
    ["555513*", packet(0x14, [1])],
    ["5555e3*", packet(0xe4, [1])],
    ["5555a3*", packet(0xb3, [...u16(pages), 100, 100])],
    ["5555f3*", packet(0xf4, [1])],
  ];
  const silent = ["555583*", "555584*", "555585*"].map((p) => `>> ${p}\n<< NA`);
  return [...lines.map(([q, a]) => `>> ${q}\n<< ${a}`), ...silent].join("\n");
};

/** Printer zonder toestel, om de app uit te proberen en te testen. */
export class DemoClient extends NiimbotVirtualClient {
  constructor(private barcode = "DEMO4030") {
    super();
    this.loadHexDump(demoDump(barcode, 1));
  }
  expectPages(pages: number): void {
    this.loadHexDump(demoDump(this.barcode, pages));
  }
}
