import { parseDesigns, type Design } from "./model";

/**
 * foreign: geen Etiketje-bestand; damaged: wel van Etiketje, maar onvolledig of met ongeldige waarden;
 * empty: geen sjablonen erin; storage: de opslag van de browser weigerde.
 */
export type ImportProblem = "foreign" | "damaged" | "empty" | "storage";

export class ImportError extends Error {
  /** `added`: hoeveel sjablonen er al bewaard waren toen het misliep. */
  constructor(readonly problem: ImportProblem, readonly added = 0, options?: ErrorOptions) {
    super(problem, options);
  }
}

const freeName = (name: string, taken: Set<string>): string => {
  let free = name;
  // Namen langer dan 200 tekens weigert parseDesigns; blijf daar met het nummer onder.
  for (let n = 2; name && taken.has(free); n++) free = `${name.slice(0, 190)} (${n})`;
  taken.add(free);
  return free;
};

/**
 * Voegt gedeelde sjablonen toe, uit een bestand of uit geplakte tekst.
 * Bestaande sjablonen blijven altijd staan: parseDesigns geeft nieuwe id's, en een dubbele naam krijgt een nummer.
 */
export const importDesigns = async (
  text: string,
  existingNames: string[],
  save: (d: Design) => Promise<void>,
): Promise<Design[]> => {
  let designs: Design[];
  try {
    // Rond geplakte tekst staat soms nog een stuk van het bericht.
    designs = parseDesigns(text.slice(Math.max(0, text.indexOf("{")), text.lastIndexOf("}") + 1));
  } catch (cause) {
    throw new ImportError(/"app"\s*:\s*"etiketje"/.test(text) ? "damaged" : "foreign", 0, { cause });
  }
  if (!designs.length) throw new ImportError("empty");

  const taken = new Set(existingNames);
  const named = designs.map((d) => ({ ...d, name: freeName(d.name, taken) }));
  let added = 0;
  // Het laatst bewaarde sjabloon komt vooraan; van achter naar voor blijft de volgorde van het bestand.
  for (const d of [...named].reverse()) {
    try {
      await save(d);
    } catch (cause) {
      throw new ImportError("storage", added, { cause });
    }
    added++;
  }
  return named;
};
