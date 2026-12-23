<script lang="ts">
  import { printTaskNames } from "@mmote/niimbluelib";
  import { parseDesigns, type Design } from "../lib/model";
  import { shareDesigns } from "./files";
  import Ico from "./Ico.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "./state.svelte";

  let { onclose }: { onclose: () => void } = $props();
  let message = $state("");
  let input: HTMLInputElement;

  const load = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const designs = parseDesigns(await file.text());
      for (const d of designs) await app.saveDesign(d);
      message = app.t(`${designs.length} sjablonen toegevoegd`, `${designs.length} templates added`);
    } catch (e) {
      message = app.t("Dit bestand is geen geldig Etiketje-sjabloon.", "This file is not a valid Etiketje template.");
      console.warn(e);
    }
    input.value = "";
  };
</script>

<Sheet title={app.t("Instellingen", "Settings")} onclose={() => { app.save(); onclose(); }}>
  <div class="stack">
    <label>{app.t("Taal", "Language")}
      <select bind:value={app.settings.lang} onchange={() => app.save()}><option value="nl">Nederlands</option><option value="en">English</option></select>
    </label>

    <h3>{app.t("Sjablonen", "Templates")}</h3>
    <div class="row">
      <button class="btn" onclick={() => input.click()}><Ico name="upload" size={18} />{app.t("Open bestand", "Open file")}</button>
      <button class="btn" disabled={!app.designs.length} onclick={() => shareDesigns($state.snapshot(app.designs) as Design[], app.t("etiketje-sjablonen", "etiketje-templates"))}><Ico name="share" size={18} />{app.t("Deel alles", "Share all")}</button>
    </div>
    <input bind:this={input} type="file" accept=".json,application/json" hidden onchange={load} />
    {#if message}<p role="status">{message}</p>{/if}

    <h3>{app.t("Afdrukken", "Printing")}</h3>
    <label>{app.t("Afdrukprofiel", "Print profile")}
      <select bind:value={app.settings.profile} onchange={() => app.save()}>
        <option value="auto">{app.t("Automatisch", "Automatic")}</option>
        {#each printTaskNames as p (p)}<option>{p}</option>{/each}
      </select>
    </label>
    <p class="muted">{app.t("Komt er niets of enkel een leeg label uit? Probeer dan een ander profiel.", "Nothing or only a blank label? Try another profile.")}</p>
    <div class="two">
      <label>{app.t("Naar rechts (mm)", "Shift right (mm)")}<input type="number" step="0.5" min="-10" max="10" bind:value={app.settings.offsetX} /></label>
      <label>{app.t("Naar onder (mm)", "Shift down (mm)")}<input type="number" step="0.5" min="-10" max="10" bind:value={app.settings.offsetY} /></label>
    </div>

    {#if app.rolls.length}
      <h3>{app.t("Onthouden rollen", "Remembered rolls")}</h3>
      {#each app.rolls as r (r.barcode)}
        <div class="rollrow">
          <span>{r.format.w} × {r.format.h} mm, {app.formatName(r.format)}<br /><small class="muted">{r.barcode}</small></span>
          <button class="icon-btn" aria-label={app.t("Vergeet rol", "Forget roll")} onclick={() => app.forgetRoll(r.barcode)}><Ico name="trash" size={18} /></button>
        </div>
      {/each}
    {/if}

    <p class="muted small">
      {app.t("Etiketje is een onafhankelijk project en hoort niet bij Niimbot. Alles blijft op dit toestel.", "Etiketje is an independent project, not affiliated with Niimbot. Everything stays on this device.")}
      {app.t("Met dank aan niimbluelib, Tabler Icons en Material Design Icons.", "Thanks to niimbluelib, Tabler Icons and Material Design Icons.")}
    </p>
  </div>
</Sheet>

<style>
  h3 { margin: 10px 0 -4px; }
  p { margin: 0; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .rollrow { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--line); }
  .small { font-size: 0.85rem; }
</style>
