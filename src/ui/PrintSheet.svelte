<script lang="ts">
  import { sameSize, usesCounter, type Design } from "../lib/model";
  import { print } from "../lib/printer";
  import { renderForPrint } from "../lib/render";
  import Ico from "./Ico.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "./state.svelte";

  let { design, onclose, onprinter }: { design: Design; onclose: () => void; onprinter: () => void } = $props();

  let copies = $state(1);
  let first = $state(1);
  let busy = $state(false);
  let percent = $state(0);
  let error = $state("");
  let abort: AbortController | undefined;
  let host = $state<HTMLDivElement>();

  const counter = $derived(usesCounter(design));
  const mismatch = $derived(app.status === "on" && app.roll?.format && !sameSize(app.roll.format, design.format));
  const validCopies = $derived(Number.isInteger(copies) && copies >= 1 && copies <= 200);

  const render = (nr: number) =>
    renderForPrint($state.snapshot(design) as Design, app.dpmm(), nr, {
      headPixels: app.client?.getPrinterInfo().printheadWidth,
      offsetX: app.settings.offsetX || 0,
      offsetY: app.settings.offsetY || 0,
    });

  $effect(() => {
    void app.status;
    const target = host;
    let stale = false;
    void render(first || 1).then((c) => !stale && target?.replaceChildren(c));
    return () => (stale = true);
  });

  const messages: Record<string, [string, string]> = {
    stalled: ["De printer reageert niet meer. Kijk of de klep dicht is en er nog labels zijn.", "The printer stopped responding. Check the lid and the labels."],
    disconnected: ["De verbinding met de printer viel weg.", "The printer disconnected."],
    cancelled: ["Afdrukken gestopt.", "Printing stopped."],
  };

  const start = async () => {
    if (!app.client || busy) return;
    busy = true;
    error = "";
    percent = 0;
    abort = new AbortController();
    try {
      const pages = counter ? await Promise.all(Array.from({ length: copies }, (_, i) => render(first + i))) : [await render(1)];
      await print(app.client, {
        pages,
        copies: counter ? 1 : copies,
        density: app.settings.density,
        // Zit dezelfde rol erin, dan telt het type dat de chip doorgaf.
        labelType: (app.roll?.format && !mismatch ? app.roll.format : design.format).type,
        profile: app.profile(),
        onProgress: (p) => (percent = p),
        signal: abort.signal,
      });
      percent = 100;
      app.say(app.t("Afgedrukt", "Printed"));
      if (counter) first += copies;
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      error = messages[m] ? app.t(...messages[m]) : `${app.t("Afdrukken lukte niet", "Printing failed")}: ${m}`;
    } finally {
      busy = false;
    }
  };
</script>

<Sheet title={app.t("Afdrukken", "Print")} onclose={() => (busy ? undefined : onclose())}>
  <div class="stack">
    <div class="stage"><div class="paper" bind:this={host} style:background={design.format.color} style:aspect-ratio="{design.format.w} / {design.format.h}" style:height="min(230px, {(260 * design.format.h) / design.format.w}px)"></div></div>
    <p class="muted center">{design.format.w} × {design.format.h} mm, {app.t("zoals het uit de printer komt", "as it leaves the printer")}</p>
    {#if mismatch && app.roll?.format}
      <p class="warn">{app.t(`In de printer zit een label van ${app.roll.format.w} × ${app.roll.format.h} mm. Dit ontwerp is voor ${design.format.w} × ${design.format.h} mm.`, `The printer holds a ${app.roll.format.w} × ${app.roll.format.h} mm label. This design is ${design.format.w} × ${design.format.h} mm.`)}</p>
    {/if}
    <div class="field">
      <label for="copies">{app.t("Aantal", "Copies")}</label>
      <div class="count">
        <button class="btn" aria-label={app.t("Minder", "Fewer")} disabled={busy || copies <= 1} onclick={() => copies--}>−</button>
        <input id="copies" type="number" inputmode="numeric" min="1" max="200" bind:value={copies} disabled={busy} />
        <button class="btn" aria-label={app.t("Meer", "More")} disabled={busy || copies >= 200} onclick={() => copies++}>+</button>
      </div>
    </div>
    {#if counter}<label>{app.t("Eerste nummer", "First number")}<input type="number" inputmode="numeric" min="0" bind:value={first} disabled={busy} /></label>{/if}
    <label>{app.t("Donkerheid", "Density")}: {app.settings.density}
      <input type="range" min={app.model()?.densityMin ?? 1} max={app.model()?.densityMax ?? 5} bind:value={app.settings.density} onchange={() => app.save()} disabled={busy} />
    </label>
    {#if error}<p class="warn" role="alert">{error}</p>{/if}
    {#if busy}
      <progress max="100" value={percent} aria-label={app.t("Voortgang", "Progress")}></progress>
      <button class="btn" onclick={() => abort?.abort()}>{app.t("Stop", "Stop")}</button>
    {:else if app.status === "on"}
      <button class="btn primary big" disabled={!validCopies || (counter && !Number.isInteger(first))} onclick={start}><Ico name="printer" />{app.t("Druk af", "Print")}</button>
    {:else}
      <button class="btn primary big" onclick={onprinter}><Ico name="printer" />{app.t("Verbind printer", "Connect printer")}</button>
    {/if}
  </div>
</Sheet>

<style>
  .stage { display: grid; place-items: center; background: var(--soft); border-radius: 12px; padding: 16px; }
  .paper { border-radius: 4px; overflow: hidden; box-shadow: 0 1px 3px rgb(0 0 0 / 0.3); display: grid; justify-content: center; }
  .paper :global(canvas) { height: 100%; min-height: 0; mix-blend-mode: multiply; display: block; }
  .center { text-align: center; margin: -6px 0 0; font-size: 0.88rem; }
  .count { display: grid; grid-template-columns: 56px 1fr 56px; gap: 8px; }
  .count input { text-align: center; }
  .big { min-height: 54px; }
  progress { width: 100%; height: 12px; accent-color: var(--accent); }
</style>
