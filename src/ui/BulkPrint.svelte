<script module lang="ts">
  import type { Mapping, Position, Separator } from "../lib/bulk";

  interface Draft {
    text: string;
    separator: Separator | "auto";
    header: boolean;
    mapping: Mapping;
    copies: number;
    first: number;
    /** Vanaf waar er nog af te drukken is. */
    from: Position;
  }
  /** De lijst blijft staan als je het venster sluit, bijvoorbeeld om in het ontwerp iets recht te zetten. */
  const drafts = new Map<string, Draft>();
  export const unfinished = (id: string): boolean => {
    const from = drafts.get(id)?.from;
    return !!from && from.row + from.copies > 0;
  };
</script>

<script lang="ts">
  import { onDestroy, type Snippet } from "svelte";
  import type { LabelType } from "@mmote/niimbluelib";
  import {
    advance, defaultMapping, detectSeparator, fieldsOf, fillDesign, findProblem, labelsLeft, lazyPages, MAX_LABELS, needsCounter, readList, type Field, type Problem,
  } from "../lib/bulk";
  import { perSheet, type Design } from "../lib/model";
  import type { Numbered } from "../lib/render";
  import { print } from "../lib/printer";
  import Ico from "./Ico.svelte";
  import Preview from "./Preview.svelte";
  import { app } from "./state.svelte";

  interface Props {
    design: Design;
    render: (d: Design, nr: number, second?: Numbered) => Promise<HTMLCanvasElement>;
    labelType: LabelType;
    explain: (e: unknown) => string;
    onprinter: () => void;
    busy: boolean;
    children: Snippet;
  }
  let { design, render, labelType, explain, onprinter, busy = $bindable(), children }: Props = $props();

  // svelte-ignore state_referenced_locally
  const id = design.id;
  let s = $state<Draft>(
    drafts.get(id) ?? { text: "", separator: "auto", header: false, mapping: {}, copies: 1, first: 1, from: { row: 0, copies: 0 } },
  );
  onDestroy(() => drafts.set(id, $state.snapshot(s) as Draft));

  // ---- Lijst ----
  const plain = $derived($state.snapshot(design) as Design);
  const fields = $derived(fieldsOf(plain));
  const separator = $derived(s.separator === "auto" ? detectSeparator(s.text, plain) : s.separator);
  const list = $derived(readList(s.text, separator, false));
  const useHeader = $derived(s.header && list.columns > 1);
  const rows = $derived(useHeader ? list.rows.slice(1) : list.rows);
  const mapping = $derived.by(() => {
    const auto = defaultMapping(plain, list.columns);
    for (const f of fields) if ((s.mapping[f.id] ?? list.columns) < list.columns) auto[f.id] = s.mapping[f.id];
    return auto;
  });
  const used = $derived(fields.some((f) => mapping[f.id] >= 0));
  const designs = $derived(rows.map((r) => fillDesign(plain, mapping, r)));
  const counter = $derived(needsCounter(designs));
  const nrOf = (row: number) => (counter ? s.first || 0 : 1) + row;

  /** Wijzigt de lijst iets aan rijen die al gedrukt zijn, dan is het een andere lijst en beginnen we opnieuw. */
  const change = (edit: () => void) => {
    const printed = () => JSON.stringify(rows.slice(0, s.from.row + (s.from.copies ? 1 : 0)));
    const before = printed();
    edit();
    if (printed() !== before) s.from = { row: 0, copies: 0 };
    error = stopped = "";
  };

  const short = (text: string, max = 24): string => {
    const line = text.replace(/\s+/g, " ").trim();
    return line.length > max ? `${line.slice(0, max - 1)}…` : line;
  };
  const titleOf = (row: number): string => short(rows[row]?.find((c) => c) ?? "");
  const fieldName = (f: Field): string =>
    `${{ text: app.t("Tekst", "Text"), qr: "QR", barcode: app.t("Streepjescode", "Barcode") }[f.type]} “${short(f.text, 18)}”`;
  const columnName = (c: number): string => `${app.t("Kolom", "Column")} ${c + 1}: ${short(list.rows[0]?.[c] ?? "", 18)}`;

  // ---- Voorbeeld en controle ----
  // svelte-ignore state_referenced_locally
  let shown = $state(s.from.row);
  const page = $derived(Math.min(shown, rows.length - 1));
  /** Hoeveel labels er samen uit de printer komen. */
  const per = $derived(perSheet(design.format));
  /** Het label dat op hetzelfde stuk komt als het getoonde. */
  const partner = $derived(per > 1 && s.copies === 1 ? Math.min(page + 1, rows.length - 1) : page);

  let problems = $state.raw<{ row: number; problem: Problem }[]>([]);
  $effect(() => {
    const [todo, map, dpmm, first] = [designs, mapping, app.dpmm(), nrOf(0)];
    if (busy) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const found: typeof problems = [];
      for (const [row, d] of todo.slice(0, MAX_LABELS).entries()) {
        // Tussendoor ruimte geven, zodat typen en bladeren vlot blijft.
        if (row % 10 === 9) await new Promise((r) => setTimeout(r));
        if (stale) return;
        const problem = await findProblem(d, map, first + row, dpmm);
        if (problem) found.push({ row, problem });
      }
      if (!stale) problems = found;
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  });
  const problemText = (p: Problem): string =>
    ({
      empty: app.t("Leeg veld", "Empty field"),
      small: app.t("Tekst past niet of wordt erg klein", "Text does not fit or gets very small"),
      code: app.t("Code past niet of heeft ongeldige tekens, en wordt niet gedrukt", "Code does not fit or has invalid characters, and will not print"),
    })[p];
  const groups = $derived(
    (["empty", "small", "code"] as const)
      .map((problem) => ({ problem, rows: problems.filter((p) => p.problem === problem && p.row < rows.length).map((p) => p.row) }))
      .filter((g) => g.rows.length),
  );

  // ---- Afdrukken ----
  const validCopies = $derived(Number.isInteger(s.copies) && s.copies >= 1 && s.copies <= 200);
  const left = $derived(validCopies ? labelsLeft(rows.length, s.copies, s.from) : 0);
  const tooMany = $derived(left > MAX_LABELS);
  const validStart = $derived(Number.isInteger(s.from.row) && s.from.row >= 0 && s.from.row < rows.length);
  const ready = $derived(used && left > 0 && !tooMany && validStart && (!counter || Number.isInteger(s.first)));
  const resuming = $derived(s.from.row + s.from.copies > 0);

  let percent = $state(0);
  let error = $state("");
  let stopped = $state("");
  let stopping = $state(false);
  let finish: AbortController | undefined;

  const setCopies = (n: number) => {
    s.copies = n;
    // Met minder exemplaren kan de rij waar we gebleven waren al klaar zijn.
    if (s.from.copies && s.from.copies >= n) s.from = { row: s.from.row + 1, copies: 0 };
  };

  /** Dezelfde telling als het voorbeeld, ook als we halverwege de lijst verdergaan. */
  const whereAt = (): string => {
    const copy = s.copies > 1 ? app.t(`, exemplaar ${s.from.copies + 1} van ${s.copies}`, `, copy ${s.from.copies + 1} of ${s.copies}`) : "";
    return `label ${s.from.row + 1} ${app.t("van", "of")} ${rows.length}${copy}`;
  };

  const start = async () => {
    if (!app.client || busy || !ready) return;
    busy = true;
    stopping = false;
    error = stopped = "";
    percent = 0;
    const total = left;
    let printed = 0;
    finish = new AbortController();
    const [todo, copies, begin] = [designs, s.copies, { ...s.from }];
    const all = todo.length;
    // Valt het scherm in slaap, dan breekt een telefoon de verbinding met de printer af.
    const awake = await navigator.wakeLock?.request("screen").catch(() => undefined);
    try {
      await print(app.client, {
        pages: lazyPages(
          all,
          copies,
          begin,
          (row, second) => {
            shown = row;
            return render(todo[row], nrOf(row), { design: todo[second], nr: nrOf(second) });
          },
          per,
        ),
        copies: 1,
        density: app.settings.density,
        labelType,
        profile: app.profile(),
        onProgress: (p) => (percent = p),
        signal: new AbortController().signal,
        finishAfter: finish.signal,
        onPrinted: (n) => {
          printed = Math.min(n * per, total);
          s.from = advance(begin, printed, copies);
        },
      });
    } catch (e) {
      error = explain(e);
    } finally {
      busy = false;
      void awake?.release().catch(() => {});
    }
    if (printed === total) {
      // Een fout na het laatste label verandert niets meer: alles is gedrukt.
      error = "";
      s.from = { row: 0, copies: 0 };
      app.say(total === 1 ? app.t("Afgedrukt", "Printed") : app.t(`${total} labels afgedrukt`, `${total} labels printed`));
      return;
    }
    shown = s.from.row;
    const title = titleOf(s.from.row);
    const next = `${whereAt()}${title ? ` (${title})` : ""}`;
    stopped = app.t(`Het volgende is ${next}, nog ${left} te gaan.`, `Next is ${next}, ${left} to go.`);
    if (!error) stopped = `${app.t("Gestopt.", "Stopped.")} ${stopped}`;
    if (error) stopped += ` ${app.t("Kijk na of dat er al half of helemaal uit kwam.", "Check whether it already came out, partly or fully.")}`;
  };
