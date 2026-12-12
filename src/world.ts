// The World the agent acts in when it runs in the app: the store, the board in front of the user, the user's provider.
import { contentId, type Node, type Op } from "../kernel/log.ts";
import { find } from "../kernel/find.ts";
import { take, rethink, HOME, posField, CARD, type World } from "./agent.ts";
import { stampOps } from "./cards.ts";
import { complete, quick } from "./providers.ts";
import { commit, now, settings, request, field, putBlob, tried } from "./store.ts";
import { readPictureSure, readPdf } from "./text.ts";
import { sortNode } from "../kernel/sort.ts";

let anchor = () => ({ x: 0, y: 0 });
export const setAnchor = (f: () => { x: number; y: number }) => { anchor = f; };
export const currentBoard = () => field(now().state, "app", "board") || HOME;

export const world: World = {
  snap: now,
  commit: (actor, ops, batch) => { commit(actor, ops, batch); },
  board: currentBoard,
  anchor: () => anchor(),
  complete: (ask) => { const s = settings(); return tried(s, complete(ask, s, request)); },
  runExtension,
  clock: () => Date.now(),
  ui: (what, id) => uiHandler(what, id),
  inkOps: (shapes, locked) => stampOps(currentBoard(), shapes, anchor(), locked),
};
let uiHandler: NonNullable<World["ui"]> = () => {};
/** The app tells the world how to bring up its parts (calculator, due list, ...), so the agent can. */
export const setUi = (f: NonNullable<World["ui"]>) => { uiHandler = f; };

/**
 * The words on a page. Print is read on the device. When the device cannot make it out (handwriting) and there is an
 * AI key, the picture is sent to the user's provider to be copied out, word for word: read, not answered.
 */
export async function readPage(picture: Blob): Promise<{ text: string; by: "device" | "ai" }> {
  const device = await readPictureSure(picture);
  const realWords = (device.text.match(/[A-Za-z]{3,}/g) ?? []).length;
  if (!quick(settings()) || (device.sure >= 85 && realWords >= 6)) return { text: device.text, by: "device" };
  try {
    const bmp = await createImageBitmap(picture);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const reply = await world.complete({
      system: "Copy out the words on this page exactly as they are written, line by line. Do not answer, solve, correct, complete, summarise or comment on anything. Write [?] for a word you cannot read. If the page has no words, reply with nothing at all.",
      tools: [], messages: [{ role: "user", text: "Copy out this page.", image: { data: c.toDataURL("image/jpeg", 0.8).split(",")[1], mime: "image/jpeg" } }], maxTokens: 2000,
    });
    const text = reply.text.trim();
    if (text.length > device.text.length / 2 && text.length >= 3) return { text: text.slice(0, 200_000), by: "ai" };
  } catch { /* no network, no vision: what the device read stands */ }
  return { text: device.text, by: "device" };
}

/** The user says what a thing is (typed, or written with the Pencil into the field): it is renamed, findable by those words, and filed again by them. */
export function describe(id: string, about: string): void {
  const text = about.replace(/\s+/g, " ").trim().slice(0, 500);
  const n = now().state.nodes.get(id);
  if (!n) return;
  const ops: Op[] = [{ op: "set", node: id, field: "about", value: text }];
  if (text && ["file", "scan"].includes(n.kind)) ops.push({ op: "set", node: id, field: "title", value: text.length > 60 ? text.slice(0, 59) + "…" : text });
  commit("user", ops);
  const add = sortNode(now().state, n).apply;
  if (add.length) commit("agent", add.map((p): Op => ({ op: "tag", node: id, tag: p.tag })), "sort:" + id);
}

let reorgs = 0;
/** The user has just filed `id` themselves: things like it that were only guessed elsewhere follow. Returns how many moved and the batch to undo. */
export function userFiled(id: string): { moved: number; batch: string } {
  const batch = `reorg:${id}:${Date.now().toString(36)}${reorgs++}`;
  return { moved: rethink(world, id, batch), batch };
}

