<script lang="ts">
  import { designSize, labelDesign, labelParts, pairView, refit, sizeText, uid, wifiText, type Design, type El, type LabelFormat, type Rotation } from "../lib/model";
  import { renderDesign } from "../lib/render";
  import { text } from "../lib/starters";
  import { readImage, shareDesigns } from "./files";
  import Ico from "./Ico.svelte";
  import IconPicker from "./IconPicker.svelte";
  import LabelPicker from "./LabelPicker.svelte";
  import PrintSheet from "./PrintSheet.svelte";
  import { app } from "./state.svelte";

  let { initial, onclose, onprinter }: { initial: Design; onclose: () => void; onprinter: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let d = $state<Design>(structuredClone($state.snapshot(initial) as Design));
  let selected = $state<string>();
  let sheet = $state<"" | "icons" | "labels" | "print">("");
  let replaceIcon = false;
  let past = $state.raw<string[]>([]);
  let future = $state.raw<string[]>([]);
  // svelte-ignore state_referenced_locally
  let saved = $state(JSON.stringify(d));
  // Per label: een gewoon label heeft er één, kabellabels zitten met twee op een stuk.
  let hosts = $state<HTMLDivElement[]>([]);
  let copyHosts = $state<HTMLDivElement[]>([]);
  let chosenLabel = $state<0 | 1>(0);
  let imageInput: HTMLInputElement;
  let bad = $state<string[][]>([[], []]);
  const failed = $derived(bad.flat());
  let guides = $state<{ x?: number; y?: number }>({});
  let wifi = $state({ open: false, ssid: "", password: "" });

  const size = $derived(designSize(d));
  const pair = $derived(!!d.format.pair);
  const parts = $derived(labelParts(d.format));
  const whole = $derived.by(() => {
    const { w, h } = d.format;
    return d.landscape ? { w: h, h: w } : { w, h };
  });
  const ratio = $derived(whole.w / whole.h);
  /** Plaatst een rechthoek in mm op het label. */
  const at = (x: number, y: number, w: number, h: number): string =>
    `left:${(x / whole.w) * 100}%;top:${(y / whole.h) * 100}%;width:${(w / whole.w) * 100}%;height:${(h / whole.h) * 100}%`;
  /** Plaatst een deel van het label in de lengterichting; liggend is dat van links naar rechts. */
  const place = (start: number, part: number): string =>
    d.landscape ? `left:${start * 100}%;width:${part * 100}%;top:0;height:100%` : `top:${start * 100}%;height:${part * 100}%;left:0;width:100%`;
  interface Face { label: 0 | 1; main: string; copy?: string; fold?: string; tail?: string; frame?: string }
  const faces = $derived.by((): Face[] => {
    if (!pair)
      return [{
        label: 0,
        main: place(0, parts.design),
        ...(parts.copy ? { fold: place(parts.design, 0), copy: place(parts.design, parts.copy) } : {}),
        ...(parts.tail ? { tail: place(1 - parts.tail, parts.tail) } : {}),
      }];
    const shapes = pairView(d.landscape);
    return ([0, 1] as const).map((label) => {
      const own = shapes.filter((s) => s.label === label);
      const [a, b] = own.filter((s) => s.kind === "panel");
      const tail = own.find((s) => s.kind === "tail")!;
      return {
        label,
        main: at(a.x, a.y, a.w, a.h),
        copy: at(b.x, b.y, b.w, b.h),
        fold: d.landscape ? at(b.x, b.y, b.w, 0) : at(b.x, b.y, 0, b.h),
        tail: at(tail.x, tail.y, tail.w, tail.h),
        frame: d.landscape ? at(a.x, a.y, a.w, a.h * 2) : at(a.x, a.y, a.w * 2, a.h),
      };
    });
  });
  /** Het label waaraan je werkt. */
  const active = $derived(d.second ? chosenLabel : 0);
  const list = $derived(active && d.second ? d.second : d.elements);
  const setList = (next: El[]) => {
    if (active && d.second) d.second = next;
    else d.elements = next;
  };
  const el = $derived(list.find((e) => e.id === selected));
  const dirty = $derived(JSON.stringify(d) !== saved);

  $effect(() => {
    const plain = $state.snapshot(d) as Design;
    let stale = false;
    const frame = requestAnimationFrame(() => {
      for (const label of pair ? ([0, 1] as const) : ([0] as const)) {
        void renderDesign(labelDesign(plain, label), app.dpmm(), label + 1).then((r) => {
          if (stale) return;
          hosts[label]?.replaceChildren(r.canvas);
          const copyHost = copyHosts[label];
          if (copyHost) {
            const copy = r.canvas.cloneNode() as HTMLCanvasElement;
            copy.getContext("2d")!.drawImage(r.canvas, 0, 0);
            copyHost.replaceChildren(copy);
          }
          bad[label] = r.failed;
        });
      }
    });
    return () => {
      stale = true;
      cancelAnimationFrame(frame);
    };
  });

  // ---- Geschiedenis ----
  let editing = "";
  /** Bewaart de toestand voor een wijziging. Met een sleutel telt doorlopend typen als één stap. */
  const mark = (key = "") => {
    if (key && key === editing) return;
    editing = key;
    past = [...past.slice(-49), JSON.stringify(d)];
    future = [];
  };
  const step = (from: string[], to: string[]): [string[], string[]] => {
    const state = from.at(-1)!;
    const next: [string[], string[]] = [from.slice(0, -1), [...to, JSON.stringify(d)]];
    d = JSON.parse(state);
    editing = "";
    return next;
  };
  const undo = () => past.length && ([past, future] = step(past, future));
  const redo = () => future.length && ([future, past] = step(future, past));

  // ---- Elementen ----
  const add = (e: El) => {
    mark();
    list.push(e);
    selected = e.id;
  };
  const centered = (w: number, h: number) => ({ id: uid(), x: (size.w - w) / 2, y: (size.h - h) / 2, w, h, rot: 0 as Rotation });
  const square = (part: number) => Math.min(size.w, size.h) * part;

  const pickIcon = (svg: string, name: string) => {
    sheet = "";
    if (replaceIcon && el?.type === "icon") {
      mark();
      Object.assign(el, { svg, name });
    } else add({ ...centered(square(0.6), square(0.6)), type: "icon", svg, name });
    replaceIcon = false;
  };
  const addImage = async () => {
    const file = imageInput.files?.[0];
    imageInput.value = "";
    if (!file) return;
    try {
      const { src, ratio } = await readImage(file);
      const w = Math.min(size.w * 0.8, size.h * 0.8 * ratio);
      add({ ...centered(w, w / ratio), type: "image", src });
    } catch {
      app.say(app.t("Deze afbeelding kon niet geopend worden.", "This image could not be opened."));
    }
  };
  const removeEl = () => {
    mark();
    setList(list.filter((e) => e.id !== selected));
    selected = undefined;
  };
  const duplicate = () => {
    if (!el) return;
    const copy = $state.snapshot(el) as El;
    add({ ...copy, id: uid(), x: copy.x + 2, y: copy.y + 2 });
  };
  const toFront = () => {
    if (!el) return;
    mark();
    const e = $state.snapshot(el) as El;
    setList([...list.filter((x) => x.id !== e.id), e]);
  };
  const turn = () => {
    if (!el) return;
    mark();
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    [el.w, el.h] = [el.h, el.w];
    el.x = cx - el.w / 2;
    el.y = cy - el.h / 2;
    el.rot = ((el.rot + 90) % 360) as Rotation;
  };
  /** Kiest label 1 of 2. Waren ze gelijk, dan krijgt het tweede eerst een eigen kopie. */
  const pick = (label: 0 | 1) => {
    if (label === active) return;
    selected = undefined;
    if (label && !d.second) {
      mark();
      d.second = ($state.snapshot(d.elements) as El[]).map((e) => ({ ...e, id: uid() }));
    }
    chosenLabel = label;
  };
  const same = () => {
    mark();
    selected = undefined;
    d.second = undefined;
  };
  const setLabel = (f: LabelFormat) => {
    mark();
    d = refit($state.snapshot(d) as Design, f);
    void app.chooseFormat(f);
    sheet = "";
  };
  const flip = () => {
    mark();
    d = refit($state.snapshot(d) as Design, $state.snapshot(d.format) as LabelFormat, !d.landscape);
  };

  // ---- Slepen ----
  const SNAP = 0.8;
  const drag = (event: PointerEvent, target: El, mode: "move" | "resize", label: 0 | 1) => {
    event.preventDefault();
    event.stopPropagation();
    chosenLabel = label;
    selected = target.id;
    const box = (event.currentTarget as HTMLElement).closest(".stage")!.getBoundingClientRect();
    const mm = size.w / box.width;
    const start = { px: event.clientX, py: event.clientY, x: target.x, y: target.y, w: target.w, h: target.h };
    const node = event.currentTarget as HTMLElement;
    node.setPointerCapture(event.pointerId);
    let moved = false;

    const snap = (pos: number, len: number, full: number): [number, number | undefined] => {
      for (const [at, line] of [[(full - len) / 2, full / 2], [0, 0], [full - len, full]]) {
        if (Math.abs(pos - at) < SNAP) return [at, line];
      }
      return [pos, undefined];
    };
    const onmove = (e: PointerEvent) => {
      const dx = (e.clientX - start.px) * mm;
      const dy = (e.clientY - start.py) * mm;
      if (!moved) {
        if (Math.hypot(e.clientX - start.px, e.clientY - start.py) < 4) return;
        moved = true;
        mark();
      }
      const item = list.find((x) => x.id === target.id);
      if (!item) return;
      if (mode === "move") {
        const [x, gx] = snap(start.x + dx, item.w, size.w);
        const [y, gy] = snap(start.y + dy, item.h, size.h);
        // Een stukje blijft altijd op het label, anders is het niet meer vast te pakken.
        item.x = Math.min(size.w - 2, Math.max(2 - item.w, x));
        item.y = Math.min(size.h - 2, Math.max(2 - item.h, y));
        guides = { x: gx, y: gy };
      } else {
        const keep = item.type === "icon" || item.type === "image" || item.type === "qr";
        const w = Math.max(2, start.w + dx);
        const h = Math.max(item.type === "box" ? 0.25 : 2, start.h + dy);
        if (keep) {
          const s = Math.max(w / start.w, h / start.h, 2 / Math.min(start.w, start.h));
          item.w = start.w * s;
          item.h = start.h * s;
        } else {
          item.w = w;
          item.h = h;
        }
      }
    };
    const end = () => {
      guides = {};
      node.removeEventListener("pointermove", onmove);
      node.removeEventListener("pointerup", end);
      node.removeEventListener("pointercancel", end);
    };
    node.addEventListener("pointermove", onmove);
    node.addEventListener("pointerup", end);
    node.addEventListener("pointercancel", end);
  };

  const key = (e: KeyboardEvent) => {
    if (sheet || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (el && (e.key === "Delete" || e.key === "Backspace")) removeEl();
    else if (el && e.key.startsWith("Arrow")) {
      e.preventDefault();
      mark(`arrow-${el.id}`);
      const s = e.shiftKey ? 2 : 0.25;
      if (e.key === "ArrowLeft") el.x -= s;
      if (e.key === "ArrowRight") el.x += s;
      if (e.key === "ArrowUp") el.y -= s;
      if (e.key === "ArrowDown") el.y += s;
    }
  };

  // ---- Bewaren ----
  const save = async () => {
    if (!d.name.trim()) {
      const first = d.elements.find((e) => e.type === "text");
      d.name = (first?.type === "text" ? first.text.split("\n")[0].slice(0, 40) : "") || app.t("Label", "Label");
    }
    const state = JSON.stringify(d);
    try {
      await app.saveDesign(d);
      saved = state;
      app.say(app.t("Bewaard", "Saved"));
    } catch (e) {
      app.say(app.t("Bewaren lukte niet", "Could not save") + `: ${e instanceof Error ? e.message : e}`);
    }
  };
  const back = () => {
    if (!dirty || confirm(app.t("Je wijzigingen zijn niet bewaard. Toch sluiten?", "Your changes are not saved. Close anyway?"))) onclose();
  };
  const labelOf = (e: El): string =>
    ({ text: app.t("Tekst", "Text"), icon: app.t("Icoon", "Icon"), image: app.t("Foto", "Photo"), qr: "QR", barcode: app.t("Streepjescode", "Barcode"), box: app.t("Kader", "Box") })[e.type];
</script>

<svelte:window onkeydown={key} onbeforeunload={(e) => dirty && e.preventDefault()} />

<div class="editor">
  <header>
    <button class="icon-btn" onclick={back} aria-label={app.t("Terug", "Back")}><Ico name="chevron-left" /></button>
    <input class="title" bind:value={d.name} maxlength="80" placeholder={app.t("Naam van het label", "Label name")} aria-label={app.t("Naam van het label", "Label name")} />
    <button class="icon-btn" disabled={!past.length} onclick={undo} aria-label={app.t("Ongedaan maken", "Undo")}><Ico name="arrow-back-up" /></button>
    <button class="icon-btn" disabled={!future.length} onclick={redo} aria-label={app.t("Opnieuw", "Redo")}><Ico name="arrow-forward-up" /></button>
  </header>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <section class="canvas" onpointerdown={() => (selected = undefined)}>
    <div class={["label", pair ? "pair" : d.landscape ? "across" : "down", { long: !d.landscape && (pair || parts.design < 1) }]} style:aspect-ratio={ratio} style:--ratio={ratio} style:--color={d.format.color}>
      <!-- De lijnen en de staart zijn enkel hulp op het scherm; de afdruk kent ze niet. -->
      {#each faces as face (face.label)}
        <div class={["stage", { linked: face.label === 1 && !d.second, on: face.label === active }]} style={face.main} onpointerdown={() => pick(face.label)}>
          <div class="render" bind:this={hosts[face.label]}></div>
          {#if face.label === active}
            {#if guides.x !== undefined}<i class="gx" style:left="{(guides.x / size.w) * 100}%"></i>{/if}
            {#if guides.y !== undefined}<i class="gy" style:top="{(guides.y / size.h) * 100}%"></i>{/if}
          {/if}
          {#if face.label === 0 || d.second}
            {#each labelDesign(d, face.label).elements as e (e.id)}
              <div
                class={["el", { sel: e.id === selected, bad: failed.includes(e.id) }]}
                role="button" tabindex="0" aria-label={labelOf(e)}
                style:left="{(e.x / size.w) * 100}%" style:top="{(e.y / size.h) * 100}%"
                style:width="{(e.w / size.w) * 100}%" style:height="{(e.h / size.h) * 100}%"
                onfocus={() => { chosenLabel = face.label; selected = e.id; }}
                onpointerdown={(ev) => drag(ev, e, "move", face.label)}>
              </div>
            {/each}
          {/if}
          {#if el && face.label === active}
            <div class="handle" role="presentation" style:left="{((el.x + el.w) / size.w) * 100}%" style:top="{((el.y + el.h) / size.h) * 100}%" onpointerdown={(ev) => drag(ev, el, "resize", face.label)}></div>
          {/if}
        </div>
        {#if face.fold}<i class={["fold", { flat: pair && d.landscape }]} style={face.fold}></i>{/if}
        {#if face.copy}<div class="copy" aria-hidden="true" bind:this={copyHosts[face.label]} style={face.copy} onpointerdown={() => pick(face.label)}></div>{/if}
        {#if face.frame}<i class={["frame", { on: face.label === active }]} style={face.frame}></i>{/if}
        {#if face.tail}<div class="tail" aria-hidden="true" style={face.tail}></div>{/if}
      {/each}
    </div>
    {#if pair}
      <div class="under row" role="presentation" onpointerdown={(e) => e.stopPropagation()}>
        <div class="seg labels" role="group" aria-label={app.t("Welk label", "Which label")}>
          <button aria-pressed={active === 0} onclick={() => pick(0)}>Label 1</button>
          <button aria-pressed={active === 1} onclick={() => pick(1)}>Label 2</button>
        </div>
        {#if d.second}<button class="chipbtn" onclick={same}>{app.t("Label 2 gelijk aan 1", "Make 2 same as 1")}</button>{/if}
      </div>
    {/if}
    <div class="under row">
      <button class="chipbtn" onpointerdown={(e) => e.stopPropagation()} onclick={() => (sheet = "labels")}>{sizeText(d.format)} mm, {app.formatName(d.format)}</button>
      <button class="chipbtn" onpointerdown={(e) => e.stopPropagation()} onclick={flip}><Ico name="rotate-clockwise" size={16} />{d.landscape ? app.t("Liggend", "Landscape") : app.t("Staand", "Portrait")}</button>
    </div>
    {#if pair}<p class="muted note">{d.second ? app.t("Elk label heeft een eigen inhoud, op beide vlakken.", "Each label has its own content, on both panels.") : app.t("Beide labels zijn gelijk. Tik op label 2 om het een andere tekst te geven.", "Both labels are the same. Tap label 2 to give it different text.")}</p>{/if}
    {#if d.format.fold}<p class="muted note">{app.t("De andere helft krijgt dezelfde inhoud, rechtop na het vouwen. De stippellijn wordt niet afgedrukt.", "The other half gets the same content, upright once folded. The dashed line is not printed.")}</p>{/if}
    {#if parts.tail}<p class="muted note">{app.t("Het gearceerde stuk blijft onbedrukt.", "The hatched part stays unprinted.")}</p>{/if}
  </section>

  <section class="props">
    {#if el}
      <div class="row tools">
        <strong>{labelOf(el)}</strong>
        <button class="icon-btn" onclick={turn} aria-label={app.t("Draai", "Rotate")}><Ico name="rotate-clockwise" /></button>
        <button class="icon-btn" onclick={duplicate} aria-label={app.t("Dupliceer", "Duplicate")}><Ico name="copy" /></button>
        <button class="icon-btn" onclick={toFront} aria-label={app.t("Naar voren", "Bring to front")}><Ico name="arrow-bar-up" /></button>
        <button class="icon-btn" onclick={removeEl} aria-label={app.t("Verwijder", "Delete")}><Ico name="trash" /></button>
      </div>
      {#if failed.includes(el.id)}
        <p class="warn">{el.type === "qr" || el.type === "barcode" ? app.t("Te klein of te veel tekst: maak het groter of de inhoud korter.", "Too small or too much text: enlarge it or shorten the content.") : app.t("Dit onderdeel kan niet getekend worden.", "This item cannot be drawn.")}</p>
      {/if}
      <div class="stack">
        {#if el.type === "text"}
          <label>{app.t("Tekst", "Text")}<textarea rows="2" bind:value={el.text} onbeforeinput={() => mark(`text-${el.id}`)}></textarea></label>
          <div class="row">
            <button class="chipbtn" onclick={() => { mark(); el.text += "{datum}"; }}>+ {app.t("Datum", "Date")}</button>
            <button class="chipbtn" onclick={() => { mark(); el.text += "{datum+90}"; }}>+ {app.t("Datum over 90 dagen", "Date in 90 days")}</button>
            <button class="chipbtn" onclick={() => { mark(); el.text += "{nr:3}"; }}>+ {app.t("Nummer", "Number")}</button>
          </div>
          <div class="two">
            <label>{app.t("Lettertype", "Font")}
              <select bind:value={() => el.font, (v) => { mark(); el.font = v; }}><option value="inter">Inter</option><option value="condensed">{app.t("Smal", "Condensed")}</option><option value="hand">{app.t("Handschrift", "Handwriting")}</option></select>
            </label>
            <div class="field"><span>{app.t("Uitlijning", "Alignment")}</span>
              <div class="aligns">
                <div class="seg" role="group" aria-label={app.t("Horizontale uitlijning", "Horizontal alignment")}>
                  {#each [["left", app.t("Links", "Left")], ["center", app.t("Midden", "Centre")], ["right", app.t("Rechts", "Right")]] as const as [v, name] (v)}
                    <button aria-label={name} title={name} aria-pressed={el.align === v} onclick={() => { mark(); el.align = v; }}><Ico name="align-{v}" /></button>
                  {/each}
                </div>
                <div class="seg" role="group" aria-label={app.t("Verticale uitlijning", "Vertical alignment")}>
                  {#each [["top", app.t("Boven", "Top")], ["middle", app.t("Midden", "Middle")], ["bottom", app.t("Onder", "Bottom")]] as const as [v, name] (v)}
                    <button aria-label={name} title={name} aria-pressed={(el.valign ?? "middle") === v} onclick={() => { mark(); el.valign = v; }}><Ico name="layout-align-{v}" /></button>
                  {/each}
                </div>
              </div>
            </div>
          </div>
          <label class="check"><input type="checkbox" bind:checked={() => el.bold, (v) => { mark(); el.bold = v; }} />{app.t("Vet", "Bold")}</label>
          <label class="check"><input type="checkbox" checked={el.size === null} onchange={(e) => { mark(); el.size = e.currentTarget.checked ? null : 5; }} />{app.t("Vul het kader automatisch", "Fill the box automatically")}</label>
          {#if el.size !== null}
            <label>{app.t("Lettergrootte", "Font size")}: {el.size} mm<input type="range" min="1.5" max="30" step="0.5" bind:value={() => el.size, (v) => { mark(`size-${el.id}`); el.size = v; }} /></label>
          {/if}
        {:else if el.type === "icon"}
          <button class="btn" onclick={() => { replaceIcon = true; sheet = "icons"; }}><Ico name="icons" />{app.t("Kies ander icoon", "Pick another icon")}</button>
        {:else if el.type === "qr"}
          <label>{app.t("Tekst of webadres", "Text or web address")}<textarea rows="2" bind:value={el.text} onbeforeinput={() => mark(`text-${el.id}`)}></textarea></label>
          {#if wifi.open}
            <label>{app.t("Naam van het wifi-netwerk", "Wi-Fi network name")}<input bind:value={wifi.ssid} autocapitalize="off" /></label>
            <label>{app.t("Wifi-wachtwoord (staat leesbaar in de QR-code)", "Wi-Fi password (readable from the QR code)")}<input bind:value={wifi.password} autocapitalize="off" autocomplete="off" /></label>
            <button class="btn" disabled={!wifi.ssid} onclick={() => { mark(); el.text = wifiText(wifi.ssid, wifi.password); wifi = { open: false, ssid: "", password: "" }; }}>{app.t("Maak wifi-code", "Create Wi-Fi code")}</button>
          {:else}
            <button class="chipbtn" onclick={() => (wifi.open = true)}>{app.t("Maak een wifi-code", "Make a Wi-Fi code")}</button>
          {/if}
        {:else if el.type === "barcode"}
          <label>{app.t("Inhoud", "Content")}<input bind:value={el.text} onbeforeinput={() => mark(`text-${el.id}`)} autocapitalize="off" /></label>
          <label class="check"><input type="checkbox" bind:checked={() => el.showText, (v) => { mark(); el.showText = v; }} />{app.t("Toon de tekst eronder", "Show the text below")}</label>
        {:else if el.type === "box"}
          <label class="check"><input type="checkbox" bind:checked={() => el.fill, (v) => { mark(); el.fill = v; }} />{app.t("Vullen", "Fill")}</label>
          {#if !el.fill}<label>{app.t("Lijndikte", "Line width")}: {el.stroke} mm<input type="range" min="0.25" max="4" step="0.25" bind:value={() => el.stroke, (v) => { mark(`stroke-${el.id}`); el.stroke = v; }} /></label>{/if}
        {/if}
      </div>
    {:else}
      <div class="adds">
        <button onclick={() => add(text(size.w * 0.1, size.h * 0.3, size.w * 0.8, size.h * 0.4, app.t("Tekst", "Text")))}><Ico name="typography" />{app.t("Tekst", "Text")}</button>
        <button onclick={() => { replaceIcon = false; sheet = "icons"; }}><Ico name="icons" />{app.t("Icoon", "Icon")}</button>
        <button onclick={() => add({ ...centered(square(0.8), square(0.8)), type: "qr", text: "https://example.com" })}><Ico name="qrcode" />QR</button>
        <button onclick={() => add({ ...centered(size.w * 0.9, size.h * 0.4), type: "barcode", text: "12345", showText: true })}><Ico name="barcode" />{app.t("Streepjes", "Barcode")}</button>
        <button onclick={() => imageInput.click()}><Ico name="photo" />{app.t("Foto", "Photo")}</button>
        <button onclick={() => add({ ...centered(size.w * 0.9, size.h * 0.9), type: "box", stroke: 0.5, fill: false })}><Ico name="square" />{app.t("Kader", "Box")}</button>
      </div>
      <p class="muted">{app.t("Tik op een onderdeel van het label om het aan te passen.", "Tap an item on the label to edit it.")}</p>
    {/if}
    <input bind:this={imageInput} type="file" accept="image/*" hidden onchange={addImage} />
  </section>

  <footer>
    <button class="btn" onclick={save} disabled={!dirty && app.designs.some((x) => x.id === d.id)}>{app.t("Bewaar", "Save")}</button>
    <button class="icon-btn" onclick={() => shareDesigns([$state.snapshot(d) as Design], d.name)} aria-label={app.t("Deel sjabloon", "Share template")}><Ico name="share" /></button>
    <button class="btn primary" onclick={() => (sheet = "print")} disabled={!d.elements.length && !d.second?.length}><Ico name="printer" />{app.t("Afdrukken", "Print")}</button>
  </footer>
</div>

{#if sheet === "icons"}
  <IconPicker onclose={() => { sheet = ""; replaceIcon = false; }} onpick={pickIcon} />
{:else if sheet === "labels"}
  <LabelPicker onclose={() => (sheet = "")} onpick={setLabel} />
{:else if sheet === "print"}
  <PrintSheet design={d} onclose={() => (sheet = "")} {onprinter} />
{/if}

<style>
  .editor { height: 100dvh; display: grid; grid-template-rows: auto auto 1fr auto; max-width: 760px; margin: 0 auto; background: var(--surface); }
  header { display: flex; align-items: center; padding: calc(6px + env(safe-area-inset-top)) 6px 6px; }
  .title { flex: 1; min-width: 0; border-color: transparent; background: none; font-weight: 600; }
  .canvas { background: var(--soft); padding: 22px 26px 12px; display: grid; justify-items: center; gap: 12px; }
  .label { position: relative; width: min(100%, calc(var(--tall, 34dvh) * var(--ratio))); border-radius: 5px; background: var(--color); box-shadow: 0 2px 8px rgb(0 0 0 / 0.25); }
  .pair { background: none; box-shadow: none; filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.25)); }
  .long { --tall: 42dvh; }
  .stage, .copy { position: absolute; background: var(--color); }
  .stage { z-index: 1; touch-action: none; }
  .stage, .copy, .tail { border-radius: 0; }
  .across > :first-child { border-radius: 5px 0 0 5px; }
  .across > :last-child { border-radius: 0 5px 5px 0; }
  .down > :first-child { border-radius: 5px 5px 0 0; }
  .down > :last-child { border-radius: 0 0 5px 5px; }
  .label > :only-child { border-radius: 5px; }
  .copy { overflow: hidden; opacity: 0.55; }
  .down .copy :global(canvas) { rotate: 180deg; }
  .fold { position: absolute; z-index: 1; pointer-events: none; }
  .frame { position: absolute; z-index: 1; pointer-events: none; border-radius: 4px; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35); }
  .frame.on { box-shadow: 0 0 0 2px #14594b; }
  .pair .stage.on { z-index: 2; }
  .pair .tail { background: var(--color); box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35); border-radius: 3px; }
  .stage.linked { opacity: 0.55; cursor: pointer; }
  .labels { display: flex; }
  .labels button { padding: 0 14px; min-height: 36px; white-space: nowrap; }
  .pair .fold { border-left: 2px dashed #14594b; margin-left: -1px; }
  .pair .fold.flat { border-left: 0; border-top: 2px dashed #14594b; margin: -1px 0 0; }
  .across .fold { border-left: 2px dashed #14594b; margin-left: -1px; }
  .down .fold { border-top: 2px dashed #14594b; margin-top: -1px; }
  .tail { position: absolute; background: repeating-linear-gradient(45deg, rgb(0 0 0 / 0.28) 0 2px, transparent 2px 8px) var(--color); }
  .render { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; }
  .render :global(canvas), .copy :global(canvas) { width: 100%; height: 100%; display: block; mix-blend-mode: multiply; }
  .el { position: absolute; touch-action: none; cursor: move; border-radius: 2px; }
  .el:hover { outline: 1px dashed #14594b; }
  .el.sel { outline: 2px solid #14594b; outline-offset: 1px; }
  .el.bad { background: repeating-linear-gradient(45deg, rgb(190 70 20 / 0.25) 0 6px, transparent 6px 12px); outline: 2px dashed #b4460f; }
  .handle { position: absolute; width: 44px; height: 44px; margin: -22px; touch-action: none; cursor: nwse-resize; display: grid; place-items: center; }
  .handle::after { content: ""; width: 18px; height: 18px; border-radius: 50%; background: #14594b; border: 3px solid #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.4); }
  .gx, .gy { position: absolute; background: #d0451b; z-index: 2; pointer-events: none; }
  .gx { top: 0; bottom: 0; width: 1px; }
  .gy { left: 0; right: 0; height: 1px; }
  .under { justify-content: center; }
  .note { margin: 0; font-size: 0.85rem; text-align: center; }
  .chipbtn { display: inline-flex; gap: 6px; align-items: center; min-height: 36px; padding: 0 12px; border-radius: 18px; border: 1px solid var(--line); background: var(--surface); font-size: 0.87rem; font-weight: 550; justify-self: start; }
  .props { overflow-y: auto; padding: 12px 16px; }
  .tools { gap: 0; margin-bottom: 6px; }
  .tools strong { flex: 1; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
  .aligns { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .aligns button { display: grid; place-items: center; }
  .adds { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .adds button { display: grid; justify-items: center; gap: 6px; padding: 14px 4px; border: 1px solid var(--line); border-radius: 12px; background: var(--bg); font-weight: 600; font-size: 0.9rem; }
  footer { display: flex; gap: 10px; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid var(--line); }
  footer .primary { flex: 1; }
</style>
