<script lang="ts">
  import { onMount, type Snippet } from "svelte";
  import Ico from "./Ico.svelte";
  import { app } from "./state.svelte";

  let { title, onclose, children, tall = false }: { title: string; onclose: () => void; children: Snippet; tall?: boolean } =
    $props();
  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    return () => dialog.close();
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  class={{ tall }}
  aria-label={title}
  oncancel={(e) => { e.preventDefault(); onclose(); }}
  onclick={(e) => e.target === dialog && onclose()}>
  <div class="panel">
    <header>
      <h2>{title}</h2>
      <button class="icon-btn" onclick={onclose} aria-label={app.t("Sluiten", "Close")}><Ico name="x" /></button>
    </header>
    <div class="body">{@render children()}</div>
  </div>
</dialog>

<style>
  dialog { border: 0; padding: 0; margin: auto auto 0; width: 100%; max-width: 640px; max-height: 92dvh; background: var(--surface); color: inherit; border-radius: 18px 18px 0 0; overflow: hidden; }
  dialog::backdrop { background: rgb(10 25 21 / 0.5); }
  .tall { height: 92dvh; }
  .panel { display: flex; flex-direction: column; max-height: 92dvh; height: 100%; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 12px 8px 8px 20px; }
  h2 { margin: 0; font-size: 1.15rem; }
  .body { overflow-y: auto; padding: 4px 20px calc(20px + env(safe-area-inset-bottom)); flex: 1; min-height: 0; }
  @media (min-width: 700px) { dialog { margin: auto; border-radius: 18px; } }
</style>
