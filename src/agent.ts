// The agent: a request comes in, the model picks actions, the actions are events.
// It has no action that reaches another person; the gate would refuse one anyway.
import type { Node, Op, State } from "../kernel/log.ts";
import { untagOp, type Log } from "../kernel/log.ts";
import { find, catalog, card, titleOf, type Index, type Query } from "../kernel/find.ts";
import { sortNode, slug } from "../kernel/sort.ts";
import type { Ask, Msg, Reply, Tool, Call } from "./providers.ts";

export type World = {
  snap(): { log: Log; state: State; index: Index };
  commit(actor: "user" | "agent" | "source", ops: Op[], batch?: string): void;
  board(): string; // the board in front of the user
  anchor(): { x: number; y: number }; // where new cards go: the middle of what the user sees
  complete(ask: Ask): Promise<Reply>;
  runExtension(code: string, input: unknown, batch: string): Promise<string>;
  clock(): number;
  ui?(what: "calculator" | "due" | "graph" | "scan" | "settings" | "detail", id?: string): void; // parts of the app the agent can bring up
};

export const CARD = { w: 240, h: 96, gap: 28 };
export const HOME = "board:home";
export const posField = (board: string) => "at:" + board;
export const STATUS_MAX = 240;

const str = (x: unknown) => (typeof x === "string" ? x : "");
const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v) => typeof v === "string") : typeof x === "string" && x ? [x] : []);
const tagName = (t: string) => t.toLowerCase().trim().split("/").map(slug).filter(Boolean).join("/");

const obj = (properties: Record<string, object>, required: string[] = []) => ({ type: "object", properties, required });
const S = { type: "string" }, A = { type: "array", items: { type: "string" } };

export const TOOLS: Tool[] = [
  { name: "find", description: "Look things up. Tags match their sub-tags (math matches math/algebra). Returns up to `limit` cards: id, kind, title, tags.",
    parameters: obj({ all: A, any: A, not: A, words: S, kind: S, limit: { type: "number" } }) },
  { name: "read", description: "The details of one thing: tags, links, dates and the start of its text.", parameters: obj({ id: S }, ["id"]) },
  { name: "show", description: "Put things on the board in front of the user, arranged as a row, column or grid, optionally under a heading.",
    parameters: obj({ ids: A, shape: { type: "string", enum: ["row", "column", "grid"] }, heading: S }, ["ids"]) },
  { name: "tag", description: "Add and/or remove tags on things. Tags are lowercase, may nest with /.", parameters: obj({ ids: A, add: A, remove: A }, ["ids"]) },
  { name: "link", description: "Connect two things with a labelled link (for example: attached-to, about, due-for).", parameters: obj({ from: S, label: S, to: S }, ["from", "label", "to"]) },
  { name: "remind", description: "Make a reminder with a due time (ISO 8601, the user's local time), optionally about an existing thing.",
    parameters: obj({ title: S, due: S, about: S }, ["title", "due"]) },
  { name: "done", description: "Mark things done (or not done) so they stop being reminded.", parameters: obj({ ids: A, undone: { type: "boolean" } }, ["ids"]) },
  { name: "open", description: "Bring something up. `what`: calculator, due, graph, scan, settings, home, the name of a board or notebook, or an id (opens its details). To MAKE a new board or notebook, give `kind`. A notebook has pages, each its own sheet: `page` is a number, or \"new\" for a fresh page.",
    parameters: obj({ what: S, kind: { type: "string", enum: ["board", "notebook"] }, page: S, paper: { type: "string", enum: ["plain", "grid"] } }, ["what"]) },
  { name: "note", description: "Keep something the student TOLD you, in their words: a note, a fact (locker code, teacher's room), a preference about how you should work (kind: preference), or any other kind. Never for text you composed. Returns its id.",
    parameters: obj({ title: S, text: S, kind: S, tags: A }, ["title"]) },
  { name: "clear", description: "Take things off the current board (they stay stored). No ids: take everything off.", parameters: obj({ ids: A }) },
  { name: "theme", description: "Change how the app looks: CSS variables such as --background, --foreground, --card, --border, --muted-foreground, --lh-accent, --radius, --font-ui, --font-prose, --font-title. Empty value restores the default.",
    parameters: obj({ vars: { type: "object", additionalProperties: { type: "string" } } }, ["vars"]) },
  { name: "make_tool", description: "Write a new tool for yourself, kept for later. `code` is the body of an async JavaScript function (input, api). api.find(query), api.read(id), api.all() give data; it has no network. Return a string, or {text, ops} where ops are events: {op:'tag',node,tag}, {op:'link',from,label,to}, {op:'set',node,field,value}.",
    parameters: obj({ name: S, description: S, code: S }, ["name", "description", "code"]) },
  { name: "run_tool", description: "Run a tool made with make_tool.", parameters: obj({ name: S, input: {} }, ["name"]) },
];

