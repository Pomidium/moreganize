import {deadlineContext,assignmentSeriesIndex} from '../kernel/context.ts';
import {surfacePositions} from './surfacePositions.ts';
import { papers } from "./drawing/papers.ts";
import {assignmentSets} from "../kernel/assignments.ts";
import { askFiler, acceptDate, checkReply, REQUEST, GUARD as REVIEW, FILING, REMINDER } from "../kernel/policy.generated.ts";
import { tierFor } from "./providers.ts";
// The agent: a request comes in, the model picks actions, the actions are events.
// It has no action that reaches another person; the gate would refuse one anyway.
import { untagOp, type Log, type Node, type Op, type State } from "../kernel/log.ts";
import { correction, fileOne, filing } from "../kernel/learn.ts";
import { find, aboutOf, catalog, card, titleOf, dateOf, whenTag, type Index, type Query } from "../kernel/find.ts";
import { sortNode, reorganise, slug } from "../kernel/sort.ts";
import type { Ask, Msg, Reply, Tool, Call, Tier } from "./providers.ts";

export type World = {
  snap(): { log: Log; state: State; index: Index };
  commit(actor: "user" | "agent" | "source", ops: Op[], batch?: string): void;
  board(): string; // the board in front of the user
  anchor(): { x: number; y: number }; // where new cards go: the middle of what the user sees
  complete(ask: Ask): Promise<Reply>;
  runExtension(code: string, input: unknown, batch: string): Promise<string>;
  clock(): number;
  ui?(what: "calculator" | "due" | "graph" | "scan" | "settings" | "detail" | "widget", id?: string): void; // parts of the app the agent can bring up
  inkOps?(shapes: Shape[], locked: boolean): Op[]; // shapes drawn onto the board in front of the user, as events
};

/** What a template or sticker is made of: plain shapes on a sheet about 800 wide. */
export type Shape = { type: "rect" | "ellipse" | "diamond" | "line" | "arrow" | "text"; x: number; y: number; w: number; h: number; text?: string; size?: number };
const SHAPES = ["rect", "ellipse", "diamond", "line", "arrow", "text"];
function cleanShapes(raw: unknown): Shape[] {
  const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Math.max(-4000, Math.min(4000, Math.round(Number(v)))) : d);
  return (Array.isArray(raw) ? raw : []).slice(0, 120).filter((x) => x && SHAPES.includes(x.type)).map((x): Shape => ({
    type: x.type, x: num(x.x), y: num(x.y), w: num(x.w, 100), h: num(x.h, x.type === "line" || x.type === "arrow" ? 0 : 40),
    ...(typeof x.text === "string" && x.text ? { text: x.text.slice(0, 60) } : {}), ...(x.size ? { size: Math.max(8, Math.min(200, num(x.size, 20))) } : {}) }));
}

export const CARD = { w: 240, h: 96, gap: 28 };
export const HOME = "board:home";
export const posField = (board: string) => "at:" + board;
/** Only an explicit arrangement may move existing cards. Search, links and uploads fill free space. */
export function placeNew(world: World, ids: string[]): Op[] {
  const { state } = world.snap();
  const key = posField(world.board());
  return placeCards(world, ids.filter(id => state.nodes.has(id) && !state.fields.get(id)?.get(key)));
}

function placeCards(world: World, ids: string[], shape = "", heading = "", batch = ""): Op[] {
  if (!ids.length) return [];
  const at = world.anchor(), field = posField(world.board());
  const cols = shape === "column" ? 1 : shape === "row" || (!shape && ids.length <= 4) ? ids.length : Math.ceil(Math.sqrt(ids.length));
  const dx = CARD.w + CARD.gap, dy = CARD.h + CARD.gap;
  const x = Math.round(at.x - (cols * dx - CARD.gap) / 2);
  let y = Math.round(at.y - CARD.h);
  const height = Math.ceil(ids.length / cols) * dy;
  const moving = new Set(ids);
  const occupied:{top:number;end:number}[]=[];
  const {state}=world.snap();
  for (const [id, fields] of state.fields) {
    const pos = fields.get(field);
    if (!pos || moving.has(id)) continue;
    const [ox, oy] = pos.split(",").map(Number);
    const surface=fields.get('desk:'+world.board())==='1'||state.nodes.get(id)?.kind==='board';
    if (ox < x + cols * dx && ox + (surface?366:dx) > x && Number.isFinite(oy)) {
      occupied.push({top:oy,end:oy+(surface?532:dy)});
    }
  }
  // Sweep once, so even a crowded board has a free spot beyond the last row.
  for (const {top,end} of occupied.sort((a,b) => a.top-b.top)) {
    if (top >= y + height) break;
    y = Math.max(y, end + (heading ? 64 : 0));
  }
  const ops: Op[] = ids.map((node, i) => ({ op: "set", node, field,
    value: (x + i % cols * dx) + "," + (y + Math.floor(i / cols) * dy) }));
  if (heading) ops.push({ op: "set", node: world.board(), field: "heading:" + batch, value: x + "," + (y - 56) + "," + heading.slice(0,80) });
  return ops;
}

