import "@fontsource-variable/inter";
import "@fontsource-variable/roboto-condensed";
import "@fontsource/patrick-hand";
import { Capacitor } from "@capacitor/core";
import { mount } from "svelte";
import "./app.css";
import { loadFonts } from "./lib/render";
import App from "./ui/App.svelte";

if (import.meta.env.PROD && "serviceWorker" in navigator && !Capacitor.isNativePlatform()) {
  void navigator.serviceWorker.register("./sw.js");
}

// De voorbeelden worden op een canvas getekend; daarvoor moeten de lettertypes al geladen zijn.
await loadFonts().catch((e) => console.warn("fonts", e));
mount(App, { target: document.getElementById("app")! });
