<script lang="ts">
  import { PrinterErrorCode, PrintError } from "@mmote/niimbluelib";
  import { perSheet, sameSize, sizeText, usesCounter, type Design } from "../lib/model";
  import { print } from "../lib/printer";
  import { renderForPrint, type Numbered } from "../lib/render";
  import BulkPrint, { unfinished } from "./BulkPrint.svelte";
  import Ico from "./Ico.svelte";
  import Preview from "./Preview.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "./state.svelte";

  let { design, onclose, onprinter }: { design: Design; onclose: () => void; onprinter: () => void } = $props();

  let copies = $state(1);
  let first = $state(1);
  let busy = $state(false);
  let percent = $state(0);
  let error = $state("");
  let abort: AbortController | undefined;
  // Een lijst die halverwege stopte, staat meteen weer klaar.
  // svelte-ignore state_referenced_locally
  let bulk = $state(unfinished(design.id));

  const counter = $derived(usesCounter(design));
  const mismatch = $derived(app.status === "on" && app.roll?.format && !sameSize(app.roll.format, design.format));
  const validCopies = $derived(Number.isInteger(copies) && copies >= 1 && copies <= 200);

  // Zit dezelfde rol erin, dan telt het type dat de chip doorgaf.
  const labelType = $derived((app.roll?.format && !mismatch ? app.roll.format : design.format).type);

  const per = $derived(perSheet(design.format));

  const render = (d: Design, nr: number, second?: Numbered) =>
    renderForPrint($state.snapshot(d) as Design, app.dpmm(), nr, {
      headPixels: app.client?.getPrinterInfo().printheadWidth,
      offsetX: app.settings.offsetX || 0,
      offsetY: app.settings.offsetY || 0,
      mirror: app.settings.mirrorPair,
    }, second && { ...second, design: $state.snapshot(second.design) as Design });

  const messages: Record<string, [string, string]> = {
    stalled: ["De printer reageert niet meer. Kijk of de klep dicht is en er nog labels zijn.", "The printer stopped responding. Check the lid and the labels."],
    disconnected: ["De verbinding met de printer viel weg.", "The printer disconnected."],
    cancelled: ["Afdrukken gestopt.", "Printing stopped."],
  };
  const explain = (e: unknown): string => {
    if (e instanceof PrintError) {
      if (e.reasonId === PrinterErrorCode.CoverOpen) return app.t("De klep van de printer staat open.", "The printer lid is open.");
      if ([PrinterErrorCode.LackPaper, PrinterErrorCode.PaperOutException].includes(e.reasonId))
        return app.t("De labels zijn op of zitten niet goed in de printer.", "The printer is out of labels, or they are not seated properly.");
    }
    const m = e instanceof Error ? e.message : String(e);
    return messages[m] ? app.t(...messages[m]) : `${app.t("Afdrukken lukte niet", "Printing failed")}: ${m}`;
  };

  const start = async () => {
    if (!app.client || busy) return;
    busy = true;
    error = "";
    percent = 0;
    abort = new AbortController();
    try {
      const pages = counter ? await Promise.all(Array.from({ length: copies }, (_, i) => render(design, first + i * per))) : [await render(design, 1)];
      await print(app.client, {
        pages,
        copies: counter ? 1 : copies,
        density: app.settings.density,
        labelType,
        profile: app.profile(),
        onProgress: (p) => (percent = p),
        signal: abort.signal,
      });
      percent = 100;
      app.say(app.t("Afgedrukt", "Printed"));
      if (counter) first += copies * per;
    } catch (e) {
      error = explain(e);
    } finally {
      busy = false;
    }
  };
</script>

{#snippet settings()}
  {#if mismatch && app.roll?.format}
    <p class="warn">{app.t(`In de printer zit een label van ${sizeText(app.roll.format)} mm. Dit ontwerp is voor ${sizeText(design.format)} mm.`, `The printer holds a ${sizeText(app.roll.format)} mm label. This design is ${sizeText(design.format)} mm.`)}</p>
  {/if}
  {#if per > 1}
    <label class="check"><input type="checkbox" bind:checked={app.settings.mirrorPair} onchange={() => app.save()} disabled={busy} />{app.t("Staart aan de andere kant (vergelijk het voorbeeld met je rol)", "Tail on the other side (compare the preview with your roll)")}</label>
  {/if}
  <label>{app.t("Donkerheid", "Density")}: {app.settings.density}
    <input type="range" min={app.model()?.densityMin ?? 1} max={app.model()?.densityMax ?? 5} bind:value={app.settings.density} onchange={() => app.save()} disabled={busy} />
  </label>
{/snippet}

<Sheet title={app.t("Afdrukken", "Print")} onclose={() => (busy ? undefined : onclose())}>
  <div class="stack">
    <div class="seg">
      <button aria-pressed={!bulk} disabled={busy} onclick={() => (bulk = false)}>{app.t("Eén label", "One label")}</button>
      <button aria-pressed={bulk} disabled={busy} onclick={() => (bulk = true)}>{app.t("Bulk: een lijst", "Bulk: a list")}</button>
    </div>
    {#if bulk}
      <BulkPrint {design} {render} {labelType} {explain} {onprinter} bind:busy>{@render settings()}</BulkPrint>
    {:else}
      <Preview {design} nr={first || 1} {render} />
      <div class="field">
        <label for="copies">{per > 1 ? app.t("Aantal keer twee labels", "Pairs of labels") : app.t("Aantal", "Copies")}</label>
        <div class="count">
          <button class="btn" aria-label={app.t("Minder", "Fewer")} disabled={busy || copies <= 1} onclick={() => copies--}>−</button>
          <input id="copies" type="number" inputmode="numeric" min="1" max="200" bind:value={copies} disabled={busy} />
          <button class="btn" aria-label={app.t("Meer", "More")} disabled={busy || copies >= 200} onclick={() => copies++}>+</button>
        </div>
      </div>
      {#if counter}<label>{app.t("Eerste nummer", "First number")}<input type="number" inputmode="numeric" min="0" bind:value={first} disabled={busy} /></label>{/if}
      {@render settings()}
      {#if error}<p class="warn" role="alert">{error}</p>{/if}
      {#if busy}
        <progress max="100" value={percent} aria-label={app.t("Voortgang", "Progress")}></progress>
        <button class="btn" onclick={() => abort?.abort()}>{app.t("Stop", "Stop")}</button>
      {:else if app.status === "on"}
        <button class="btn primary big" disabled={!validCopies || (counter && !Number.isInteger(first))} onclick={start}><Ico name="printer" />{app.t("Druk af", "Print")}</button>
      {:else}
        <button class="btn primary big" onclick={onprinter}><Ico name="printer" />{app.t("Verbind printer", "Connect printer")}</button>
      {/if}
    {/if}
  </div>
</Sheet>

<style>
  .count { display: grid; grid-template-columns: 56px 1fr 56px; gap: 8px; }
  .count input { text-align: center; }
  .big { min-height: 54px; }
  progress { width: 100%; height: 12px; accent-color: var(--accent); }
</style>
