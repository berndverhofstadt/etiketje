import { translate } from "./dutch";

export interface Icon {
  id: string;
  name: string;
  words: string[];
  /** Alle woorden in één tekst, om snel te kunnen uitsluiten. */
  hay: string;
  body: string;
}

let cache: Promise<Icon[]> | undefined;

export const parseIcons = (raw: [string, string, string][]): Icon[] =>
  raw.map(([id, tags, body]) => {
    const name = id.slice(2);
    const words = [...name.split("-"), ...tags.split(/[\s/-]+/)].filter(Boolean);
    return { id, name, words, hay: `-${name} ${words.join(" ")}`, body };
  });

export const loadIcons = (): Promise<Icon[]> => {
  cache ??= fetch("./icons/icons.json")
    .then((r) => {
      if (!r.ok) throw new Error(`icons: ${r.status}`);
      return r.json();
    })
    .then(parseIcons)
    .catch((e) => {
      cache = undefined;
      throw e;
    });
  return cache;
};

export const iconSvg = (icon: Icon): string => {
  const attrs = icon.id.startsWith("t:")
    ? 'fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
    : 'fill="#000"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${attrs}>${icon.body.replaceAll("currentColor", "#000")}</svg>`;
};

const score = (icon: Icon, term: string): number => {
  if (!icon.hay.includes(term)) return 0;
  if (icon.name === term) return 100;
  const parts = term.split("-");
  if (parts.length > 1) return icon.name.includes(term) ? 70 : 0;
  const nameWords = icon.name.split("-");
  if (nameWords[0] === term) return 80 - nameWords.length;
  if (nameWords.includes(term)) return 65 - nameWords.length;
  if (icon.words.includes(term)) return 40 - nameWords.length;
  if (term.length >= 2 && nameWords.some((w) => w.startsWith(term))) return 30 - nameWords.length;
  if (term.length >= 3 && icon.words.some((w) => w.startsWith(term))) return 15 - nameWords.length;
  return 0;
};

export const searchIcons = (icons: Icon[], query: string, dutch = true): Icon[] => {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // Per woord telt de beste vertaling; een letterlijke Engelse treffer weegt iets minder dan een exacte Nederlandse.
  const terms = words.map((w) => {
    const nl = dutch ? translate(w) : [];
    return [...nl.map((t, i) => [t, 1 - i * 0.03] as const), [w, nl.length ? 0.6 : 1] as const];
  });
  const hits: [Icon, number][] = [];
  for (const icon of icons) {
    let total = 0;
    for (const options of terms) {
      const best = Math.max(...options.map(([t, weight]) => score(icon, t) * weight));
      if (best <= 0) {
        total = 0;
        break;
      }
      total += best;
    }
    if (total > 0) hits.push([icon, total + (icon.name.endsWith("-off") ? -10 : 0)]);
  }
  return hits.sort((a, b) => b[1] - a[1] || a[0].name.length - b[0].name.length).map(([i]) => i);
};