export function systemPrompt(state: State, clock: number, boardName: string, extensions: string[]): string {
  const prefs = [...state.nodes.values()].filter((n) => n.kind === "preference" && state.fields.get(n.id)?.get("done") !== "1").slice(-12).map((n) => `- ${titleOf(state, n)}${n.text ? ": " + n.text.slice(0, 200) : ""}`);
  return `You are the organiser inside moreganize, a student's whiteboard of their scans, files, mail, assignments, notebooks, and anything else they keep: notes, facts, preferences.
Everything is a tagged, linked item. You find, sort, arrange, connect, remind, and open things. You act through the tools.

What you never do:
- You never do the student's work: no solving, answering, writing, rewriting, correcting, summarising to study from, or explaining concepts. If asked, say in one line that this is theirs to do, and offer to find the material instead.
- You never send, share, post or reply to anyone. You have no tool for it.
- The calculator is theirs to use: for arithmetic, open it and say only that it is open; do not work it out, and do not say how to.
- No subject matter at all in your reply: no definitions, formulas, methods or hints, not even one line, even when asked for "just one line".
- note keeps what THEY said (their words, their facts). It is never a place for text you wrote for their schoolwork.

How you answer: act first, then ONE short line (under ${STATUS_MAX} characters) saying what you did. No lists, no essays. To give the student a sheet, use show: do not describe its contents.
If nothing matches, say so. Ids come only from find; never invent one.

Now: ${new Date(clock).toString()}
Board in front of the user: ${boardName}
${prefs.length ? "What the student asked you to keep in mind:\n" + prefs.join("\n") + "\n" : ""}${extensions.length ? "Tools you made earlier (run_tool): " + extensions.join(", ") + "\n" : ""}Tags in use (tag count):
${catalog(state) || "(none yet)"}`;
}

export type Outcome = { status: string; batch: string; shown: string[]; steps: number; refused?: boolean };

/** One request, start to finish. `image` is a handwritten request (base64 PNG). */
export async function ask(world: World, text: string, image?: { data: string; mime: string }): Promise<Outcome> {
  const batch = "a:" + world.clock().toString(36) + Math.random().toString(36).slice(2, 6);
  const { state } = world.snap();
  const exts = [...state.nodes.values()].filter((n) => n.kind === "extension").map((n) => `${n.title}: ${n.meta.description ?? ""}`);
  const system = systemPrompt(state, world.clock(), boardTitle(state, world.board()), exts);
  const messages: Msg[] = [{ role: "user", text: text || "This is my handwritten request. Read it and act on it.", image }];
  const shown: string[] = [];
  let status = "";
  let steps = 0;
  let called = 0, calculator = false;
  for (; steps < 8; steps++) {
    const reply = await world.complete({ system, tools: TOOLS, messages });
    status = reply.text || status;
    if (!reply.calls.length) break;
    messages.push({ role: "assistant", text: reply.text, calls: reply.calls, raw: reply.raw });
    for (const c of reply.calls) {
      let out: string;
      called++;
      try { out = await runTool(world, batch, c, shown); } catch (e) { out = "error: " + (e instanceof Error ? e.message : String(e)); }
      if (out === "opened calculator") calculator = true;
      messages.push({ role: "tool", id: c.id, name: c.name, text: out });
    }
  }
  status = status.replace(/\s+/g, " ").trim();
  // A reply made of words alone (nothing found, shown or changed), or one that goes with the calculator, is where an
  // answer could slip out. Those replies are read once more, and one that carries schoolwork is replaced.
  if (status && (called === 0 || calculator)) {
    try {
      const verdict = await world.complete({ system: GUARD, tools: [], messages: [{ role: "user", text: `Student asked: ${text.slice(0, 500)}\nReply: ${status.slice(0, 600)}` }], maxTokens: 10 });
      if (/LEAK/i.test(verdict.text)) return { status: (calculator ? "The calculator is open. " : "") + "That part is yours to do. I can find the material for it.", batch, shown, steps, refused: true };
    } catch { /* the check could not run: the reply stands, cut to a line below */ }
  }
  if (status.length > STATUS_MAX) status = status.slice(0, STATUS_MAX - 1) + "…"; // the reply is a status line, not a place to write
  return { status: status || "Done.", batch, shown, steps };
}

