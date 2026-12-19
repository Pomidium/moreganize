// Turning the state into what is drawn: cards on a board, and the graph of tags.
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { Op, State } from "../kernel/log.ts";
import { CARD, posField, type Shape } from "./agent.ts";
import { titleOf } from "../kernel/find.ts";

// Colours are given as they should look on a light canvas: Excalidraw's dark mode inverts them.
const INK = "#1e1e1e", FAINT = "#868e96", PAPER = "#f3f3f3", MARK = "#f08c00";
export type Skeleton = NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>[number];
export type Want = { key: string; sig: string; x: number; y: number; make: () => Skeleton[] };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const KIND: Record<string, string> = { scan: "SCAN", file: "FILE", email: "MAIL", assignment: "DUE", announcement: "POST", reminder: "REMIND", note: "NOTE", fact: "FACT", preference: "PREFERENCE", notebook: "NOTEBOOK", link: "LINK", template: "TEMPLATE", sticker: "STICKER", widget: "TOOL", extension: "TOOL", event: "EVENT", doc: "DOC" };

function cardLines(s: State, id: string): [string, string, string] {
  const n = s.nodes.get(id)!;
  const f = s.fields.get(id);
  const tags = [...(s.tags.get(id) ?? [])].filter((t) => !t.startsWith("kind/")).sort().map((t) => "#" + t);
  const due = Number(f?.get("due") ?? n.meta.due);
  const head = (KIND[n.kind] ?? n.kind.toUpperCase()) + (Number.isFinite(due) ? "  ·  " + when(due).toUpperCase() : "") + (f?.get("done") === "1" ? "  ·  DONE" : "");
  const asks = (f?.get("ask") ?? "").split(" ").filter(Boolean).map((t) => "#" + t + "?");
  return [clip(head, 36), clip(titleOf(s, n) || "(untitled)", 27), clip([...tags, ...asks].join("  "), 36)];
}

export function when(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + (d.getHours() || d.getMinutes() ? " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "");
}

/** A card is a box and three lines of text that move as one. Every part names its node. */
function cardParts(key: string, node: string, x: number, y: number, lines: [string, string, string], sig: string, marked: boolean, faded: boolean): Skeleton[] {
  const data = { node, sig }, group = [key];
  const line = (part: string, dy: number, text: string, size: number, family: number, color: string): Skeleton =>
    ({ type: "text", id: key + ":" + part, x: x + 14, y: y + dy, text: text || " ", fontSize: size, fontFamily: family, strokeColor: color, groupIds: group, customData: { ...data, wide: String(CARD.w - 24) }, opacity: faded ? 45 : 100 }) as Skeleton;
  return [
    { type: "rectangle", id: key, x, y, width: CARD.w, height: CARD.h, strokeColor: marked ? MARK : faded ? FAINT : INK, backgroundColor: PAPER, fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3 }, groupIds: group, customData: data } as Skeleton,
    line("k", 13, lines[0], 10, 3, FAINT),
    line("t", 34, lines[1], 16, 6, INK),
    line("g", 67, lines[2], 10, 3, marked ? MARK : FAINT),
  ];
}

/** What a board should show: one card per node placed on it, and its headings. */
export function wanted(s: State, board: string): Want[] {
  const f = posField(board);
  const out: Want[] = [];
  for (const [id, fields] of s.fields) {
    const at = fields.get(f);
    if (!at || !s.nodes.has(id)) continue;
    const [x, y] = at.split(",").map(Number);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const lines = cardLines(s, id);
    const marked = !!fields.get("ask"), faded = fields.get("done") === "1";
    const n=s.nodes.get(id)!;
    if((fields.get('desk:'+board)==='1'||n.kind==='board'&&!n.meta.notebook)&&!s.nodes.get(board)?.meta.notebook){
      const uncertain=n.meta.index&&!fields.get('title')&&!/\p{L}{3}/u.test(n.title);
      const label=uncertain?'Untitled scan':lines[1];
      const sig='surface:'+label, key='c:'+id;
      const groupIds=[key],customData={node:id,sig};
      out.push({key,sig,x,y,make:()=>[
        {type:'rectangle',id:key,x,y,width:330,height:40,roughness:0,strokeWidth:1,strokeColor:'#8294a0',backgroundColor:'#d8e4ed',fillStyle:'solid',roundness:{type:3},customData,groupIds} as Skeleton,
        {type:'text',id:key+':t',text:'⠿   '+label,x:x+12,y:y+10,fontFamily:6,fontSize:15,strokeColor:INK,customData:{...customData,wide:'304'},groupIds} as Skeleton,
      ]});
      continue;
    }
    const sig = lines.join("|") + (marked ? "?" : "") + (faded ? "-" : "");
    out.push({ key: "c:" + id, sig, x, y, make: () => cardParts("c:" + id, id, x, y, lines, sig, marked, faded) });
  }
  for (const [k, v] of s.fields.get(board) ?? []) {
    if (!k.startsWith("heading:") || !v) continue;
    const [xs, ys, ...rest] = v.split(",");
    const text = rest.join(","), x = Number(xs), y = Number(ys);
    out.push({ key: "h:" + k, sig: text, x, y, make: () => [{ type: "text", id: "h:" + k, x, y, text, fontSize: 28, fontFamily: 6, strokeColor: INK, customData: { heading: k, sig: text } } as Skeleton] });
  }
  return out;
}

