import { serializeDesigns, type Design } from "../lib/model";

export const shareDesigns = async (designs: Design[], name: string): Promise<void> => {
  const safe = name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "etiketje";
  const file = new File([serializeDesigns(designs)], `${safe}.json`, { type: "application/json" });
  // Op een gsm is delen handiger dan een download; op een pc andersom.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
    }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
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
