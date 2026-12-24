<script lang="ts">
  import type { Design } from "../lib/model";
  import { app } from "./state.svelte";

  let { design, nr, render }: { design: Design; nr: number; render: (d: Design, nr: number) => Promise<HTMLCanvasElement> } = $props();

  let host = $state<HTMLDivElement>();

  $effect(() => {
    // Een andere printer kan een andere resolutie hebben.
    void app.status;
    const target = host;
    let stale = false;
    void render(design, nr).then((c) => !stale && target?.replaceChildren(c));
    return () => (stale = true);
  });
</script>

<div class="stage"><div class="paper" bind:this={host} style:background={design.format.color} style:aspect-ratio="{design.format.w} / {design.format.h}" style:height="min(230px, {(260 * design.format.h) / design.format.w}px)"></div></div>
<p class="muted center">{design.format.w} × {design.format.h} mm, {app.t("zoals het uit de printer komt", "as it leaves the printer")}</p>

<style>
  .stage { display: grid; place-items: center; background: var(--soft); border-radius: 12px; padding: 16px; }
  .paper { border-radius: 4px; overflow: hidden; box-shadow: 0 1px 3px rgb(0 0 0 / 0.3); display: grid; justify-content: center; }
  .paper :global(canvas) { height: 100%; min-height: 0; mix-blend-mode: multiply; display: block; }
  .center { text-align: center; margin: -6px 0 0; font-size: 0.88rem; }
</style>
