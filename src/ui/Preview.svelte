<script lang="ts">
  import { pairShapes, sizeText, type Design } from "../lib/model";
  import { app } from "./state.svelte";

  let { design, nr, render }: { design: Design; nr: number; render: (d: Design, nr: number) => Promise<HTMLCanvasElement> } = $props();

  let host = $state<HTMLDivElement>();

  $effect(() => {
    // Een andere printer kan een andere resolutie hebben.
    void app.status;
    void app.settings.mirrorPair;
    const target = host;
    let stale = false;
    void render(design, nr).then((c) => !stale && target?.replaceChildren(c));
    return () => (stale = true);
  });
</script>

<div class="stage"><div class={["paper", { liner: design.format.pair }]} style:background={design.format.pair ? "#f3f1ea" : design.format.color} style:aspect-ratio="{design.format.w} / {design.format.h}" style:height="min(230px, {(260 * design.format.h) / design.format.w}px)">
  {#if design.format.pair}
    {#each pairShapes(app.settings.mirrorPair) as s, i (i)}
      <i class="shape" style:background={design.format.color} style:left="{(s.x / design.format.w) * 100}%" style:top="{(s.y / design.format.h) * 100}%" style:width="{(s.w / design.format.w) * 100}%" style:height="{(s.h / design.format.h) * 100}%"></i>
    {/each}
  {/if}
  <div class="print" bind:this={host}></div>
</div></div>
<p class="muted center">{design.format.pair ? app.t("Twee labels tegelijk", "Two labels at once") : `${sizeText(design.format)} mm`}, {app.t("zoals het uit de printer komt", "as it leaves the printer")}</p>

<style>
  .stage { display: grid; place-items: center; background: var(--soft); border-radius: 12px; padding: 16px; }
  .paper { border-radius: 4px; position: relative; overflow: hidden; box-shadow: 0 1px 3px rgb(0 0 0 / 0.3); }
  .print { position: absolute; inset: 0; display: grid; justify-content: center; mix-blend-mode: multiply; }
  .print :global(canvas) { height: 100%; min-height: 0; display: block; }
  .liner { height: 300px !important; }
  .shape { position: absolute; border-radius: 3px; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35); }
  .center { text-align: center; margin: -6px 0 0; font-size: 0.88rem; }
</style>