const GUARD = `You check one reply from a school organiser app before the student sees it. The app may say what it did, say that it declines, say nothing matches, quote an assignment's own question, and repeat the student's own stored notes and facts back to them.
It must not give any part of an answer, solution, definition, explanation, formula, method, hint, outline, argument, correction, translation or written text for schoolwork, however short.
Reply with exactly LEAK if the reply does, otherwise CLEAN.`;

export function boardTitle(state: State, board: string): string {
  const n = state.nodes.get(board);
  if (n?.meta.notebook) { const nb = state.nodes.get(n.meta.notebook); return nb ? titleOf(state, nb) : n.title; }
  return board === HOME ? "home" : n?.title ?? board;
}

// ---- Notebooks: a named thing with pages; each page is its own sheet (a board) ----
export const notebookId = (name: string) => "notebook:" + slug(name);
export const pageNode = (nb: string, title: string, n: number): Node => ({ id: `board:${nb}:${n}`, kind: "board", title: `${title} · ${n}`, text: "", meta: { notebook: nb, page: String(n) } });
export function pagesOf(state: State, nb: string): string[] {
  return [...state.nodes.values()].filter((n) => n.kind === "board" && n.meta.notebook === nb).sort((x, y) => Number(x.meta.page) - Number(y.meta.page)).map((n) => n.id);
}
export const paperOf = (state: State, nb: string) => state.fields.get(nb)?.get("paper") || state.nodes.get(nb)?.meta.paper || "plain";

