<script lang="ts">
  import type { Design } from "../lib/model";
  import ExportActions from "./ExportActions.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "./state.svelte";

  let { designs, name, onclose }: { designs: Design[]; name: string; onclose: () => void } = $props();
</script>

<Sheet title={app.t("Sjabloon bewaren of delen", "Save or share template")} {onclose}>
  <ExportActions {designs} {name} />
</Sheet>
