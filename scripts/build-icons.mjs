// Maakt public/icons/icons.json: naam, zoekwoorden en SVG-inhoud van alle iconen.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const out = [];
const T = "node_modules/@tabler/icons";
const meta = JSON.parse(readFileSync(`${T}/icons.json`, "utf8"));
const body = (svg) => svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>")).replace(/\s*\n\s*/g, "").trim();

for (const [name, m] of Object.entries(meta)) {
  if (m.category === "Brand" || name.startsWith("brand-")) continue;
  const tags = (m.tags ?? []).map(String);
  if (m.styles.outline) {
    const svg = readFileSync(`${T}/icons/outline/${name}.svg`, "utf8");
    out.push([`t:${name}`, tags.join(" "), body(svg).replace('<path stroke="none" d="M0 0h24v24H0z" fill="none" />', "")]);
  }
  if (m.styles.filled) {
    out.push([`f:${name}`, tags.join(" "), body(readFileSync(`${T}/icons/filled/${name}.svg`, "utf8"))]);
  }
}

const M = "node_modules/@mdi/svg";
const files = new Set(readdirSync(`${M}/svg`));
for (const m of JSON.parse(readFileSync(`${M}/meta.json`, "utf8"))) {
  if (m.deprecated || m.tags.includes("Brand / Logo") || !files.has(`${m.name}.svg`)) continue;
  out.push([`m:${m.name}`, [...m.aliases, ...m.tags].join(" ").toLowerCase(), body(readFileSync(`${M}/svg/${m.name}.svg`, "utf8"))]);
}

mkdirSync("public/icons", { recursive: true });
const json = JSON.stringify(out);
writeFileSync("public/icons/icons.json", json);
console.log(`${out.length} iconen, ${(json.length / 1e6).toFixed(1)} MB`);