</script>

{#if !fields.length}
  <p class="warn">{app.t("Zet eerst een tekst, QR-code of streepjescode op het label. De lijst vult die in.", "First put a text, QR code or barcode on the label. The list fills it in.")}</p>
{:else}
  <label>{app.t("Plak je lijst, één label per regel", "Paste your list, one label per line")}
    <textarea rows="5" spellcheck="false" disabled={busy} placeholder={app.t("Zout\nPeper\nSuiker", "Salt\nPepper\nSugar")} bind:value={() => s.text, (v) => change(() => (s.text = v))}></textarea>
  </label>
  <p class="muted hint" role="status">
    {#if rows.length}
      {rows.length === 1 ? app.t("1 label", "1 label") : app.t(`${rows.length} labels`, `${rows.length} labels`)}{#if list.skipped}, {list.skipped === 1 ? app.t("1 lege regel overgeslagen", "1 empty line skipped") : app.t(`${list.skipped} lege regels overgeslagen`, `${list.skipped} empty lines skipped`)}{/if}
    {:else}
      {app.t("Kolommen uit een rekenblad of CSV mogen ook.", "Columns from a spreadsheet or CSV work too.")}
    {/if}
  </p>

  {#if list.rows.length}
    {#if /[\t;,]/.test(s.text)}
      <label>{app.t("Kolommen gescheiden door", "Columns separated by")}
        <select disabled={busy} bind:value={() => separator, (v) => change(() => (s.separator = v))}>
          <option value="">{app.t("Niets, elke regel is één tekst", "Nothing, each line is one text")}</option>
          <option value={"\t"}>{app.t("Tab (rekenblad)", "Tab (spreadsheet)")}</option>
          <option value=";">{app.t("Puntkomma", "Semicolon")}</option>
          <option value=",">{app.t("Komma", "Comma")}</option>
        </select>
      </label>
    {/if}
    {#if list.columns > 1}
      <label class="check"><input type="checkbox" disabled={busy} bind:checked={() => s.header, (v) => change(() => (s.header = v))} />{app.t("De eerste regel bevat titels", "The first line holds headings")}</label>
    {/if}
    {#if fields.length > 1 || list.columns > 1}
      <div class="field">
        <span>{app.t("Wat komt waar", "What goes where")}</span>
        {#each fields as f (f.id)}
          <label class="map"><span>{fieldName(f)}</span>
            <select disabled={busy} bind:value={() => mapping[f.id], (v) => (s.mapping = { ...mapping, [f.id]: v })}>
              <option value={-1}>{app.t("Blijft zoals het is", "Stays as it is")}</option>
              {#each { length: list.columns }, c (c)}<option value={c}>{columnName(c)}</option>{/each}
            </select>
          </label>
        {/each}
      </div>
      {#if !used}<p class="warn">{app.t("Kies minstens één kolom, anders zijn alle labels gelijk.", "Pick at least one column, or all labels are the same.")}</p>{/if}
    {/if}
  {/if}

  {#if rows.length}
    <Preview design={designs[page]} nr={nrOf(page)} render={(d, nr) => render(d, nr, { design: designs[partner], nr: nrOf(partner) })} />
    <div class="pager">
      <button class="icon-btn" aria-label={app.t("Vorig label", "Previous label")} disabled={busy || page <= 0} onclick={() => (shown = page - 1)}><Ico name="chevron-left" /></button>
      <span>{app.t("Label", "Label")} {page + 1}{partner > page ? ` + ${partner + 1}` : ""} {app.t("van", "of")} {rows.length}</span>
      <button class="icon-btn" aria-label={app.t("Volgend label", "Next label")} disabled={busy || page >= rows.length - 1} onclick={() => (shown = page + 1)}><Ico name="chevron-right" /></button>
    </div>
    {#each groups as g (g.problem)}
      <div class="warn">{problemText(g.problem)}:
        <span class="jumps">
          {#each g.rows.slice(0, 8) as row (row)}<button disabled={busy} onclick={() => (shown = row)}>{row + 1}{titleOf(row) ? ` ${titleOf(row)}` : ""}</button>{/each}
          {#if g.rows.length > 8}<span>{app.t(`en nog ${g.rows.length - 8}`, `and ${g.rows.length - 8} more`)}</span>{/if}
        </span>
      </div>
    {/each}

    <div class="two">
      <label>{app.t("Aantal per label", "Copies per label")}<input type="number" inputmode="numeric" min="1" max="200" disabled={busy} bind:value={() => s.copies, setCopies} /></label>
      <label>{app.t("Begin bij label", "Start at label")}<input type="number" inputmode="numeric" min="1" max={rows.length} disabled={busy} bind:value={() => s.from.row + 1, (v) => (s.from = { row: (v ?? 0) - 1, copies: 0 })} /></label>
      {#if counter}<label>{app.t("Eerste nummer", "First number")}<input type="number" inputmode="numeric" min="0" bind:value={s.first} disabled={busy} /></label>{/if}
    </div>
    {@render children()}
    {#if design.second}<p class="muted">{app.t("De lijst gebruikt het ontwerp van label 1.", "The list uses the design of label 1.")}</p>{/if}
    {#if per > 1 && left % per}<p class="muted">{app.t("Er komen altijd twee labels tegelijk uit de printer. Het laatste label wordt daarom twee keer gedrukt.", "Labels always leave the printer two at a time, so the last one is printed twice.")}</p>{/if}
    {#if tooMany}<p class="warn">{app.t(`Dit zijn ${left} labels. Druk er hoogstens ${MAX_LABELS} tegelijk af.`, `That is ${left} labels. Print at most ${MAX_LABELS} at a time.`)}</p>{/if}
  {/if}
  {#if error || stopped}<p class="warn" role="alert">{error} {stopped}</p>{/if}

  {#if busy}
    <div class="field">
      <span role="status">{stopping ? app.t("Stopt na dit label…", "Stopping after this label…") : app.t(`Bezig met ${whereAt()}`, `Printing ${whereAt()}`)}</span>
      <progress max="100" value={percent} aria-label={app.t("Voortgang", "Progress")}></progress>
    </div>
    <button class="btn" disabled={stopping} onclick={() => { stopping = true; finish?.abort(); }}>{app.t("Stop na dit label", "Stop after this label")}</button>
  {:else if app.status !== "on"}
    <button class="btn primary big" onclick={onprinter}><Ico name="printer" />{app.t("Verbind printer", "Connect printer")}</button>
  {:else if rows.length}
    <button class="btn primary big" disabled={!ready} onclick={start}><Ico name="printer" />
      {#if resuming && ready}{app.t(`Ga verder vanaf ${s.from.row + 1} (nog ${left})`, `Continue from ${s.from.row + 1} (${left} left)`)}
      {:else if left === 1}{app.t("Druk 1 label af", "Print 1 label")}
      {:else}{app.t(`Druk ${left} labels af`, `Print ${left} labels`)}{/if}
    </button>
  {/if}
{/if}

<style>
  textarea { resize: vertical; }
  .hint { margin: -8px 0 0; font-size: 0.88rem; }
  .map { grid-template-columns: 2fr 3fr; align-items: center; font-weight: 500; }
  .map span { overflow-wrap: anywhere; }
  .pager { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: -8px; font-variant-numeric: tabular-nums; }
  .jumps { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
  .jumps button { min-height: 36px; padding: 0 10px; border: 1px solid currentColor; border-radius: 18px; background: none; font-size: 0.87rem; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: end; }
  .big { min-height: 54px; }
  progress { width: 100%; height: 12px; accent-color: var(--accent); }
</style>
