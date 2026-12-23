import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Vult na de build de lijst van bestanden in de service worker in, zodat de app offline werkt. */
const precache = (): Plugin => {
  let outDir = "dist";
  return {
    name: "precache",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== "sw.js")
        .map((f) => join(f.parentPath, f.name).slice(outDir.length + 1))
        .sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const sw = join(outDir, "sw.js");
      writeFileSync(
        sw,
        readFileSync(sw, "utf8")
          .replace('"__VERSION__"', JSON.stringify(hash.digest("hex").slice(0, 12)))
          .replace('["__FILES__"]', JSON.stringify(files)),
      );
    },
  };
};

export default defineConfig({
  base: "./",
  plugins: [svelte(), precache()],
});
