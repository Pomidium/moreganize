// The World the agent acts in when it runs in the app: the store, the board in front of the user, the user's provider.
import { contentId, type Node, type Op } from "../kernel/log.ts";
import { find } from "../kernel/find.ts";
import { take, HOME, posField, CARD, type World } from "./agent.ts";
import { complete } from "./providers.ts";
import { commit, now, settings, request, field, putBlob } from "./store.ts";
import { readPicture, readPdf } from "./text.ts";

let anchor = () => ({ x: 0, y: 0 });
export const setAnchor = (f: () => { x: number; y: number }) => { anchor = f; };
export const currentBoard = () => field(now().state, "app", "board") || HOME;

export const world: World = {
  snap: now,
  commit: (actor, ops, batch) => { commit(actor, ops, batch); },
  board: currentBoard,
  anchor: () => anchor(),
  complete: (ask) => complete(ask, settings(), request),
  runExtension,
  clock: () => Date.now(),
};

/** A tool the agent wrote runs in a frame with no network at all; what it wants changed comes back as events. */
function runExtension(code: string, input: unknown, batch: string): Promise<string> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.style.display = "none";
    const page = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'"><script>
      let n = 0; const waiting = new Map();
      const rpc = (what, arg) => new Promise((ok) => { const id = ++n; waiting.set(id, ok); parent.postMessage({ mg: "rpc", id, what, arg }, "*"); });
      const api = { find: (q) => rpc("find", q), read: (id) => rpc("read", id), all: () => rpc("all") };
      addEventListener("message", async (e) => {
        if (e.data.mg === "answer") { waiting.get(e.data.id)?.(e.data.value); waiting.delete(e.data.id); }
        if (e.data.mg === "run") {
          try { const out = await new Function("input", "api", "return (async () => {" + e.data.code + "\\n})()")(e.data.input, api); parent.postMessage({ mg: "done", out }, "*"); }
          catch (err) { parent.postMessage({ mg: "done", out: "error: " + (err && err.message || err) }, "*"); }
        }
      });
      parent.postMessage({ mg: "ready" }, "*");
    <\/script>`;
    const finish = (text: string) => { removeEventListener("message", onMessage); clearTimeout(timer); frame.remove(); resolve(text); };
    const timer = setTimeout(() => finish("error: the tool took longer than 5 seconds"), 5000);
    function onMessage(e: MessageEvent) {
      if (e.source !== frame.contentWindow) return;
      const d = e.data;
      const { state, index } = now();
      if (d.mg === "ready") frame.contentWindow!.postMessage({ mg: "run", code, input }, "*");
      else if (d.mg === "rpc") {
        const value = d.what === "find" ? find(state, index, d.arg ?? {}) : d.what === "read" ? state.nodes.get(d.arg) ?? null : [...state.nodes.values()].map((n) => ({ ...n, tags: [...(state.tags.get(n.id) ?? [])] }));
        frame.contentWindow!.postMessage({ mg: "answer", id: d.id, value }, "*");
      } else if (d.mg === "done") {
        const out = d.out;
        if (out && typeof out === "object" && Array.isArray(out.ops)) {
          const ops: Op[] = [];
          for (const o of out.ops.slice(0, 500)) {
            if (o?.op === "tag" && state.nodes.has(o.node) && typeof o.tag === "string") ops.push({ op: "tag", node: o.node, tag: o.tag.toLowerCase().slice(0, 60) });
            else if (o?.op === "link" && state.nodes.has(o.from) && state.nodes.has(o.to)) ops.push({ op: "link", from: o.from, label: String(o.label ?? "about").slice(0, 40), to: o.to });
            else if (o?.op === "set" && typeof o.node === "string" && typeof o.field === "string" && !/^theme:/.test(o.field)) ops.push({ op: "set", node: o.node, field: o.field.slice(0, 80), value: String(o.value ?? "").slice(0, 2000) });
          }
          if (ops.length) commit("agent", ops, batch);
          finish(String(out.text ?? "") + ` (${ops.length} changes)`);
        } else finish(typeof out === "string" ? out : JSON.stringify(out ?? null));
      }
    }
    addEventListener("message", onMessage);
    frame.srcdoc = page;
    document.body.appendChild(frame);
  });
}

async function hashBytes(data: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

let dropped = 0;
/** Store a thing, sort it, and put its card where the user is looking. */
export async function bring(node: Node, blob?: Blob): Promise<string> {
  const known = now().state.nodes.has(node.id);
  if (blob) await putBlob(node.id, blob);
  if (!known) await take(world, node);
  const s = now().state;
  if (!field(s, node.id, posField(currentBoard()))) {
    const a = anchor();
    const k = dropped++ % 12;
    commit("user", [{ op: "set", node: node.id, field: posField(currentBoard()), value: `${Math.round(a.x - CARD.w / 2 + (k % 4) * 26)},${Math.round(a.y - CARD.h / 2 + k * 22)}` }]);
  }
  return node.id;
}

/** A file the user picked or dropped. Pictures and PDFs are read so that they can be found by their words. */
export async function bringFile(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  const isText = /^text\/|json|csv|markdown/.test(file.type) || /\.(txt|md|csv|json)$/i.test(file.name);
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isPicture = file.type.startsWith("image/");
  const id = isText ? await contentId("file", file.name, new TextDecoder().decode(bytes).slice(0, 200_000)) : await hashBytes(bytes);
  const title = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");
  let text = "";
  if (!now().state.nodes.has(id)) {
    if (isText) text = new TextDecoder().decode(bytes).slice(0, 200_000);
    else if (isPdf) text = (await readPdf(bytes.slice(0)).catch(() => "")).slice(0, 200_000);
    else if (isPicture) text = await readPicture(file);
  }
  return bring({ id, kind: "file", title, text, meta: { name: file.name, type: file.type || "application/octet-stream" } }, file);
}

/** A scanned page: its picture is kept, its words are read, and it is filed like anything else. */
export async function bringScan(page: Blob, number: number, of: number, first?: string): Promise<string> {
  const id = await hashBytes(await page.arrayBuffer());
  const text = now().state.nodes.has(id) ? "" : await readPicture(page);
  const line = text.split("\n").map((l) => l.trim()).find((l) => (l.match(/[A-Za-z]/g) ?? []).length >= 4);
  const day = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const title = (line ? line.slice(0, 60) : "Scan " + day) + (of > 1 ? ` (${number}/${of})` : "");
  await bring({ id, kind: "scan", title, text, meta: { type: page.type, scanned: new Date().toISOString().slice(0, 10) } }, page);
  if (first && first !== id) commit("source", [{ op: "link", from: id, label: "page-of", to: first }]);
  return id;
}