/** The graph: every tag is a hub, every node sits in a column beside its first tag and is tied to all of its tags. */
export function graph(s: State, matches?: import("../kernel/learn.ts").Associations["matches"]): Skeleton[] {
  const tags = [...s.byTag.keys()].filter((t) => !t.startsWith("kind/")).sort();
  const nodes = [...s.nodes.values()].filter((n) => n.kind !== "board" && n.kind !== "extension");
  const W = 210, H = 40, ROW = 52, PER = 8;
  const members = new Map<string, string[]>();
  const tagsOf = (id: string) => [...(s.tags.get(id) ?? [])].filter((t) => !t.startsWith("kind/")).sort();
  for (const n of nodes) { const home = tagsOf(n.id)[0] ?? ""; members.set(home, [...(members.get(home) ?? []), n.id]); }
  const lines: Skeleton[] = [], shapes: Skeleton[] = [];
  const label = (id: string, x: number, y: number, w: number, t: string, size: number, family: number, data: Record<string, string>): Skeleton =>
    ({ type: "text", id, x, y: Math.round(y - size * 0.62), text: t, fontSize: size, fontFamily: family, strokeColor: INK, textAlign: "center", customData: { ...data, wide: String(w), left: String(x) } }) as Skeleton;
  const tie = (x1: number, y1: number, x2: number, y2: number, color: string, dashed = false): Skeleton =>
    ({ type: "line", x: x1, y: y1, points: [[0, 0], [x2 - x1, y2 - y1]], strokeColor: color, strokeWidth: 1, roughness: 0, strokeStyle: dashed ? "dashed" : "solid", opacity: 60 }) as Skeleton;
  const R = Math.max(230, tags.length * 90);
  const hub = new Map<string, { x: number; y: number }>();
  const place = new Map<string, { x: number; y: number }>();
  tags.forEach((t, i) => {
    const a = (2 * Math.PI * i) / tags.length - Math.PI / 2;
    const p = tags.length === 1 ? { x: 0, y: 0 } : { x: Math.round(R * 1.6 * Math.cos(a)), y: Math.round(R * Math.sin(a)) };
    hub.set(t, p);
    const side = Math.abs(Math.cos(a)) < 0.2 ? (i % 2 ? -1 : 1) : Math.sign(Math.cos(a)); // columns grow away from the middle
    (members.get(t) ?? []).forEach((id, k) => {
      const col = Math.floor(k / PER), row = k % PER, inCol = Math.min(PER, (members.get(t)!.length - col * PER));
      place.set(id, { x: p.x + side * (250 + col * (W + 24)), y: Math.round(p.y + (row - (inCol - 1) / 2) * ROW) });
    });
  });
  (members.get("") ?? []).forEach((id, k) => place.set(id, { x: ((k % 3) - 1) * (W + 24), y: Math.floor(k / 3) * ROW - 20 })); // untagged things wait in the middle
  for (const [t, p] of hub) {
    const text = clip("#" + t, 26), w = Math.max(130, text.length * 7.4 + 40);
    shapes.push({ type: "ellipse", id: "t:" + t, x: p.x - w / 2, y: p.y - 24, width: w, height: 48, strokeColor: MARK, backgroundColor: PAPER, fillStyle: "solid", strokeWidth: 1, roughness: 0, customData: { tag: t } } as Skeleton);
    shapes.push(label("t:" + t + ":l", p.x - w / 2, p.y, w, text, 12, 3, { tag: t }));
  }
  for (const n of nodes) {
    const p = place.get(n.id)!;
    const mine = tagsOf(n.id);
    for (const t of mine) lines.push(tie(p.x, p.y, hub.get(t)!.x, hub.get(t)!.y, FAINT));
    shapes.push({ type: "rectangle", id: "g:" + n.id, x: p.x - W / 2, y: p.y - H / 2, width: W, height: H, strokeColor: mine.length ? INK : MARK, backgroundColor: PAPER, fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3 }, customData: { node: n.id } } as Skeleton);
    shapes.push(label("g:" + n.id + ":l", p.x - W / 2, p.y, W, clip(titleOf(s, n) || "(untitled)", 26), 12, 6, { node: n.id }));
  }
  for (const e of s.edges) {
    const a = place.get(e.from), b = place.get(e.to);
    if (a && b) lines.push(tie(a.x, a.y, b.x, b.y, INK, true));
  }
  // One strong tentative connection per item. Explicit links remain distinct.
  const drawn = new Set<string>();
  for (const [id, candidates] of matches ?? []) {
    const match = candidates[0];
    if (!match || match.score < 75) continue;
    const a = place.get(id), b = place.get(match.id);
    const key = [id,match.id].sort().join("\0");
    if (a && b && !drawn.has(key)) {
      lines.push(tie(a.x,a.y,b.x,b.y,MARK,true));
      drawn.add(key);
    }
  }
  return [...lines, ...shapes];
}

