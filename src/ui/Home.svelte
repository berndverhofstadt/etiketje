<script lang="ts">
  import { fromStarter, STARTERS } from "../lib/starters";
  import { sameSize, type Design } from "../lib/model";
  import Ico from "./Ico.svelte";
  import ImportActions from "./ImportActions.svelte";
  import { app } from "./state.svelte";
  import Thumb from "./Thumb.svelte";

  let { onnew, onstarter, onopen, onlabels, onprinter, onsettings }: {
    onnew: () => void;
    onstarter: (id: string) => void;
    onopen: (d: Design) => void;
    onlabels: () => void;
    onprinter: () => void;
    onsettings: () => void;
  } = $props();

  let query = $state("");
  const found = $derived(app.designs.filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase())));
  const fitting = $derived(found.filter((d) => sameSize(d.format, app.format)));
  const others = $derived(found.filter((d) => !sameSize(d.format, app.format)));
  const starters = $derived(STARTERS.map((s) => ({ s, d: fromStarter(s, $state.snapshot(app.format), app.nl) })));
</script>

{#snippet card(d: Design)}
  <div class="card">
    <button class="open" onclick={() => onopen(d)}>
      <span class="pic"><Thumb design={d} /></span>
      <span class="name">{d.name || app.t("Zonder naam", "Untitled")}</span>
      {#if !sameSize(d.format, app.format)}<span class="muted size">{d.format.w} × {d.format.h} mm</span>{/if}
    </button>
    <button
      class="icon-btn del"
      aria-label={app.t(`Verwijder ${d.name}`, `Delete ${d.name}`)}
      onclick={() => confirm(app.t("Dit sjabloon verwijderen?", "Delete this template?")) && app.deleteDesign(d.id)}>
      <Ico name="trash" size={18} />
    </button>
  </div>
{/snippet}

<main>
  <header>
    <h1>Etiketje</h1>
    <button class="btn" onclick={onprinter}>
      <Ico name="printer" size={20} />
      {app.status === "on" ? app.modelName() : app.status === "connecting" ? app.t("Verbinden…", "Connecting…") : app.t("Verbind printer", "Connect printer")}
    </button>
    <button class="icon-btn" onclick={onsettings} aria-label={app.t("Instellingen", "Settings")}><Ico name="settings" /></button>
  </header>

  <button class="roll" onclick={onlabels}>
    <span class="chip" style:background={app.format.color} style:aspect-ratio="{app.format.w} / {app.format.h}"></span>
    <span class="info">
      <strong>{app.format.w} × {app.format.h} mm</strong>
      <span class="muted">
        {app.formatName(app.format)}{#if app.roll?.format && app.roll.barcode}, {app.t("rol herkend", "roll recognised")}{/if}{#if app.roll?.total}, {app.t(`nog ${app.roll.total - (app.roll.used ?? 0)}`, `${app.roll.total - (app.roll.used ?? 0)} left`)}{/if}
      </span>
    </span>
    <span class="change">{app.t("Wijzig", "Change")}</span>
  </button>
  {#if app.quickFormats.length}
    <div class="quick" role="group" aria-label={app.t("Wissel van label", "Switch label")}>
      {#each app.quickFormats as f (f.id)}
        <button onclick={() => app.chooseFormat(f)}><span class="dot" style:background={f.color}></span>{f.w} × {f.h} {app.formatName(f)}</button>
      {/each}
    </div>
  {/if}
  {#if app.status === "on" && app.readsRolls && !app.roll?.format}
    <p class="warn">
      {app.roll?.barcode
        ? app.t("Nieuwe rol. Tik hierboven en kies het formaat; de app onthoudt het.", "New roll. Tap above and pick the size; the app will remember it.")
        : app.t("De printer kon de rol niet lezen. Kies hierboven zelf het label.", "The printer could not read the roll. Pick the label above.")}
    </p>
  {/if}

  <button class="btn primary new" onclick={onnew}><Ico name="plus" />{app.t("Leeg label", "Blank label")}</button>
  <ImportActions onadded={() => (query = "")} />

  {#if app.designs.length > 5}
    <input type="search" bind:value={query} placeholder={app.t("Zoek in je sjablonen", "Search your templates")} aria-label={app.t("Zoek in je sjablonen", "Search your templates")} />
  {/if}

  {#if fitting.length}
    <h2>{app.t("Jouw sjablonen voor dit label", "Your templates for this label")}</h2>
    <div class="grid">{#each fitting as d (d.id)}{@render card(d)}{/each}</div>
  {/if}

  {#if !query}
    <h2>{app.t("Begin met een voorbeeld", "Start from an example")}</h2>
    <div class="grid">
      {#each starters as { s, d } (s.id)}
        <div class="card">
          <button class="open" onclick={() => onstarter(s.id)}>
            <span class="pic"><Thumb design={d} /></span>
            <span class="name">{app.t(s.nl, s.en)}</span>
          </button>
        </div>
      {/each}
    </div>
  {/if}

  {#if others.length}
    <h2>{app.t("Voor een ander label", "For another label")}</h2>
    <p class="muted hint">{app.t("Bij het openen wordt een kopie passend gemaakt.", "Opening makes a copy that fits.")}</p>
    <div class="grid">{#each others as d (d.id)}{@render card(d)}{/each}</div>
  {/if}
</main>

<style>
  main { max-width: 900px; margin: 0 auto; padding: calc(12px + env(safe-area-inset-top)) 16px calc(32px + env(safe-area-inset-bottom)); display: grid; gap: 12px; }
  header { display: flex; align-items: center; gap: 4px; }
  h1 { font-size: 1.35rem; margin: 0; flex: 1; letter-spacing: -0.02em; }
  h2 { font-size: 1rem; margin: 14px 0 0; }
  .hint { margin: -6px 0 0; font-size: 0.9rem; }
  .roll { display: flex; align-items: center; gap: 14px; text-align: left; padding: 12px 16px; border: 1px solid var(--line); background: var(--surface); border-radius: 14px; }
  .chip { height: 52px; max-width: 70px; border-radius: 4px; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.2); flex: none; }
  .info { display: grid; gap: 2px; flex: 1; }
  .info strong { font-size: 1.15rem; font-variant-numeric: tabular-nums; }
  .info .muted { font-size: 0.9rem; }
  .change { font-weight: 600; color: var(--accent); }
  .quick { display: flex; gap: 8px; overflow-x: auto; margin: 0 -16px; padding: 2px 16px; }
  .quick button { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; border-radius: 22px; border: 1px solid var(--line); background: var(--surface); white-space: nowrap; font-size: 0.9rem; }
  .dot { width: 14px; height: 14px; border-radius: 3px; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.25); }
  .new { min-height: 52px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
  .card { position: relative; background: var(--soft); border-radius: 14px; }
  .open { width: 100%; height: 100%; border: 0; background: none; padding: 14px 12px 12px; display: grid; gap: 4px; justify-items: center; align-content: space-between; border-radius: 14px; }
  .pic { width: 100%; min-height: 110px; display: grid; place-items: center; margin-bottom: 6px; }
  .name { font-weight: 600; font-size: 0.92rem; overflow-wrap: anywhere; }
  .size { font-size: 0.82rem; }
  .del { position: absolute; top: 0; right: 0; color: var(--muted); }
</style>
