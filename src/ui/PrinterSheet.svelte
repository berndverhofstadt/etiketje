<script lang="ts">
  import { Capacitor } from "@capacitor/core";
  import type { Transport } from "../lib/printer";
  import Ico from "./Ico.svelte";
  import Sheet from "./Sheet.svelte";
  import { app } from "./state.svelte";

  let { onclose, onlabels }: { onclose: () => void; onlabels: () => void } = $props();
  let copied = $state("");
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  const connect = async (t: Transport) => {
    if (await app.connect(t)) onclose();
  };
  /** Zonder serienummers en adressen, zodat je dit veilig publiek kunt delen. */
  const diagnostics = (): string => {
    const c = app.client;
    if (!c) return "";
    const i = c.getPrinterInfo();
    const { labelRfidInfo: tag, paperInfo } = c.getRfidInfo();
    return JSON.stringify(
      {
        model: i.modelId, name: app.modelName(), software: i.softwareVersion, hardware: i.hardwareVersion,
        protocol: i.protocolVersion, printhead: i.printheadWidth, profile: app.profile(), heartbeat: c.getHeartbeatData(),
        roll: tag && { tagPresent: tag.tagPresent, barCode: tag.barCode, allPaper: tag.allPaper, usedPaper: tag.usedPaper, type: tag.consumablesType },
        paperInfo, transport: c.getType(),
      },
      null, 1,
    );
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(diagnostics());
      copied = app.t("Gekopieerd", "Copied");
    } catch {
      copied = app.t("Kopiëren lukt niet; selecteer de tekst.", "Copy failed; select the text.");
    }
  };
</script>

<Sheet title={app.t("Printer", "Printer")} {onclose}>
  <div class="stack">
    {#if app.status === "on"}
      <p><strong>{app.modelName()}</strong> {app.t("is verbonden", "is connected")}{#if app.battery !== undefined}, {app.t("batterij", "battery")} {app.battery}%{/if}</p>
      {#if app.roll?.format}
        <p>{app.t("Label", "Label")}: {app.roll.format.w} × {app.roll.format.h} mm</p>
      {:else if app.roll?.barcode}
        <p class="warn">{app.t("Deze rol is nieuw. Kies één keer het formaat.", "This roll is new. Pick its size once.")}</p>
      {:else}
        <p class="warn">{app.t("De printer las geen chip in de rol. Leg de rol recht, sluit de klep goed en lees opnieuw. Lukt het niet, kies dan zelf het label.", "The printer read no chip in the roll. Straighten the roll, close the lid firmly and read again. If that fails, pick the label yourself.")}</p>
      {/if}
      <div class="row">
        <button class="btn" disabled={app.readingRoll} onclick={() => app.rereadRoll()}><Ico name="refresh" size={18} />{app.readingRoll ? app.t("Bezig…", "Reading…") : app.t("Lees rol opnieuw", "Read roll again")}</button>
        <button class="btn" onclick={onlabels}><Ico name="tag" size={18} />{app.t("Kies label", "Pick label")}</button>
        <button class="btn" onclick={() => app.disconnect()}>{app.t("Verbreek", "Disconnect")}</button>
      </div>
      <details>
        <summary>{app.t("Gegevens voor probleemoplossing", "Troubleshooting details")}</summary>
        <pre>{diagnostics()}</pre>
        <button class="btn" onclick={copy}><Ico name="copy" size={18} />{app.t("Kopieer", "Copy")}</button> {copied}
      </details>
    {:else}
      <p>{app.t("Zet de printer aan en sluit andere apps die ermee verbonden zijn, zoals de Niimbot-app.", "Turn the printer on and close other apps connected to it, such as the Niimbot app.")}</p>
      {#each app.transports as t (t)}
        <button class="btn primary" disabled={app.status === "connecting"} onclick={() => connect(t)}>
          <Ico name={t === "usb" ? "usb" : t === "demo" ? "player-play" : "bluetooth"} />
          {t === "usb" ? app.t("Verbind via USB", "Connect over USB") : t === "demo" ? app.t("Demoprinter", "Demo printer") : app.t("Verbind via Bluetooth", "Connect over Bluetooth")}
        </button>
      {/each}
      {#if !app.transports.includes("bluetooth")}
        <p class="warn">
          {isIos && !Capacitor.isNativePlatform()
            ? app.t("Safari en Chrome op iPhone kunnen niet met Bluetooth-printers praten. Gebruik de iPhone-app van Etiketje.", "Safari and Chrome on iPhone cannot talk to Bluetooth printers. Use the Etiketje iPhone app.")
            : app.t("Deze browser ondersteunt geen Bluetooth. Gebruik Chrome of Edge. Op Linux moet je mogelijk chrome://flags/#enable-web-bluetooth aanzetten.", "This browser has no Bluetooth support. Use Chrome or Edge. On Linux you may need to enable chrome://flags/#enable-web-bluetooth.")}
        </p>
      {/if}
      {#if app.status === "connecting"}<p role="status">{app.t("Verbinden en rol lezen, dit kan enkele seconden duren…", "Connecting and reading the roll, this can take a few seconds…")}</p>{/if}
      {#if app.error}<p class="warn" role="alert">{app.t("Verbinden lukte niet", "Could not connect")}: {app.error}</p>{/if}
    {/if}
  </div>
</Sheet>

<style>
  p { margin: 0; }
  pre { white-space: pre-wrap; font-size: 0.75rem; background: var(--bg); padding: 10px; border-radius: 8px; user-select: all; }
  summary { min-height: 40px; display: list-item; padding-top: 10px; cursor: pointer; }
</style>
