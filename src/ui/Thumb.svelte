<script lang="ts">
  import { designSize, type Design } from "../lib/model";
  import { renderDesign } from "../lib/render";

  let { design, dpmm = 8, maxHeight = 110 }: { design: Design; dpmm?: number; maxHeight?: number } = $props();
  let host: HTMLDivElement;
  const size = $derived(designSize(design));

  $effect(() => {
    const d = $state.snapshot(design) as Design;
    let stale = false;
    void renderDesign(d, dpmm).then(({ canvas }) => {
      if (!stale) host.replaceChildren(canvas);
    });
    return () => (stale = true);
  });
</script>

<div
  class="thumb"
  bind:this={host}
  style:background={design.format.color}
  style:aspect-ratio="{size.w} / {size.h}"
  style:width="min(100%, {(maxHeight * size.w) / size.h}px)">
</div>

<style>
  .thumb { border-radius: 5px; overflow: hidden; box-shadow: 0 1px 2px rgb(0 0 0 / 0.25); }
  .thumb :global(canvas) { width: 100%; height: 100%; display: block; mix-blend-mode: multiply; }
</style>
