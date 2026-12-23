import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseIcons, searchIcons } from "../src/lib/icons";

const icons = parseIcons(JSON.parse(readFileSync("public/icons/icons.json", "utf8")));
const top = (q: string) => searchIcons(icons, q).slice(0, 8).map((i) => i.name);

test.each([
  ["kabel", "plug"],
  ["stopcon", "outlet"],
  ["diepvries", "snowflake"],
  ["schroevendraaier", "screwdriver"],
  ["luier", "diaper"],
  ["Hond", "dog"],
  ["router", "router"],
])("%s vindt %s", (query, name) => expect(top(query)).toContain(name));

test("meerdere woorden moeten allemaal passen", () => {
  expect(top("kabel usb")).toContain("usb");
  expect(searchIcons(icons, "kabel qqqq")).toEqual([]);
  expect(searchIcons(icons, "  ")).toEqual([]);
});