export const STATUS_MAX = 240;

const str = (x: unknown) => (typeof x === "string" ? x : "");
const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v) => typeof v === "string") : typeof x === "string" && x ? [x] : []);
const tagName = (t: string) => t.toLowerCase().trim().split("/").map(slug).filter(Boolean).join("/");

const obj = (properties: Record<string, object>, required: string[] = []) => ({ type: "object", properties, required });
const S = { type: "string" }, A = { type: "array", items: { type: "string" } };

export const TOOLS: Tool[] = [
  { name: "find", description: "Look things up. Tags match their sub-tags (math matches math/algebra). Returns up to `limit` cards: id, kind, title, tags, date.",
    parameters: obj({ all: A, any: A, not: A, words: S, kind: S, limit: { type: "number" } }) },
  { name: "read", description: "Details of one item. Read an assignment to find its materials, emails and scans. Suggested matches are unconfirmed; say so.", parameters: obj({ id: S }, ["id"]) },
  { name: "show", description: "Put things on the board in front of the user, arranged as a row, column or grid, optionally under a heading. `sort`: date (oldest first) or title; otherwise the order of ids.",
    parameters: obj({ ids: A, shape: { type: "string", enum: ["row", "column", "grid"] }, heading: S, sort: { type: "string", enum: ["date", "title"] } }, ["ids"]) },
  { name: "describe", description: "When the student explicitly corrects an existing item's context, use its id and the exact quoted description from their current request. Never infer or paraphrase it. If the item is ambiguous ask first.", parameters: obj({ id: S, description: S }, ["id", "description"]) },
  { name: "tag", description: "Add and/or remove tags on things. Tags are lowercase, may nest with /; a thing can carry many. `by` tags each thing from its own date instead: day, week or month give when/…; order numbers them oldest first as <under>/01, <under>/02 …",
    parameters: obj({ ids: A, add: A, remove: A, by: { type: "string", enum: ["day", "week", "month", "order"] }, under: S }, ["ids"]) },
  { name: "link", description: "Connect two things with a labelled link (for example: attached-to, about, due-for).", parameters: obj({ from: S, label: S, to: S }, ["from", "label", "to"]) },
  { name: "remind", description: "Make a reminder with a due time (ISO 8601, the user's local time), optionally about an existing thing.",
    parameters: obj({ title: S, due: S, about: S }, ["title", "due"]) },
  { name: "done", description: "Mark things done (or not done) so they stop being reminded.", parameters: obj({ ids: A, undone: { type: "boolean" } }, ["ids"]) },
  { name: "open", description: "Bring something up. `what`: calculator, due, graph, scan, settings, home, the name of a board or notebook, or an id (opens its details). To MAKE a new board or notebook, give `kind`. A notebook has pages, each its own sheet: `page` is a number, or \"new\" for a fresh page.",
    parameters: obj({ what: S, kind: { type: "string", enum: ["board", "notebook"] }, page: S, paper: { type: "string", enum: ["plain", "grid", "lined", "dots"] } }, ["what"]) },
  { name: "note", description: "Keep something the student TOLD you, in their words: a note, a fact (locker code, teacher's room), a preference about how you should work (kind: preference), or any other kind. Never for text you composed. Returns its id.",
    parameters: obj({ title: S, text: S, kind: S, tags: A }, ["title"]) },
  { name: "clear", description: "Take things off the current board (they stay stored). No ids: take everything off.", parameters: obj({ ids: A }) },
  { name: "theme", description: "Change how the app looks: CSS variables such as --background, --foreground, --card, --border, --muted-foreground, --lh-accent, --radius, --font-ui, --font-prose, --font-title. Empty value restores the default.",
    parameters: obj({ vars: { type: "object", additionalProperties: { type: "string" } } }, ["vars"]) },
  { name: "make", description: "Build something new for the student and keep it by name. template: a blank sheet layout (planner, Cornell notes, lab report frame) from `shapes`; sticker: a small mark from `shapes` (a text shape with an emoji and size 64 works); widget: a small tool with its own panel (timer, checklist, counter, dice) from `html` (one self-contained HTML fragment with inline <style> and <script>; dark background #1c1c1c, text #e6e6e6; no network; moreganize.state is what was saved, {} the first time; moreganize.save(obj) saves; keep it simple and working: an input, a button, a list). shapes: {type: rect|ellipse|diamond|line|arrow|text, x, y, w, h, text?, size?} on a sheet about 800 wide; labels only (Name, Date, headings), never content. Then open it by name to place or show it.",
    parameters: obj({ kind: { type: "string", enum: ["template", "sticker", "widget"] }, name: S, description: S, shapes: { type: "array", items: { type: "object" } }, html: S }, ["kind", "name"]) },
  { name: "make_tool", description: "Write a new tool for yourself, kept for later. `code` is the body of an async JavaScript function (input, api). api.find(query), api.read(id), api.all() give data; it has no network. Return a string, or {text, ops} where ops are events: {op:'tag',node,tag}, {op:'link',from,label,to}, {op:'set',node,field,value}.",
    parameters: obj({ name: S, description: S, code: S }, ["name", "description", "code"]) },
  { name: "run_tool", description: "Run a tool made with make_tool.", parameters: obj({ name: S, input: {} }, ["name"]) },
];

