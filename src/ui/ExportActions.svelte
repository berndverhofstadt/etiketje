<script lang="ts">
  import { tick } from "svelte";
  import { serializeDesigns, type Design } from "../lib/model";
  import { canShareFiles, copyFrom, saveFile, shareFile, templateFile } from "./files";
  import Ico from "./Ico.svelte";
  import { app } from "./state.svelte";

  let { designs, name }: { designs: Design[]; name: string } = $props();

  const canShare = canShareFiles();
  let message = $state("");
  let error = $state("");
  let text = $state("");
  let area = $state<HTMLTextAreaElement>();

  const reset = () => {
    message = error = text = "";
  };

  const save = () => {
    reset();
    saveFile(templateFile(designs, name));
    message = app.t("Kijk bij je downloads voor het bestand.", "Look for the file in your downloads.");
  };

  const share = async () => {
    reset();
    try {
      await shareFile(templateFile(designs, name));
    } catch (e) {
      error = app.t("Delen lukt niet in deze browser. Bewaar het bestand of kopieer het als tekst.", "Sharing does not work in this browser. Save the file or copy it as text.");
      console.warn(e);
    }
  };

  const copy = async () => {
    reset();
    text = serializeDesigns(designs);
    await tick();
    if (await copyFrom(area!)) message = app.t("Gekopieerd. Plak de tekst in een bericht of notitie.", "Copied. Paste the text into a message or note.");
    else error = app.t("Kopiëren lukt niet vanzelf. Selecteer de tekst hieronder en kopieer ze zelf.", "Automatic copying failed. Select the text below and copy it yourself.");
  };
</script>

<div class="stack">
  <div class="actions">
    <button class="btn" onclick={save}><Ico name="download" size={18} />{app.t("Bewaar bestand", "Save file")}</button>
    {#if canShare}<button class="btn" onclick={share}><Ico name="share" size={18} />{app.t("Deel bestand", "Share file")}</button>{/if}
    <button class="btn" onclick={copy}><Ico name="copy" size={18} />{app.t("Kopieer als tekst", "Copy as text")}</button>
  </div>
  {#if message}<p role="status">{message}</p>{/if}
  {#if error}<p class="warn" role="alert">{error}</p>{/if}
  {#if text}<textarea bind:this={area} readonly rows="4" value={text} aria-label={app.t("Sjabloon als tekst", "Template as text")}></textarea>{/if}
  <p class="muted">
    {app.t(
      "Gebeurt er niets? Kopieer dan als tekst. De ontvanger kiest in Etiketje “Sjabloon uploaden” of “Plak tekst”.",
      "Nothing happening? Copy as text instead. The recipient picks “Upload template” or “Paste text” in Etiketje.",
    )}
  </p>
</div>

<style>
  p { margin: 0; }
  .actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
  .muted { font-size: 0.9rem; }
  textarea { resize: vertical; font-size: 16px; }
</style>
