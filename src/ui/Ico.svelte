<script module lang="ts">
  const files = import.meta.glob(
    "/node_modules/@tabler/icons/icons/outline/{x,plus,printer,trash,copy,settings,typography,icons,qrcode,barcode,photo,square,rotate-clockwise,arrow-back-up,arrow-forward-up,chevron-left,search,star,refresh,share,upload,download,bluetooth,usb,ruler-2,tag,dots,arrow-bar-up,player-play,clipboard-text,align-left,align-center,align-right,layout-align-top,layout-align-middle,layout-align-bottom,chevron-right}.svg",
    { query: "?raw", import: "default", eager: true },
  ) as Record<string, string>;
  const svgs = Object.fromEntries(Object.entries(files).map(([p, s]) => [p.split("/").pop()!.slice(0, -4), s]));
</script>

<script lang="ts">
  let { name, size = 22 }: { name: string; size?: number } = $props();
</script>

<span class="ico" style:width="{size}px" style:height="{size}px" aria-hidden="true">{@html svgs[name]}</span>

<style>
  .ico { display: inline-flex; flex: none; }
  .ico :global(svg) { width: 100%; height: 100%; }
</style>
