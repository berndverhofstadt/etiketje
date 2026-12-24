<script lang="ts">
  import { LabelType } from "@mmote/niimbluelib";
  import { sizeText, uid, type LabelFormat } from "../lib/model";
  import Sheet from "./Sheet.svelte";
  import { app } from "./state.svelte";

  let { onclose, onpick }: { onclose: () => void; onpick: (f: LabelFormat) => void } = $props();

  let own = $state({ w: 40, h: 30, name: "", type: LabelType.WithGaps, fold: false, tail: 0 });
  const recent = $derived(
    app.settings.recentFormats.flatMap((id) => app.allFormats.find((f) => f.id === id) ?? []),
  );
  const rest = $derived(app.allFormats.filter((f) => !recent.includes(f)));
  const valid = $derived(own.w >= 5 && own.w <= 120 && own.h >= 5 && own.h <= 300 && own.tail >= 0 && own.tail <= own.h - 5);

  const create = async () => {
    const f: LabelFormat = { ...$state.snapshot(own), id: uid(), name: own.name.trim() || app.t("Eigen label", "Custom label"), color: "#ffffff", custom: true };
    await app.addFormat(f);
    onpick(f);
  };
  const adjust = (f: LabelFormat) => {
    own = { w: f.w, h: f.h, name: app.formatName(f), type: f.type, fold: !!f.fold, tail: f.tail ?? 0 };
    document.getElementById("own-label")?.scrollIntoView({ behavior: "smooth" });
  };
</script>

{#snippet option(f: LabelFormat)}
  <button class="opt" onclick={() => onpick($state.snapshot(f) as LabelFormat)}>
    <span class="box"><span class="chip" style:background={f.color} style:width="{Math.min(56, f.w)}px" style:aspect-ratio="{f.w} / {f.h}"></span></span>
    <strong>{sizeText(f)}</strong>
    <span class="muted">{app.formatName(f)}</span>
  </button>
{/snippet}

<Sheet title={app.t("Welk label zit erin?", "Which label is loaded?")} {onclose} tall>
  {#if recent.length}
    <h3>{app.t("Laatst gebruikt", "Recently used")}</h3>
    <div class="grid">{#each recent as f (f.id)}{@render option(f)}{/each}</div>
  {/if}
  <h3>{app.t("Alle labels", "All labels")}</h3>
  <div class="grid">{#each rest as f (f.id)}{@render option(f)}{/each}</div>

  <h3 id="own-label">{app.t("Eigen formaat", "Custom size")}</h3>
  <button class="btn" onclick={() => adjust(app.format)}>{app.t("Begin van het huidige label", "Start from the current label")}</button>
  <div class="stack" style="margin-top:14px">
    <div class="two">
      <label>{app.t("Breedte (mm)", "Width (mm)")}<input type="number" inputmode="decimal" min="5" max="120" bind:value={own.w} /></label>
      <label>{app.t("Lengte (mm)", "Length (mm)")}<input type="number" inputmode="decimal" min="5" max="300" bind:value={own.h} /></label>
    </div>
    <p class="muted small">{app.t("Lengte is de richting waarin het label uit de printer komt.", "Length is the direction in which the label leaves the printer.")}</p>
    <label>{app.t("Naam", "Name")}<input bind:value={own.name} maxlength="60" /></label>
    <label>{app.t("Soort", "Type")}
      <select bind:value={own.type}>
        <option value={LabelType.WithGaps}>{app.t("Los label met tussenruimte", "Die-cut with gap")}</option>
        <option value={LabelType.Transparent}>{app.t("Transparant", "Transparent")}</option>
        <option value={LabelType.Black}>{app.t("Met zwarte markering", "Black mark")}</option>
        <option value={LabelType.Continuous}>{app.t("Doorlopend", "Continuous")}</option>
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={own.fold} />{app.t("Vouwlabel: druk beide helften", "Fold-over: print both halves")}</label>
    <label>{app.t("Onbedrukte staart (mm)", "Unprinted tail (mm)")}<input type="number" inputmode="decimal" min="0" bind:value={own.tail} /></label>
    <button class="btn primary" disabled={!valid} onclick={create}>{app.t("Bewaar en gebruik", "Save and use")}</button>
  </div>
</Sheet>

<style>
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 10px; }
  .opt { border: 1px solid var(--line); background: var(--bg); border-radius: 12px; padding: 10px 6px; display: grid; justify-items: center; gap: 3px; font-size: 0.85rem; }
  .box { height: 84px; display: grid; place-items: center; }
  .chip { max-height: 80px; border-radius: 3px; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.2); }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .small { font-size: 0.85rem; margin: -6px 0 0; }
</style>
