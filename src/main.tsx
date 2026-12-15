import { createRoot } from "react-dom/client";
import "./theme.css";
import { Reset } from "./Reset.tsx";
import { App } from "./App.tsx";
import * as store from "./store.ts";
import * as w from "./world.ts";
import { ask, take } from "./agent.ts";
import * as google from "./sources/google.ts";
import { readPictureSure } from "./text.ts";

declare global { interface Window { EXCALIDRAW_ASSET_PATH: string; moreganize: unknown } }
window.EXCALIDRAW_ASSET_PATH = new URL("./", location.href).href; // the whiteboard's fonts come from this app, not from elsewhere
// An open handle on the running system, for tinkering from the console.
window.moreganize = { ...store, ...w, google, readPictureSure, ask: (q: string) => ask(w.world, q), take: (n: Parameters<typeof take>[1]) => take(w.world, n) };

if (new URLSearchParams(location.search).get('reset')==='1') {
  createRoot(document.getElementById('root')!).render(<Reset/>);
} else void store.load().then(() => {
  createRoot(document.getElementById("root")!).render(<App />);
  google.start();
}, (error) => {
  console.error(error);
  document.getElementById("root")!.textContent = "Could not open Moreganize. Keep your browser data, check free space and reload. " + String(error);
});

// Kept on the device so it opens with no network (only in the built app).
if (import.meta.env.PROD && new URLSearchParams(location.search).get("reset")==="1" && "serviceWorker" in navigator) void navigator.serviceWorker.register("./sw.js").catch(() => {});