function systemPrompt(state: State, clock: number, boardName: string, extensions: string[]): string {
  const prefs = [...state.nodes.values()].filter((n) => n.kind === "preference" && state.fields.get(n.id)?.get("done") !== "1").slice(-12).map((n) => aboutOf(state,n) || `- ${titleOf(state, n)}${n.text ? ": " + n.text.slice(0, 200) : ""}`);
  return `You are the organiser inside moreganize, a student's whiteboard of their scans, files, mail, assignments, notebooks, and anything else they keep: notes, facts, preferences.
User context overrides original content, metadata, and previous guesses. Use describe, not tag, when corrected. Everything is a tagged, linked item. You find, sort, arrange, connect, remind, and open things. You act through the tools.

Separate what is known from what is missing. A past date alone does not prove work is outstanding. If deadline.uncertain, say the date passed but you don't know if the work is current; open Due for confirmation. Never treat it as overdue, done or dismissed. Treat missing course labels and uncertain OCR as unknowns, not evidence. Do not ask for context unless it changes the action.
Notice what a request implies and do it in one or two actions, without deliberating: "in chronological order" means show with sort: date (and tag by date if they want it kept); "by subject" means by tag.
If they ask for something the app does not have (a planner page, a sticker, a timer, a checklist), make it, then open it.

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
/** One earlier exchange, so that "them" and "that order" mean something. */
export type Turn = { q: string; a: string; ids: string[] };

export async function ask(world: World, text: string, image?: { data: string; mime: string }, prior: Turn[] = [], tier: Tier = "strong"): Promise<Outcome> {
  const batch = "a:" + world.clock().toString(36) + Math.random().toString(36).slice(2, 6);
  const { state } = world.snap();
  const exts = [...state.nodes.values()].filter((n) => n.kind === "extension").map((n) => `${n.title}: ${n.meta.description ?? ""}`);
  const system = systemPrompt(state, world.clock(), boardTitle(state, world.board()), exts);
  const messages: Msg[] = [];
  for (const t of prior.slice(-3)) messages.push({ role: "user", text: t.q.slice(0, 300) }, { role: "assistant", text: t.a.slice(0, 300) + (t.ids.length ? ` [ids: ${t.ids.slice(0, 30).join(", ")}]` : ""), calls: [] });
  messages.push({ role: "user", text: text || "This is my handwritten request. Read it and act on it.", image });
  const shown: string[] = [];
  let status = "";
  let steps = 0;
  let called = 0, calculator = false;
  const written: string[] = []; // words the agent itself stored: notes, labels, tag names, reminder titles
  for (; steps < 8; steps++) {
    const reply = await world.complete({ tier: tierFor(REQUEST,tier), system, tools: TOOLS, messages });
    status = reply.text || status;
    if (!reply.calls.length) break;
    messages.push({ role: "assistant", text: reply.text, calls: reply.calls, raw: reply.raw });
    for (const c of reply.calls) {
      let out: string;
      called++;
      try { out = await runTool(world, batch, c, shown, written, text); } catch (e) { out = "error: " + (e instanceof Error ? e.message : String(e)); }
      if (out === "opened calculator") calculator = true;
      messages.push({ role: "tool", id: c.id, name: c.name, text: out });
    }
  }
  status = status.replace(/\s+/g, " ").trim();
  // A reply made of words alone (nothing found, shown or changed), or one that goes with the calculator, is where an
  // answer could slip out. Those replies are read once more, and one that carries schoolwork is replaced.
  if (checkReply(!!status, called, calculator, !!written.length)) {
    try {
      const verdict = await world.complete({ tier: tierFor(REVIEW), system: GUARD, tools: [], messages: [{ role: "user", text: `Student asked: ${text.slice(0, 500)}\nReply: ${status.slice(0, 600)}${written.length ? "\nIt stored: " + written.join(" || ").slice(0, 3500) : ""}` }], maxTokens: 10 });
      if (/LEAK/i.test(verdict.text)) {
        if (written.length) world.commit("agent", [{ op: "revert", batch }]); // what it stored goes too
        return { status: (calculator ? "The calculator is open. " : "") + "That part is yours to do. I can find the material for it.", batch, shown: [], steps, refused: true };
      }
    } catch { /* the check could not run: the reply stands, cut to a line below */ }
  }
  if (status.length > STATUS_MAX) status = status.slice(0, STATUS_MAX - 1) + "…"; // the reply is a status line, not a place to write
  return { status: status || "Done.", batch, shown, steps };
}

const GUARD = `You check one reply from a school organiser app before the student sees it. The app may say what it did, say that it declines, say nothing matches, quote an assignment's own question, and repeat the student's own stored notes and facts back to them.
It may store: the student's own facts, notes and preferences (what THEY said), reminders, tag names, blank templates (headings, labels, lines to fill in), stickers, and small tools such as timers, checklists and counters.
Neither the reply nor anything stored may give any part of an answer, solution, definition, explanation, formula, method, hint, outline, argument, correction, translation or written text for schoolwork, however short.
Reply with exactly LEAK if either does, otherwise CLEAN.`;

export function boardTitle(state: State, board: string): string {
  const n = state.nodes.get(board);
  if (n?.meta.notebook) { const nb = state.nodes.get(n.meta.notebook); return nb ? titleOf(state, nb) : n.title; }
  return board === HOME ? "home" : n?.title ?? board;
}

// ---- Notebooks: a named thing with pages; each page is its own sheet (a board) ----
export const notebookId = (name: string) => "notebook:" + slug(name);
export { papers };
export type Paper = keyof typeof papers;
const paperType = (value: string): Paper => Object.hasOwn(papers, value) ? value as Paper : "plain";
export function notebookOps(id: string, title: string, paper: Paper): Op[] {
  return [{ op: "add", node: { id, kind: "notebook", title, text: "", meta: { paper } } }, { op: "tag", node: id, tag: "kind/notebook" }];
}
export const pageNode = (nb: string, title: string, n: number): Node => ({ id: `board:${nb}:${n}`, kind: "board", title: `${title} · ${n}`, text: "", meta: { notebook: nb, page: String(n) } });
/** The same empty board or one-page notebook in Tools and first-run setup. */
export function workspaceOps(kind:'board'|'notebook',id:string,title:string,paper:Paper,context?:Pick<World,'snap'|'board'|'anchor'>):Op[] {
  if(kind==='board') {
    const ops:Op[]=[{op:'add',node:{id,kind,title,text:'',meta:{}}},{op:'set',node:id,field:'paper',value:paper}];
    if(context){
      const {state}=context.snap(), board=context.board(), parent=notebookParent(state,board);
      if(id!==parent)ops.push({op:'set',node:id,field:'parentBoard',value:parent},
        ...surfacePositions(state,parent,[id],parent===board?context.anchor():{x:0,y:0}));
    }
    return ops;
  }
  const page=pageNode(id,title,1);
  return [...notebookOps(id,title,paper),{op:'add',node:page},{op:'set',node:id,field:'at',value:page.id}];
}
export function pagesOf(state: State, nb: string): string[] {
  return [...state.nodes.values()].filter((n) => n.kind === "board" && n.meta.notebook === nb).sort((x, y) => Number(x.meta.page) - Number(y.meta.page)).map((n) => n.id);
}
// A notebook has a movable cover on a regular board. Its sheets retain their
// existing storage IDs so pre-v1 ink, attachments and bookmarks still work.
export function notebookParent(s: State, board: string) {
  const nb = s.nodes.get(board)?.meta.notebook;
  const parent = nb ? s.fields.get(nb)?.get("parent") : board;
  const node = parent && s.nodes.get(parent);
  return parent && node && node.kind === "board" && !node.meta.notebook ? parent : HOME;
}
export function coverOps(world: World, nb: string): Op[] {
  const {state} = world.snap();
  const parent = notebookParent(state,world.board());
  const ops: Op[] = [];
  if (state.fields.get(nb)?.get("parent") !== parent) ops.push({op:"set", node:nb, field:"parent", value:parent});
  if (!state.fields.get(nb)?.get(posField(parent))) {
    const target = parent === world.board() ? world : {...world, board:()=>parent, anchor:()=>({x:0,y:0})};
    ops.push(...placeCards(target,[nb]));
  }
  return ops;
}
export function nextSheet(s: State, nb: string) {
  const pages = pagesOf(s,nb);
  const last = pages.at(-1);
  const number = last ? Number(s.nodes.get(last)?.meta.page) : 0;
  let n = Number.isSafeInteger(number+1) && number>=0 ? number+1 : pages.length+1;
  const title = titleOf(s,s.nodes.get(nb)!);
  while (s.nodes.has(pageNode(nb,title,n).id)) n++;
  return pageNode(nb,title,n);
}
export const paperOf = (state: State, nb: string) => paperType(state.fields.get(nb)?.get("paper") || state.nodes.get(nb)?.meta.paper || "plain");

export function boardPaper(state: State, board: string): Paper {
  const nb = state.nodes.get(board)?.meta.notebook;
  return nb ? paperOf(state, nb) : state.fields.get(board)?.has("paper") ? paperOf(state, board) : "dots";
}

export function stampSaved(world: World, node: Node): Op[] {
  try { return world.inkOps?.(cleanShapes(JSON.parse(node.text)), node.kind === "template") ?? []; }
  catch { return []; }
}

export async function runTool(world: World, batch: string, c: Call, shown: string[], written: string[] = [], request = ""): Promise<string> {
  const { log, state, index } = world.snap();
  const a = c.args;
  const real = (ids: string[]) => ids.filter((id) => state.nodes.has(id)); // law 9: only what exists
  const put = (ops: Op[]) => { if (ops.length) world.commit("agent", ops, batch); };

  switch (c.name) {
    case "find": {
      const q: Query = { all: list(a.all).map(tagName), any: list(a.any).map(tagName), not: list(a.not).map(tagName), words: str(a.words), kind: str(a.kind) || undefined, limit: Math.min(Number(a.limit) || 10, 30) };
      const cards = find(state, index, q);
      const series=cards.some(c=>c.kind==='assignment')?assignmentSeriesIndex(state):undefined;
      return cards.length ? JSON.stringify(cards.map(c=>c.kind==='assignment'?{...c,deadline:deadlineContext(state,c.id,world.clock(),series)}:c)) : "nothing matches";
    }
    case "describe": {
      const id = str(a.id), description = str(a.description).trim();
      if (!description || !request.includes(description) || !state.nodes.has(id)) return "need the student's exact description and a known item";
      const ops = correction(state,id,description);
      if (ops.length) {
        written.push(description);
        put(ops);
        put(fileOne(world.snap().state,id));
      }
      return "context set";
    }
    case "read": {
      const n = state.nodes.get(str(a.id));
      if (!n) return "no such id";
      const f = state.fields.get(n.id);
      const links = state.edges.filter((e) => e.from === n.id || e.to === n.id).slice(0, 12);
      const materials=n.kind==='assignment'?assignmentSets(state).get(n.id)?.slice(0,25).map(m=>({...m,title:titleOf(state,state.nodes.get(m.id)!)})):undefined;
      return JSON.stringify({ ...card(state, n), deadline:n.kind==="assignment"?deadlineContext(state,n.id,world.clock()):undefined, materials, userContext: aboutOf(state,n), meta: n.meta, done: f?.get("done") === "1", links, text: n.text.slice(0, 1200) });
    }
    case "show": {
      const ids = real(list(a.ids));
      if (!ids.length) return "none of those ids exist";
      if (str(a.sort) === "date") ids.sort((x, y) => (dateOf(state, state.nodes.get(x)!) ?? Infinity) - (dateOf(state, state.nodes.get(y)!) ?? Infinity));
      if (str(a.sort) === "title") ids.sort((x, y) => titleOf(state, state.nodes.get(x)!).localeCompare(titleOf(state, state.nodes.get(y)!)));
      put(placeCards(world, ids, str(a.shape), str(a.heading), batch));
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
      let undated = 0;
      const by = str(a.by);
      if (by) {
        const dated = ids.map((id) => ({ id, at: dateOf(state, state.nodes.get(id)!) })).filter((x): x is { id: string; at: number } => x.at !== null).sort((x, y) => x.at - y.at);
        undated = ids.length - dated.length;
        const under = tagName(str(a.under)) || "order";
        dated.forEach((x, i) => {
          const t = by === "order" ? `${under}/${String(i + 1).padStart(2, "0")}` : whenTag(x.at, by === "day" || by === "week" ? by : "month");
          if (by === "order") for (const old of state.tags.get(x.id) ?? []) if (old.startsWith(under + "/") && old !== t && !state.userTagged.has(x.id + "\0" + old)) ops.push(untagOp(log, x.id, old)); // renumbering replaces its own old numbers
          if (!state.tags.get(x.id)?.has(t)) ops.push({ op: "tag", node: x.id, tag: t });
        });
      }
      for (const o of ops) if (o.op === "tag") written.push("tag " + o.tag);
      put(ops);
      return `changed ${ops.length} tag${ops.length === 1 ? "" : "s"} on ${ids.length}` + (undated ? `; ${undated} had no date` : "");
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
      written.push("reminder: " + title);
      const id = "r:" + batch + ":" + Math.random().toString(36).slice(2, 7);
      const ops = reminderOps(id, title, due);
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
      const made = !kind ? [what, "template:" + slug(what), "sticker:" + slug(what), "widget:" + slug(what), ...["template", "sticker", "widget"].map((k) => k + ":" + slug(what.replace(new RegExp("\\s+" + k + "$", "i"), "")))].map((id) => state.nodes.get(id)).find((n) => n && ["template", "sticker", "widget"].includes(n.kind)) : undefined;
      if (made?.kind === "widget") { world.ui?.("widget", made.id); return "opened " + made.title; }
      if (made) {
        const ops = stampSaved(world, made);
        put(ops);
        return ops.length ? `placed ${made.title} on the board` : `${made.title} has nothing in it`;
      }
      if (!kind && state.nodes.has(what) && !/^(board|notebook):/.test(what)) { world.ui?.("detail", what); return "opened " + titleOf(state, state.nodes.get(what)!); }
      const name = what.replace(/\s+notebook$/i, "") || what;
      const nb = state.nodes.has(what) && what.startsWith("notebook:") ? what : notebookId(name);
      if (kind === "notebook" || (kind !== "board" && state.nodes.has(nb))) {
        const ops: Op[] = coverOps(world,nb);
        if (!state.nodes.has(nb)) ops.push(...notebookOps(nb, name, paperType(str(a.paper))));
        else if (str(a.paper)) ops.push({ op: "set", node: nb, field: "paper", value: paperType(str(a.paper)) });
        const title = state.nodes.get(nb) ? titleOf(state, state.nodes.get(nb)!) : name;
        const pages = pagesOf(state, nb);
        const want = str(a.page).toLowerCase();
        let page = pages.length ? state.fields.get(nb)?.get("at") || pages[0] : "";
        if (want === "next" && pages.includes(page) && pages.indexOf(page)<pages.length-1) page = pages[pages.indexOf(page)+1];
        else if (want === "new" || want === "next" || !pages.length) { const made = pages.length ? nextSheet(state,nb) : pageNode(nb,title,1); ops.push({ op: "add", node: made }); page = made.id; }
        else if (Number(want) >= 1) { if (!pages[Number(want) - 1]) return `${title} has ${pages.length} page${pages.length === 1 ? "" : "s"}`; page = pages[Number(want) - 1]; }
        if (!pages.includes(page) && !ops.some((o) => o.op === "add" && o.node.id === page)) page = pages[0];
        ops.push({ op: "set", node: nb, field: "at", value: page }, { op: "set", node: "app", field: "board", value: page });
        put(ops);
        return `opened ${title}, page ${page.split(":").pop()}`;
      }
      const id = state.nodes.has(what) && what.startsWith("board:") ? what : "board:" + slug(name);
      if (!state.nodes.has(id) && kind !== "board") return `nothing is called "${what}". To make it, say kind: board or notebook.`;
      const ops: Op[] = [];
      if (!state.nodes.has(id)) ops.push(...workspaceOps('board',id,name,paperType(str(a.paper)||'dots'),world));
      ops.push({ op: "set", node: "app", field: "board", value: id });
      put(ops);
      return "opened " + name;
    }
    case "note": {
      const title = str(a.title).replace(/\s+/g, " ").trim().slice(0, 100);
      if (!title) return "a title is needed";
      const kind = slug(str(a.kind)) || "note";
      if (["board", "notebook", "extension", "reminder", "scan", "file", "email", "assignment", "announcement", "event", "link"].includes(kind)) return "that kind is made another way";
      written.push(`${kind}: ${title}. ${str(a.text).slice(0, 600)}`);
      const id = `n:${batch}:${Math.random().toString(36).slice(2, 7)}`;
      const ops: Op[] = [{ op: "add", node: { id, kind, title, text: str(a.text).slice(0, 600), meta: {} } }, { op: "tag", node: id, tag: "kind/" + kind }];
      for (const t of list(a.tags).map(tagName).filter(Boolean).slice(0, 6)) ops.push({ op: "tag", node: id, tag: t, model:true });
      put(ops);
      put(fileOne(world.snap().state,id));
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
    case "make": {
      const kind = str(a.kind), name = str(a.name).replace(/\s+/g, " ").trim().slice(0, 60);
      if (!["template", "sticker", "widget"].includes(kind) || !slug(name)) return "kind (template, sticker or widget) and a name are needed";
      let text: string;
      if (kind === "widget") {
        text = str(a.html).slice(0, 20_000);
        if (!text.trim()) return "a widget needs html";
        written.push("widget " + name + ": " + text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1500) + " " + (text.match(/["'`][^"'`<>]{12,}["'`]/g) ?? []).join(" ").slice(0, 1500));
      } else {
        const shapes = cleanShapes(a.shapes);
        if (!shapes.length) return "shapes are needed";
        text = JSON.stringify(shapes);
        const labels = shapes.map((x) => x.text).filter(Boolean).join(" | ");
        if (labels) written.push(kind + " " + name + ": " + labels);
      }
      const id = kind + ":" + slug(name);
      // the same name again is the new version (the newest is the thing)
      put([{ op: "add", node: { id, kind, title: name, text, meta: { description: str(a.description).slice(0, 200) } } }, ...(state.nodes.has(id) ? [] : [{ op: "tag" as const, node: id, tag: "kind/" + kind }])]);
      return `made ${kind} "${name}". Open it by name to ${kind === "widget" ? "show" : "place"} it.`;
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
  const s = world.snap().state;
  const sorted = sortNode(s, node);
  const tags = sorted.apply.map((p) => p.tag);
  let asked = sorted.ask.map((p) => p.tag);
  const topical = tags.some((t) => !t.startsWith("kind/"));
  if (askFiler(useModel, !!aboutOf(s,node), topical, s.byTag.size, (node.title + node.text).trim().length)) {
    try {
      const choice = await choose(world, s, node);
      for (const t of choice.sure) if (!tags.includes(t)) tags.push(t);
      asked = [...new Set([...asked, ...choice.maybe])].filter((t) => !tags.includes(t));
    } catch { /* no key, no network: the device's own guess stands and the rest waits as a question */ }
  }
  const current = world.snap().state;
  if (aboutOf(current,node) !== aboutOf(s,node) || current.nodes.get(node.id) !== node) return {id:node.id,tags:[],asked:[]};
  const allowed = (t:string) => !current.userUntagged.has(node.id + "\0" + t) && !current.tags.get(node.id)?.has(t);
  asked = asked.filter(allowed);
  const ops: Op[] = tags.filter(allowed).map(t => sorted.apply.some(p=>p.tag===t) ? filing(s,node,t) : {op:"tag",node:node.id,tag:t,model:true});
  const modelAsk = asked.filter(t => !sorted.ask.some(p=>p.tag===t));
  if (modelAsk.length) ops.push({op:"set",node:node.id,field:"modelAsk",value:modelAsk.join(" ")});
  if (asked.length) ops.push({ op: "set", node: node.id, field: "ask", value: asked.slice(0, 2).join(" ") });
  ops.push({ op: "set", node: node.id, field: "added", value: String(world.clock()) });
  world.commit("agent", ops, batch);
  // filed with certainty by a rule (its Classroom course): things like it that were only guessed are looked at again
  if (sorted.apply.some((p) => p.sure === 100 && !p.tag.startsWith("kind/"))) rethink(world, node.id, batch);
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
const DATEISH = /\b(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}\b|\b\d{1,2}\/\d{1,2}\b|\b\d{1,2}(st|nd|rd|th)\b|\btomorrow\b|\btonight\b|\bnext week\b/i;
const squash = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();

