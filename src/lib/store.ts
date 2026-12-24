import { openDB, type DBSchema } from "idb";
import type { Design, LabelFormat } from "./model";

export interface CustomIcon {
  id: string;
  name: string;
  svg: string;
}
/** Wat we van een rol onthouden, met de barcode van de RFID-chip als sleutel. */
export interface KnownRoll {
  barcode: string;
  format: LabelFormat;
}

interface Schema extends DBSchema {
  designs: { key: string; value: Design };
  icons: { key: string; value: CustomIcon };
  rolls: { key: string; value: KnownRoll };
  formats: { key: string; value: LabelFormat };
}

const db = openDB<Schema>("etiketje", 1, {
  upgrade(d) {
    d.createObjectStore("designs", { keyPath: "id" });
    d.createObjectStore("icons", { keyPath: "id" });
    d.createObjectStore("rolls", { keyPath: "barcode" });
    d.createObjectStore("formats", { keyPath: "id" });
  },
});

type Store = "designs" | "icons" | "rolls" | "formats";
export const all = async <S extends Store>(store: S): Promise<Schema[S]["value"][]> => (await db).getAll(store);
export const put = async <S extends Store>(store: S, value: Schema[S]["value"]): Promise<void> => {
  await (await db).put(store, value);
};
export const remove = async (store: Store, key: string): Promise<void> => (await db).delete(store, key);

export interface Settings {
  lang: "nl" | "en";
  density: number;
  /** Afdrukprofiel van niimbluelib; "auto" laat de app kiezen. */
  profile: string;
  offsetX: number;
  offsetY: number;
  favorites: string[];
  recents: string[];
  recentFormats: string[];
  /** Kabellabels per twee: de staart zit aan de andere kant dan standaard. */
  mirrorPair: boolean;
}

const DEFAULTS: Settings = {
  lang: navigator.language?.startsWith("nl") ? "nl" : "en",
  density: 3,
  profile: "auto",
  offsetX: 0,
  offsetY: 0,
  favorites: [],
  recents: [],
  recentFormats: [],
  mirrorPair: false,
};

export const loadSettings = (): Settings => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("settings") ?? "{}") };
  } catch {
    return { ...DEFAULTS };
  }
};
export const saveSettings = (s: Settings): void => localStorage.setItem("settings", JSON.stringify(s));