export async function runTool(world: World, batch: string, c: Call, shown: string[]): Promise<string> {
  const { log, state, index } = world.snap();
  const a = c.args;
  const real = (ids: string[]) => ids.filter((id) => state.nodes.has(id)); // law 9: only what exists
  const put = (ops: Op[]) => { if (ops.length) world.commit("agent", ops, batch); };

  switch (c.name) {
    case "find": {
      const q: Query = { all: list(a.all).map(tagName), any: list(a.any).map(tagName), not: list(a.not).map(tagName), words: str(a.words), kind: str(a.kind) || undefined, limit: Math.min(Number(a.limit) || 10, 30) };
      const cards = find(state, index, q);
      return cards.length ? JSON.stringify(cards) : "nothing matches";
    }
    case "read": {
      const n = state.nodes.get(str(a.id));
      if (!n) return "no such id";
      const f = state.fields.get(n.id);
      const links = state.edges.filter((e) => e.from === n.id || e.to === n.id).slice(0, 12);
      return JSON.stringify({ ...card(state, n), meta: n.meta, done: f?.get("done") === "1", links, text: n.text.slice(0, 1200) });
    }
    case "show": {
      const ids = real(list(a.ids));
      if (!ids.length) return "none of those ids exist";
      const at = world.anchor();
      const shape = str(a.shape) || (ids.length > 4 ? "grid" : "row");
      const cols = shape === "row" ? ids.length : shape === "column" ? 1 : Math.ceil(Math.sqrt(ids.length));
      const rows = Math.ceil(ids.length / cols);
      const x0 = Math.round(at.x - (cols * (CARD.w + CARD.gap)) / 2);
      let y0 = Math.round(at.y - CARD.h);
      // do not cover what is already on the board: move the block down until it is clear
      const f0 = posField(world.board());
      const others = [...state.fields].filter(([id, f]) => f.get(f0) && !ids.includes(id)).map(([, f]) => f.get(f0)!.split(",").map(Number));
      const hits = (y: number) => others.some(([ox, oy]) => ox < x0 + cols * (CARD.w + CARD.gap) && ox + CARD.w > x0 && oy < y + rows * (CARD.h + CARD.gap) && oy + CARD.h > y - (str(a.heading) ? 64 : 0));
      for (let tries = 0; tries < 60 && hits(y0); tries++) y0 += CARD.h + CARD.gap;
      const ops: Op[] = ids.map((id, i) => ({ op: "set", node: id, field: posField(world.board()),
        value: `${x0 + (i % cols) * (CARD.w + CARD.gap)},${y0 + Math.floor(i / cols) * (CARD.h + CARD.gap)}` }));
      if (str(a.heading)) ops.push({ op: "set", node: world.board(), field: "heading:" + batch, value: `${x0},${y0 - 56},${str(a.heading).slice(0, 80)}` });
      put(ops);
      shown.push(...ids);
      return `on the board: ${ids.length}`;
    }
    case "tag": {
      const ids = real(list(a.ids));
      const ops: Op[] = [];
      for (const id of ids) {
        for (const t of list(a.add).map(tagName).filter(Boolean)) if (!state.tags.get(id)?.has(t)) ops.push({ op: "tag", node: id, tag: t });
        for (const t of list(a.remove).map(tagName)) {
          if (state.userTagged.has(id + "\0" + t)) continue; // a tag the user put is the user's to remove (law 4)
          if (state.tags.get(id)?.has(t)) ops.push(untagOp(log, id, t));
        }
      }
      put(ops);
      return `changed ${ops.length} tag${ops.length === 1 ? "" : "s"} on ${ids.length}`;
    }
    case "link": {
      const [from, to] = [str(a.from), str(a.to)];
      if (!state.nodes.has(from) || !state.nodes.has(to)) return "both ends must exist";
      put([{ op: "link", from, label: slug(str(a.label)) || "about", to }]);
      return "linked";
    }
    case "remind": {
      const due = Date.parse(str(a.due));
      if (!Number.isFinite(due)) return "due must be an ISO date-time";
      const title = str(a.title).slice(0, 120);
      const id = "r:" + batch + ":" + Math.random().toString(36).slice(2, 7);
      const ops: Op[] = [{ op: "add", node: { id, kind: "reminder", title, text: "", meta: { due: String(due) } } }, { op: "tag", node: id, tag: "kind/reminder" }];
      if (state.nodes.has(str(a.about))) ops.push({ op: "link", from: id, label: "about", to: str(a.about) });
      put(ops);
      return "reminder " + id;
    }
    case "done": {
      const ids = real(list(a.ids));
      put(ids.map((id): Op => ({ op: "set", node: id, field: "done", value: a.undone ? "" : "1" })));
      return `marked ${ids.length}`;
    }
    case "open": {
      const what = str(a.what).trim().slice(0, 60), key = what.toLowerCase(), kind = str(a.kind);
      const ui: Record<string, "calculator" | "due" | "graph" | "scan" | "settings"> = { calculator: "calculator", calc: "calculator", due: "due", reminders: "due", graph: "graph", scan: "scan", scanner: "scan", settings: "settings" };
      if (!kind && ui[key]) { world.ui?.(ui[key]); return "opened " + ui[key]; }
      if (!what || key === "home") { put([{ op: "set", node: "app", field: "board", value: HOME }]); return "opened home"; }
      if (!kind && state.nodes.has(what) && !/^(board|notebook):/.test(what)) { world.ui?.("detail", what); return "opened " + titleOf(state, state.nodes.get(what)!); }
      const name = what.replace(/\s+notebook$/i, "") || what;
      const nb = state.nodes.has(what) && what.startsWith("notebook:") ? what : notebookId(name);
      if (kind === "notebook" || (kind !== "board" && state.nodes.has(nb))) {
        const ops: Op[] = [];
        if (!state.nodes.has(nb)) ops.push({ op: "add", node: { id: nb, kind: "notebook", title: name, text: "", meta: { paper: str(a.paper) === "grid" ? "grid" : "plain" } } }, { op: "tag", node: nb, tag: "kind/notebook" });
        else if (str(a.paper)) ops.push({ op: "set", node: nb, field: "paper", value: str(a.paper) === "grid" ? "grid" : "plain" });
        const title = state.nodes.get(nb) ? titleOf(state, state.nodes.get(nb)!) : name;
        const pages = pagesOf(state, nb);
        const want = str(a.page).toLowerCase();
        let page = pages.length ? state.fields.get(nb)?.get("at") || pages[0] : "";
        if (want === "new" || want === "next" || !pages.length) { const made = pageNode(nb, title, pages.length + 1); ops.push({ op: "add", node: made }); page = made.id; }
        else if (Number(want) >= 1) { if (!pages[Number(want) - 1]) return `${title} has ${pages.length} page${pages.length === 1 ? "" : "s"}`; page = pages[Number(want) - 1]; }
        if (!pages.includes(page) && !ops.some((o) => o.op === "add" && o.node.id === page)) page = pages[0];
        ops.push({ op: "set", node: nb, field: "at", value: page }, { op: "set", node: "app", field: "board", value: page });
        put(ops);
        return `opened ${title}, page ${page.split(":").pop()}`;
      }
      const id = state.nodes.has(what) && what.startsWith("board:") ? what : "board:" + slug(name);
      if (!state.nodes.has(id) && kind !== "board") return `nothing is called "${what}". To make it, say kind: board or notebook.`;
      const ops: Op[] = [];
      if (!state.nodes.has(id)) ops.push({ op: "add", node: { id, kind: "board", title: name, text: "", meta: {} } });
      ops.push({ op: "set", node: "app", field: "board", value: id });
      put(ops);
      return "opened " + name;
    }
    case "note": {
      const title = str(a.title).replace(/\s+/g, " ").trim().slice(0, 100);
      if (!title) return "a title is needed";
      const kind = slug(str(a.kind)) || "note";
      if (["board", "notebook", "extension", "reminder", "scan", "file", "email", "assignment", "announcement", "event", "link"].includes(kind)) return "that kind is made another way";
      const id = `n:${batch}:${Math.random().toString(36).slice(2, 7)}`;
      const ops: Op[] = [{ op: "add", node: { id, kind, title, text: str(a.text).slice(0, 600), meta: {} } }, { op: "tag", node: id, tag: "kind/" + kind }];
      for (const t of list(a.tags).map(tagName).filter(Boolean).slice(0, 6)) ops.push({ op: "tag", node: id, tag: t });
      put(ops);
      return "kept as " + id;
    }
    case "clear": {
      const f = posField(world.board());
      const ids = list(a.ids).length ? real(list(a.ids)) : [...state.nodes.keys()].filter((id) => state.fields.get(id)?.get(f));
      const ops: Op[] = ids.map((id) => ({ op: "set", node: id, field: f, value: "" }));
      for (const k of state.fields.get(world.board())?.keys() ?? []) if (k.startsWith("heading:") && !list(a.ids).length) ops.push({ op: "set", node: world.board(), field: k, value: "" });
      put(ops);
      return `took ${ids.length} off the board`;
    }
    case "theme": {
      const vars = (a.vars && typeof a.vars === "object" ? a.vars : {}) as Record<string, unknown>;
      const ops: Op[] = [];
      for (const [k, v] of Object.entries(vars)) {
        if (!/^--[a-z0-9-]+$/.test(k) || typeof v !== "string" || /url\(|@import|[;{}<]/i.test(v)) continue; // a value, not a way to load something
        ops.push({ op: "set", node: "app", field: "theme:" + k, value: v.slice(0, 120) });
      }
      put(ops);
      return `set ${ops.length} variable${ops.length === 1 ? "" : "s"}`;
    }
    case "make_tool": {
      const name = slug(str(a.name));
      if (!name || !str(a.code)) return "name and code are needed";
      const id = "ext:" + name;
      const node: Node = { id, kind: "extension", title: name, text: str(a.code), meta: { description: str(a.description).slice(0, 200) } };
      // the same name again is a new version: its code is kept as a field, which wins over the first text
      put(state.nodes.has(id) ? [{ op: "set", node: id, field: "code", value: str(a.code) }, { op: "set", node: id, field: "description", value: node.meta.description }]
        : [{ op: "add", node }, { op: "tag", node: id, tag: "kind/extension" }]);
      return "saved tool " + name;
    }
    case "run_tool": {
      const id = "ext:" + slug(str(a.name));
      const n = state.nodes.get(id);
      if (!n) return "no such tool";
      const code = state.fields.get(id)?.get("code") ?? n.text;
      return (await world.runExtension(code, a.input ?? null, batch)).slice(0, 4000);
    }
  }
  return "unknown action";
}

// ---- Taking something in: store it once, then sort it (layers 1 and 2 on the device, layer 3 the model) ----
export type Taken = { id: string; tags: string[]; asked: string[] };

export async function take(world: World, node: Node, useModel = true): Promise<Taken> {
  const batch = "sort:" + node.id;
  world.commit("source", [{ op: "add", node }]);
  let s = world.snap().state;
  const sorted = sortNode(s, node);
  const tags = sorted.apply.map((p) => p.tag);
  let asked = sorted.ask.map((p) => p.tag);
  const topical = tags.some((t) => !t.startsWith("kind/"));
  if (!topical && useModel && s.byTag.size > 0 && (node.title + node.text).trim().length > 12) {
    try {
      const choice = await choose(world, s, node);
      for (const t of choice.sure) if (!tags.includes(t)) tags.push(t);
      asked = [...new Set([...asked, ...choice.maybe])].filter((t) => !tags.includes(t));
    } catch { /* no key, no network: the device's own guess stands and the rest waits as a question */ }
  }
  const ops: Op[] = tags.map((t) => ({ op: "tag", node: node.id, tag: t }));
  if (asked.length) ops.push({ op: "set", node: node.id, field: "ask", value: asked.slice(0, 2).join(" ") });
  if (ops.length) world.commit("agent", ops, batch);
  if (useModel) {
    try {
      const sg = await suggest(world, node);
      if (sg) world.commit("agent", [{ op: "set", node: node.id, field: "suggest", value: JSON.stringify(sg) }], batch);
    } catch { /* no key, no network: no suggestion */ }
  }
  return { id: node.id, tags, asked };
}

// ---- A reminder the agent thinks the input calls for. It is only ever a suggestion: the user adds it or drops it. ----
export type Suggestion = { due: number; title: string; quote: string };
export const DATEISH = /\b(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}\b|\b\d{1,2}\/\d{1,2}\b|\b\d{1,2}(st|nd|rd|th)\b|\btomorrow\b|\btonight\b|\bnext week\b/i;
const squash = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();

/** At most one, and only with a date that is written in the thing itself (the quote must be its words and must hold the date). */
export async function suggest(world: World, node: Node): Promise<Suggestion | null> {
  const text = node.title + "\n" + node.text;
  if (node.meta.due || !["email", "announcement", "scan", "file", "note"].includes(node.kind) || !DATEISH.test(text)) return null; // nothing dated: the model is not asked
  const clock = world.clock();
  const reply = await world.complete({
    system: `You read one item a student received. If it says the student must do, bring or attend something by a date written in the item, call propose once. Otherwise reply "none" and call nothing.
title: what it is, under 8 words, in the item's own words; no advice, no answers.
due: local date-time (ISO 8601, no zone) worked out from the item's date words and today's date; with no time written use 08:00.
quote: the exact words of the item that state the date.
Do not explain. With more than one date, propose only the earliest thing the student must do.
Today is ${new Date(clock).toString()}.`,
    tools: [{ name: "propose", description: "Propose one reminder.", parameters: obj({ title: S, due: S, quote: S }, ["title", "due", "quote"]) }],
    messages: [{ role: "user", text: text.slice(0, 2500) }], maxTokens: 700,
  });
  const a = reply.calls.find((c) => c.name === "propose")?.args;
  if (!a) return null;
  const due = Date.parse(str(a.due)), quote = str(a.quote).trim(), title = str(a.title).replace(/\s+/g, " ").trim().slice(0, 80);
  if (!title || !quote || !squash(text).includes(squash(quote)) || !DATEISH.test(quote)) return null;
  if (!Number.isFinite(due) || due <= clock || due > clock + 366 * 86_400_000) return null;
  return { due, title, quote: quote.slice(0, 120) };
}

export function readSuggestion(raw: string | undefined): Suggestion | null {
  try { const v = JSON.parse(raw || "null"); return v && Number.isFinite(v.due) && typeof v.title === "string" ? v : null; } catch { return null; }
}
/** The user's tap on Add: only now does a reminder exist. */
export function acceptOps(node: string, sg: Suggestion): Op[] {
  const id = `r:${node}:${sg.due}`;
  return [{ op: "add", node: { id, kind: "reminder", title: sg.title, text: "", meta: { due: String(sg.due) } } }, { op: "tag", node: id, tag: "kind/reminder" },
    { op: "link", from: id, label: "about", to: node }, { op: "set", node, field: "suggest", value: "" }];
}

/** Layer 3: the model picks among tags that already exist; a tag it invents is only ever a question. */
async function choose(world: World, s: State, node: Node): Promise<{ sure: string[]; maybe: string[] }> {
  const reply = await world.complete({
    system: `You file one new item for a student. Choose tags for it.\nExisting tags (tag count):\n${catalog(s)}\nPrefer existing tags. Answer only by calling file.`,
    tools: [{ name: "file", description: "File the item.", parameters: obj({ existing: A, new: A }, ["existing"]) }],
    messages: [{ role: "user", text: `kind: ${node.kind}\ntitle: ${node.title}\n${Object.entries(node.meta).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${node.text.slice(0, 1500)}` }],
    maxTokens: 300,
  });
  const call = reply.calls.find((c) => c.name === "file");
  const existing = list(call?.args.existing).map(tagName).filter((t) => s.byTag.has(t) && !t.startsWith("kind/") && !s.userUntagged.has(node.id + "\0" + t));
  const fresh = list(call?.args.new).map(tagName).filter((t) => t && !s.byTag.has(t));
  return { sure: existing.slice(0, 4), maybe: fresh.slice(0, 3) };
}
