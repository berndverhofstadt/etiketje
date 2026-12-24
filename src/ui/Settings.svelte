<script lang="ts">
  import { printTaskNames } from "@mmote/niimbluelib";
  import type { Design } from "../lib/model";
  import ExportActions from "./ExportActions.svelte";
  import Ico from "./Ico.svelte";
  import ImportActions from "./ImportActions.svelte";
  import Sheet from "./Sheet.svelte";
  import { sizeText } from "../lib/model";
  import { app } from "./state.svelte";

  let { onclose }: { onclose: () => void } = $props();
</script>

<Sheet title={app.t("Instellingen", "Settings")} onclose={() => { app.save(); onclose(); }}>
  <div class="stack">
    <label>{app.t("Taal", "Language")}
      <select bind:value={app.settings.lang} onchange={() => app.save()}><option value="nl">Nederlands</option><option value="en">English</option></select>
    </label>

    <h3>{app.t("Sjablonen", "Templates")}</h3>
    <ImportActions />
    {#if app.designs.length}
      <h3>{app.t("Al je sjablonen bewaren of delen", "Save or share all your templates")}</h3>
      <ExportActions designs={$state.snapshot(app.designs) as Design[]} name={app.t("etiketje-sjablonen", "etiketje-templates")} />
    {/if}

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
          <span>{sizeText(r.format)} mm, {app.formatName(r.format)}<br /><small class="muted">{r.barcode}</small></span>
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