/** Make the elements, giving text the room it was promised whatever font was loaded when it was measured. */
export function build(skeletons: Skeleton[]) {
  const made = convertToExcalidrawElements(skeletons, { regenerateIds: false });
  for (const e of made as unknown as { type: string; x: number; width: number; customData?: Record<string, string> }[]) {
    const wide = Number(e.customData?.wide);
    if (e.type !== "text" || !(wide > 0)) continue;
    e.width = wide;
    if (e.customData?.left !== undefined) e.x = Number(e.customData.left);
  }
  return made;
}

/** A template or sticker, drawn onto a board as ink (so it syncs, can be drawn over, and is undone with the request that placed it). */
export function stampOps(board: string, shapes: Shape[], at: { x: number; y: number }, locked: boolean): Op[] {
  if (!shapes.length) return [];
  const x0 = Math.min(...shapes.map((s) => Math.min(s.x, s.x + s.w))), x1 = Math.max(...shapes.map((s) => Math.max(s.x, s.x + s.w)));
  const y0 = Math.min(...shapes.map((s) => Math.min(s.y, s.y + s.h))), y1 = Math.max(...shapes.map((s) => Math.max(s.y, s.y + s.h)));
  const dx = Math.round(at.x - (x0 + x1) / 2), dy = Math.round(at.y - (y0 + y1) / 2);
  const group = "stamp" + Math.random().toString(36).slice(2, 9);
  const base = { strokeColor: INK, backgroundColor: "transparent", strokeWidth: 1, roughness: 0, locked, groupIds: locked ? [] : [group] };
  const skeletons = shapes.map((s): Skeleton => {
    const x = s.x + dx, y = s.y + dy;
    if (s.type === "text") return { type: "text", x, y, text: s.text ?? "", fontSize: s.size ?? 20, fontFamily: 6, ...base } as Skeleton;
    if (s.type === "line" || s.type === "arrow") return { type: s.type, x, y, points: [[0, 0], [s.w, s.h]], ...base } as Skeleton;
    return { type: s.type === "rect" ? "rectangle" : s.type, x, y, width: Math.abs(s.w), height: Math.abs(s.h), ...base, ...(s.text ? { label: { text: s.text, fontSize: s.size ?? 16, fontFamily: 6, strokeColor: INK } } : {}) } as Skeleton;
  });
  const made = convertToExcalidrawElements(skeletons) as unknown as { id: string; locked: boolean }[];
  for (const e of made) e.locked = locked; // labels inside shapes too
  return made.map((e): Op => ({ op: "set", node: board, field: "ink:" + e.id, value: JSON.stringify(e) }));
}
