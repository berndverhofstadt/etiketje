import { mount, unmount } from "svelte";
import { serializeDesigns, type Design } from "../lib/model";
import ShareSheet from "./ShareSheet.svelte";

export const templateFile = (designs: Design[], name: string): File => {
  const safe = name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "etiketje";
  return new File([serializeDesigns(designs)], `${safe}.json`, { type: "application/json" });
};

/** Of deze browser zegt bestanden te kunnen delen. Dat het deelvenster ook echt opent, is daarmee niet zeker. */
export const canShareFiles = (): boolean => {
  try {
    return typeof navigator.share === "function" && !!navigator.canShare?.({ files: [templateFile([], "")] });
  } catch {
    return false;
  }
};

/** Opent het deelvenster. Zelf annuleren is geen fout. */
export const shareFile = async (file: File): Promise<void> => {
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
  }
};

export const saveFile = (file: File): void => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

/** Kopieert de tekst uit een zichtbaar tekstvak; geeft false als de gebruiker het zelf moet doen. */
export const copyFrom = async (area: HTMLTextAreaElement): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(area.value);
    return true;
  } catch {
    // Het klembord ontbreekt via http en in sommige iPhone-apps; de oude manier werkt daar soms wel.
    area.focus();
    area.setSelectionRange(0, area.value.length);
    return document.execCommand("copy");
  }
};

/** Laat de gebruiker kiezen: bewaren als bestand, delen of kopiëren als tekst. */
export const shareDesigns = (designs: Design[], name: string): void => {
  const sheet = mount(ShareSheet, {
    target: document.body,
    props: { designs, name, onclose: () => void unmount(sheet) },
  });
};

/** Verkleint een foto tot wat een label nodig heeft, zodat sjablonen klein blijven. */
export const readImage = async (file: File): Promise<{ src: string; ratio: number }> => {
  const bitmap = await createImageBitmap(file);
  const s = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bitmap.width * s));
  c.height = Math.max(1, Math.round(bitmap.height * s));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  return { src: c.toDataURL("image/jpeg", 0.9), ratio: bitmap.width / bitmap.height };
};
