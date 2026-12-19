import { schoolSetup } from './composio/setup.mjs';
import { accounts } from "./scripts/accounts.mjs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** After the build: write dist/sw.js with the list of every file the app needs, so it opens with no network. */
function offline(): Plugin {
  return {
    name: "moreganize-offline", apply: "build",
    closeBundle() {
      const root = "dist", files: string[] = [];
      const walk = (dir: string) => {
        for (const f of readdirSync(join(root, dir))) {
          const p = join(dir, f);
          if (statSync(join(root, p)).isDirectory()) walk(p);
          else files.push(p.replaceAll("\\", "/"));
        }
      };
      walk("");
      // left out: the worker itself, sourcemaps, OS metadata, and non-English whiteboard menus (lazy-cached if ever used)
      const isLocale = (f: string) => /^assets\/(?!en-)[a-z]{2,3}-[A-Z][A-Za-z]+-[A-Z0-9]{8}-[\w-]+\.js$/.test(f);
      const clean = files.filter((f) => f !== "sw.js" && !f.endsWith(".map") && !/(^|\/)\.DS_Store$/.test(f)).sort();
      const keep = clean.filter((f) => !isLocale(f));
      const lazy = clean.filter(isLocale);
      const hash = createHash("sha1").update(readFileSync("scripts/sw.template.js"));
      for (const f of clean) hash.update(f).update(readFileSync(join(root, f)));
      const list = keep.map((f) => (f === "index.html" ? "./" : "./" + f));
      const lazyList = lazy.map((f) => "./" + f);
      const revision=process.env.MOREGANIZE_REVISION;
      const release = revision && /^[a-f0-9]{40}$/.test(revision) ? revision.slice(0,12) : hash.digest("hex").slice(0, 12);
      const html = join(root, 'index.html');
      writeFileSync(html, readFileSync(html,'utf8').replace('<html ', `<html data-release="${release}" `));
      const sw = readFileSync("scripts/sw.template.js", "utf8")
        .replace("__VERSION__", () => release)
        .replace("__FILES__", () => JSON.stringify(list))
        .replace("__LAZY__", () => JSON.stringify(lazyList));
      writeFileSync(join(root, "sw.js"), sw);
      const bytes = keep.reduce((n, f) => n + statSync(join(root, f)).size, 0);
      console.log(`offline: ${keep.length} files (${lazy.length} lazy), ${(bytes / 1e6).toFixed(1)} MB kept on the device`);
    },
  };
}

export default defineConfig({ base: "./", plugins: [react(), accounts(), offline(), {
  name:'moreganize-local-school',
  configurePreviewServer(server){
    // One app entry point. Old test bookmarks go through the same path.
    server.middlewares.use((req,res,next)=>{
      const path=req.url?.split('?')[0];
      if(path==='/__moreganize/test-ai'){
        res.writeHead(302,{Location:'/?setup=models','Cache-Control':'no-store'});return res.end();
      }
      if(path==='/' || path==='/index.html' || path==='/sw.js' || path==='/deployed.txt')res.setHeader('Cache-Control','no-store');
      next();
    });
    if(process.platform==='darwin' && server.config.preview.port===4173 && !process.env.MOREGANIZE_ACCOUNTS_DIR){
      let handler:ReturnType<typeof schoolSetup>;
      server.middlewares.use('/__moreganize/school',(req,res,next)=>{
        try{handler??=schoolSetup();void handler(req,res).catch(next);}catch(error){next(error);}
      });
    }
  }
}], build: { target: "es2022", chunkSizeWarningLimit: 4000 } });
