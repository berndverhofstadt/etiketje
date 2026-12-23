<script lang="ts">
  import { fromStarter, STARTERS } from "../lib/starters";
  import { newDesign, refit, sameSize, uid, type Design } from "../lib/model";
  import Editor from "./Editor.svelte";
  import Home from "./Home.svelte";
  import LabelPicker from "./LabelPicker.svelte";
  import PrinterSheet from "./PrinterSheet.svelte";
  import Settings from "./Settings.svelte";
  import { app } from "./state.svelte";

  let current = $state<Design>();
  let sheet = $state<"" | "labels" | "printer" | "settings">("");
  const loaded = app.load();

  const clone = (d: Design): Design => $state.snapshot(d) as Design;

  const open = (d: Design) => {
    current = clone(d);
    scrollTo(0, 0);
  };
  /** Opent een eigen sjabloon als kopie wanneer het naar een ander label overgezet wordt. */
  const openFitted = (d: Design) => {
    const plain = clone(d);
    if (sameSize(plain.format, app.format)) return open({ ...plain, format: clone2(app.format) });
    open({ ...refit(plain, clone2(app.format)), id: uid() });
  };
  const clone2 = <T,>(v: T): T => $state.snapshot(v) as T;
</script>

{#await loaded then}
  {#if current}
    <Editor
      initial={current}
      onclose={() => (current = undefined)}
      onprinter={() => (sheet = "printer")} />
  {:else}
    <Home
      onnew={() => open(newDesign(clone2(app.format)))}
      onstarter={(id) => open(fromStarter(STARTERS.find((s) => s.id === id)!, clone2(app.format), app.nl))}
      onopen={openFitted}
      onlabels={() => (sheet = "labels")}
      onprinter={() => (sheet = "printer")}
      onsettings={() => (sheet = "settings")} />
  {/if}
{:catch e}
  <p class="warn" style="margin:20px">{app.t("De opslag van je browser is niet beschikbaar.", "Your browser storage is unavailable.")} {e.message}</p>
{/await}

{#if sheet === "labels"}
  <LabelPicker onclose={() => (sheet = "")} onpick={(f) => { void app.chooseFormat(f); sheet = ""; }} />
{:else if sheet === "printer"}
  <PrinterSheet onclose={() => (sheet = "")} onlabels={() => (sheet = "labels")} />
{:else if sheet === "settings"}
  <Settings onclose={() => (sheet = "")} />
{/if}

{#if app.toast}<div class="toast" role="status">{app.toast}</div>{/if}

<style>
  .toast { position: fixed; left: 50%; bottom: calc(90px + env(safe-area-inset-bottom)); transform: translateX(-50%); background: var(--ink); color: var(--bg); padding: 10px 16px; border-radius: 10px; z-index: 10; width: max-content; max-width: 90vw; }
</style>
