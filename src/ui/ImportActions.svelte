<script lang="ts">
  import { ImportError, importDesigns } from "../lib/import";
  import { sameSize } from "../lib/model";
  import Ico from "./Ico.svelte";
  import { app } from "./state.svelte";

  let { onadded }: { onadded?: () => void } = $props();

  let input: HTMLInputElement;
  let pasting = $state(false);
  let pasted = $state("");
  let busy = $state(false);
  let message = $state("");
  let error = $state("");

  const explain = (e: unknown): string => {
    const { problem, added } = e instanceof ImportError ? e : new ImportError("foreign");
    switch (problem) {
      case "damaged":
        return app.t("Dit sjabloon is onvolledig of beschadigd. Er is niets toegevoegd. Vraag het opnieuw aan de afzender.", "This template is incomplete or damaged. Nothing was added. Ask the sender for a new copy.");
      case "empty":
        return app.t("Hier zitten geen sjablonen in.", "There are no templates in this.");
      case "storage":
        return app.t(`Je browser kon niet alles bewaren; misschien is de opslag vol. Toegevoegd: ${added}.`, `Your browser could not save everything; its storage may be full. Added: ${added}.`);
      default:
        return app.t("Dit is geen Etiketje-sjabloon. Kies een .json-bestand dat met Etiketje bewaard of gedeeld is.", "This is not an Etiketje template. Pick a .json file that was saved or shared with Etiketje.");
    }
  };

  const load = async (read: () => Promise<string>): Promise<boolean> => {
    if (busy) return false;
    busy = true;
    message = error = "";
    try {
      const added = await importDesigns(await read(), app.designs.map((d) => d.name), (d) => app.saveDesign(d));
      const n = added.length;
      message = n === 1
        ? app.t(`1 sjabloon toegevoegd: ${added[0].name || "zonder naam"}.`, `1 template added: ${added[0].name || "untitled"}.`)
        : app.t(`${n} sjablonen toegevoegd.`, `${n} templates added.`);
      // Anders lijkt er niets gebeurd: die groep staat onder de voorbeelden.
      const elsewhere = added.filter((d) => !sameSize(d.format, app.format)).length;
      if (elsewhere) message += " " + app.t(`${elsewhere} voor een ander label, onderaan op het beginscherm.`, `${elsewhere} for another label, at the bottom of the home screen.`);
      onadded?.();
      return true;
    } catch (e) {
      error = explain(e);
      console.warn(e);
      return false;
    } finally {
      busy = false;
    }
  };

  const upload = async () => {
    const file = input.files?.[0];
    if (!file) return;
    await load(() => file.text());
    // Leegmaken, zodat hetzelfde bestand opnieuw kiezen ook werkt.
    input.value = "";
  };

  const paste = async () => {
    if (!(await load(async () => pasted))) return;
    pasted = "";
    pasting = false;
  };
</script>

<div class="import">
  <div class="row">
    <button class="btn" disabled={busy} onclick={() => input.click()}><Ico name="upload" size={20} />{app.t("Sjabloon uploaden", "Upload template")}</button>
    <button class="btn" aria-expanded={pasting} onclick={() => (pasting = !pasting)}><Ico name="clipboard-text" size={20} />{app.t("Plak tekst", "Paste text")}</button>
  </div>
  <input bind:this={input} type="file" accept=".json,.txt,application/json,text/plain" hidden onchange={upload} />
  {#if pasting}
    <label class="field">{app.t("Plak hier een sjabloon dat als tekst gedeeld is", "Paste a template that was shared as text")}
      <textarea rows="4" bind:value={pasted} autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
    </label>
    <button class="btn primary" disabled={busy || !pasted.trim()} onclick={paste}>{app.t("Voeg toe", "Add")}</button>
  {/if}
  {#if message}<p class="ok" role="status">{message}</p>{/if}
  {#if error}<p class="warn" role="alert">{error}</p>{/if}
</div>

<style>
  .import { display: grid; gap: 10px; }
  .row .btn { flex: 1 1 auto; }
  .ok { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--soft); overflow-wrap: anywhere; }
  textarea { resize: vertical; }
</style>