/** Handwriting from the ask bar's pad, turned into the text of a request. Needs an AI key; nothing is answered, only read. */
export async function readWriting(pngBase64: string): Promise<string> {
  const reply = await world.complete({
    system: "Copy out the handwritten words in this picture exactly, as one line of plain text. Do not answer, act on, correct or comment on them. If nothing can be read, reply with nothing at all.",
    tools: [], messages: [{ role: "user", text: "Copy out the writing.", image: { data: pngBase64, mime: "image/png" } }], maxTokens: 300,
  });
  return reply.text.replace(/\s+/g, " ").trim();
}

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
  if (!known) await take(world, node, quick(settings()) || !settings().key); // the bot is not asked to sort each thing: its answers take minutes
  const s = now().state;
  if (!field(s, node.id, posField(currentBoard()))) {
    const a = anchor();
    const k = dropped++ % 12;
    commit("user", [{ op: "set", node: node.id, field: posField(currentBoard()), value: `${Math.round(a.x - CARD.w / 2 + (k % 4) * 26)},${Math.round(a.y - CARD.h / 2 + k * 22)}` }]);
  }
  return node.id;
}

/** A file the user picked or dropped: any file, pictures included. Pictures and PDFs are read so that they can be found by their words. */
export async function bringFile(file: File, about = ""): Promise<string> {
  const bytes = await file.arrayBuffer();
  const isText = /^text\/|json|csv|markdown/.test(file.type) || /\.(txt|md|csv|json)$/i.test(file.name);
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isPicture = file.type.startsWith("image/");
  const id = isText ? await contentId("file", file.name, new TextDecoder().decode(bytes).slice(0, 200_000)) : await hashBytes(bytes);
  const title = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");
  const meta: Record<string, string> = { name: file.name, type: file.type || "application/octet-stream" };
  let text = "";
  if (!now().state.nodes.has(id)) {
    if (isText) text = new TextDecoder().decode(bytes).slice(0, 200_000);
    else if (isPdf) text = (await readPdf(bytes.slice(0)).catch(() => "")).slice(0, 200_000);
    else if (isPicture) { const r = await readPage(file); text = r.text; if (r.by === "ai") meta.read = "by your AI provider"; }
  }
  if (about.trim()) meta.about = about.trim().slice(0, 500);
  const had = now().state.nodes.has(id);
  await bring({ id, kind: "file", title: meta.about ? (meta.about.length > 60 ? meta.about.slice(0, 59) + "…" : meta.about) : title, text, meta }, file);
  if (had && about.trim()) describe(id, about); // already here: what was just said about it is added
  return id;
}

/** A scanned page: its picture is kept, its words are read, and it is filed like anything else. */
export async function bringScan(page: Blob, number: number, of: number, first?: string, about = ""): Promise<string> {
  const id = await hashBytes(await page.arrayBuffer());
  const known = now().state.nodes.has(id);
  const read = known ? { text: "", by: "device" as const } : await readPage(page);
  const line = read.text.split("\n").map((l) => l.trim()).find((l) => (l.match(/[A-Za-z]/g) ?? []).length >= 4);
  const day = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const said = about.trim().slice(0, 500);
  const title = (said ? (said.length > 60 ? said.slice(0, 59) + "…" : said) : line ? line.slice(0, 60) : "Scan " + day) + (of > 1 ? ` (${number}/${of})` : "");
  const meta: Record<string, string> = { type: page.type, scanned: new Date().toISOString().slice(0, 10) };
  if (said) meta.about = said;
  if (read.by === "ai") meta.read = "by your AI provider";
  await bring({ id, kind: "scan", title, text: read.text, meta }, page);
  if (known && said) describe(id, said);
  if (first && first !== id) commit("source", [{ op: "link", from: id, label: "page-of", to: first }]);
  return id;
}