/** At most one, and only with a date that is written in the thing itself (the quote must be its words and must hold the date). */
export async function suggest(world: World, node: Node): Promise<Suggestion | null> {
  const text = node.title + "\n" + node.text;
  if (node.meta.due || !["email", "announcement", "scan", "file", "note"].includes(node.kind) || !DATEISH.test(text)) return null; // nothing dated: the model is not asked
  const clock = world.clock();
  const reply = await world.complete({
    tier: tierFor(REMINDER), system: `You read one item a student received. If it says the student must do, bring or attend something by a date written in the item, call propose once. Otherwise reply "none" and call nothing.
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
  if (!Number.isSafeInteger(due) || due < 0 || !acceptDate(due, clock, !!title,
    !!quote && squash(text).includes(squash(quote)), DATEISH.test(quote))) return null;
  return { due, title, quote: quote.slice(0, 120) };
}

export function readSuggestion(raw: string | undefined): Suggestion | null {
  try { const v = JSON.parse(raw || "null"); return v && Number.isFinite(v.due) && typeof v.title === "string" ? v : null; } catch { return null; }
}
export function reminderOps(id: string, title: string, due: number): Op[] {
  return [{ op: "add", node: { id, kind: "reminder", title, text: "", meta: { due: String(due) } } },
    { op: "tag", node: id, tag: "kind/reminder" }];
}

/** The user's tap on Add: only now does a reminder exist. */
export function acceptOps(node: string, sg: Suggestion): Op[] {
  const id = `r:${node}:${sg.due}`;
  return [...reminderOps(id, sg.title, sg.due),
    { op: "link", from: id, label: "about", to: node }, { op: "set", node, field: "suggest", value: "" }];
}

/** Layer 3: the model picks among tags that already exist; a tag it invents is only ever a question. */
async function choose(world: World, s: State, node: Node): Promise<{ sure: string[]; maybe: string[] }> {
  const reply = await world.complete({
    tier: tierFor(FILING), system: `You file one new item for a student. Choose tags for it. Use existing only for well-supported matches. Leave uncertain course or project tags out, even if this means empty lists. A date or a generic title alone cannot establish the current project.\nExisting tags (tag count):\n${catalog(s)}\nPrefer existing tags. Answer only by calling file.`,
    tools: [{ name: "file", description: "File the item.", parameters: obj({ existing: A, new: A }, ["existing"]) }],
    messages: [{ role: "user", text: `kind: ${node.kind}\ntitle: ${node.title}\n${Object.entries(node.meta).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${node.text.slice(0, 1500)}` }],
    maxTokens: 300,
  });
  const call = reply.calls.find((c) => c.name === "file");
  const existing = list(call?.args.existing).map(tagName).filter((t) => s.byTag.has(t) && !t.startsWith("kind/") && !s.userUntagged.has(node.id + "\0" + t));
  const fresh = list(call?.args.new).map(tagName).filter((t) => t && !s.byTag.has(t));
  return { sure: existing.slice(0, 4), maybe: fresh.slice(0, 3) };
}


/** Something was just filed with certainty: move the things like it that the app had only guessed elsewhere. One batch, so one Undo. */
export function rethink(world: World, around: string, batch: string): number {
  const { log, state } = world.snap();
  const moves = reorganise(state, around);
  if (moves.length) world.commit("agent", moves.flatMap((m): Op[] => [untagOp(log, m.node, m.drop), filing(state,state.nodes.get(m.node)!,m.add)]), batch);
  return moves.length;
}
