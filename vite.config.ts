import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

/** Where this copy of the app is published (GitHub Pages of its own repository), or "" when it has no such place. */
function published(): string {
  try {
    const m = /github\.com[:/]([^/]+)\/([^/\s]+?)(?:\.git)?\s*$/.exec(execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    return m ? `https://${m[1].toLowerCase()}.github.io/${m[2]}/` : "";
  } catch { return ""; }
}

/** After the build: write dist/sw.js with the list of every file the app needs, so it opens with no network. */
function offline(): Plugin {
  return {
    name: "moreganize-offline", apply: "build",
    closeBundle() {
      const root = "dist", files: string[] = [];
      const walk = (dir: string) => { for (const f of readdirSync(join(root, dir))) { const p = join(dir, f); if (statSync(join(root, p)).isDirectory()) walk(p); else files.push(p); } };
      walk("");
      // left out: the worker itself, and the whiteboard's menus in languages other than English (fetched and kept if ever used)
      const keep = files.filter((f) => f !== "sw.js" && !f.endsWith(".map") && !/^assets\/(?!en-)[a-z]{2,3}-[A-Z][A-Za-z]+-[\w-]+\.js$/.test(f) && f !== ".DS_Store").sort();
      const hash = createHash("sha1");
      for (const f of keep) hash.update(f).update(readFileSync(join(root, f)));
      const list = keep.map((f) => (f === "index.html" ? "./" : "./" + f));
      writeFileSync(join(root, "sw.js"), readFileSync("scripts/sw.template.js", "utf8").replace("__VERSION__", hash.digest("hex").slice(0, 12)).replace("__FILES__", JSON.stringify(list)));
      const bytes = keep.reduce((n, f) => n + statSync(join(root, f)).size, 0);
      console.log(`offline: ${keep.length} files, ${(bytes / 1e6).toFixed(1)} MB kept on the device`);
    },
  };
}

export default defineConfig({ base: "./", define: { __PUBLISHED__: JSON.stringify(published()) }, plugins: [react(), offline()], build: { target: "es2022", chunkSizeWarningLimit: 4000 } });
