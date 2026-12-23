<script lang="ts">
  import { iconSvg, loadIcons, searchIcons, type Icon } from "../lib/icons";
  import { uid } from "../lib/model";
  import Ico from "./Ico.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "./state.svelte";

  let { onclose, onpick }: { onclose: () => void; onpick: (svg: string, name: string) => void } = $props();

  const PAGE = 120;
  const THEMES: [string, string, string][] = [
    ["Voeding", "Food", "eten"], ["Keuken", "Kitchen", "keuken"], ["Diepvries", "Freezer", "diepvries"], ["Kabels", "Cables", "kabel"],
    ["Netwerk", "Network", "netwerk"], ["Gereedschap", "Tools", "gereedschap"], ["Schroeven", "Screws", "schroeven"], ["Batterij", "Battery", "batterij"],
    ["Kinderen", "Kids", "kinderen"], ["Kleding", "Clothes", "kleding"], ["Planten", "Plants", "planten"], ["Medicijnen", "Medicine", "medicijnen"],
    ["Dieren", "Animals", "dieren"], ["Waarschuwing", "Warning", "waarschuwing"], ["Kerst", "Christmas", "kerst"], ["Pijlen", "Arrows", "pijlen"],
  ];

  let query = $state("");
  let shown = $state(PAGE);
  let icons = $state.raw<Icon[]>([]);
  let failed = $state(false);
  let file = $state<HTMLInputElement>()!;
  let fileError = $state("");

  const load = () => {
    failed = false;
    loadIcons().then((i) => (icons = i), () => (failed = true));
  };
  load();

  const byId = $derived(new Map(icons.map((i) => [i.id, i])));
  const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const results = $derived(searchIcons(icons, query));
  const favorites = $derived(pick(app.settings.favorites));
  const recents = $derived(pick(app.settings.recents));

  const choose = (icon: Icon) => {
    app.settings.recents = [icon.id, ...app.settings.recents.filter((x) => x !== icon.id)].slice(0, 24);
    app.save();
    onpick(iconSvg(icon), icon.name);
  };
  const toggle = (id: string) => {
    const f = app.settings.favorites;
    app.settings.favorites = f.includes(id) ? f.filter((x) => x !== id) : [id, ...f];
    app.save();
  };
  const setQuery = (q: string) => {
    query = q;
    shown = PAGE;
  };
  const addOwn = async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    const svg = await f.text();
    if (svg.length > 500_000 || new DOMParser().parseFromString(svg, "image/svg+xml").documentElement.nodeName !== "svg") {
      fileError = app.t("Dit is geen bruikbaar SVG-bestand (maximaal 500 kB).", "This is not a usable SVG file (500 kB max).");
      return;
    }
    const name = f.name.replace(/\.svg$/i, "").slice(0, 100);
    await app.addIcon({ id: uid(), name, svg });
    onpick(svg, name);
  };
</script>

{#snippet grid(list: Icon[])}
  <div class="grid">
    {#each list as i (i.id)}
      <div class="cell">
        <button class="pick" title={i.name} aria-label={i.name} onclick={() => choose(i)}>{@html iconSvg(i).replaceAll("#000", "currentColor")}</button>
        {#if query}
          <button class={["fav", { on: app.settings.favorites.includes(i.id) }]} aria-pressed={app.settings.favorites.includes(i.id)} aria-label={app.t(`Favoriet ${i.name}`, `Favourite ${i.name}`)} onclick={() => toggle(i.id)}><Ico name="star" size={14} /></button>
        {/if}
      </div>
    {/each}
  </div>
{/snippet}

<Sheet title={app.t("Kies een icoon", "Pick an icon")} {onclose} tall>
  <div class="search">
    <!-- svelte-ignore a11y_autofocus -->
    <input type="search" autofocus autocapitalize="off" autocomplete="off" value={query} oninput={(e) => setQuery(e.currentTarget.value)}
      placeholder={app.t("Zoek: kabel, diepvries, schroef…", "Search: cable, freezer, screw…")} aria-label={app.t("Zoek icoon", "Search icon")} />
  </div>
  {#if failed}
    <p class="warn">{app.t("De iconen konden niet geladen worden.", "Icons could not be loaded.")} <button class="btn" onclick={load}>{app.t("Opnieuw", "Retry")}</button></p>
  {:else if !icons.length}
    <p role="status">{app.t("Iconen laden…", "Loading icons…")}</p>
  {:else if query.trim()}
    {#if results.length}
      {@render grid(results.slice(0, shown))}
      {#if results.length > shown}<button class="btn more" onclick={() => (shown += PAGE)}>{app.t("Toon meer", "Show more")} ({results.length - shown})</button>{/if}
    {:else}
      <p>{app.t(`Niets gevonden voor "${query}". Probeer een algemener woord of het Engels, of voeg een eigen SVG toe.`, `Nothing found for "${query}". Try a broader word, or add your own SVG.`)}</p>
    {/if}
  {:else}
    {#if favorites.length}<h3>{app.t("Favorieten", "Favourites")}</h3>{@render grid(favorites)}{/if}
    {#if recents.length}<h3>{app.t("Laatst gebruikt", "Recently used")}</h3>{@render grid(recents)}{/if}
    <h3>{app.t("Thema's", "Themes")}</h3>
    <div class="row">{#each THEMES as [nl, en, q] (q)}<button class="btn theme" onclick={() => setQuery(q)}>{app.t(nl, en)}</button>{/each}</div>
    <h3>{app.t("Eigen iconen", "Your own icons")}</h3>
    <div class="grid">
      {#each app.icons as i (i.id)}
        <div class="cell"><button class="pick" title={i.name} aria-label={i.name} onclick={() => onpick(i.svg, i.name)}><img alt="" src="data:image/svg+xml;charset=utf-8,{encodeURIComponent(i.svg)}" /></button></div>
      {/each}
    </div>
    <button class="btn" style="margin-top:10px" onclick={() => file.click()}><Ico name="upload" size={18} />{app.t("Voeg SVG toe", "Add SVG")}</button>
    <input bind:this={file} type="file" accept=".svg,image/svg+xml" hidden onchange={addOwn} />
    {#if fileError}<p class="warn">{fileError}</p>{/if}
  {/if}
</Sheet>

<style>
  .search { position: sticky; top: -4px; background: var(--surface); padding: 4px 0 12px; z-index: 2; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(62px, 1fr)); gap: 8px; }
  .cell { position: relative; }
  .pick { width: 100%; aspect-ratio: 1; padding: 13px; border: 1px solid var(--line); border-radius: 12px; background: var(--bg); display: grid; place-items: center; }
  .pick :global(svg), .pick img { width: 100%; height: 100%; display: block; }
  .pick img { background: #fff; }
  .fav { position: absolute; top: 0; right: 0; width: 26px; height: 26px; border: 0; background: none; color: var(--muted); opacity: 0.55; display: grid; place-items: center; }
  .fav.on { color: var(--accent); opacity: 1; }
  .fav.on :global(svg) { fill: currentColor; }
  .more { width: 100%; margin-top: 14px; }
  .theme { min-height: 40px; padding: 0 12px; }
</style>
