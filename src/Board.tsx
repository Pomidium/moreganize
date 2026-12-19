import {BoardPortals} from './BoardPortals.tsx';
import {PaperDesk,type PaperDeskProps} from './PaperDesk.tsx';
import {surfaceView} from './surfacePositions.ts';
import {editedPage,writingStarted} from "./autoInk.ts";
// The whiteboard. Cards are drawn from the state and their moves are written back as events.
// Ink is events too: each stroke or shape is a field `ink:<its id>` on the board, so drawings sync and merge like everything else.
import { useLayoutEffect, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Excalidraw, exportToBlob, CaptureUpdateAction, MainMenu } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import type { State, Node as BoardNode } from "../kernel/log.ts";
import { NotebookCover } from "./NotebookCover.tsx";
import { CARD, posField } from "./agent.ts";
import { wanted, graph, build } from "./cards.ts";
import { now, commit, getBlob, putBlob, keepBlob, hasPendingBlob, dropBlob } from "./store.ts";
import { setAnchor } from "./world.ts";
import { attachDrawing, dots, drawingDefaults, drawingUI } from "./drawing/index.ts";
import "./drawing/paper.css";

type El = { id: string; type: string; x: number; y: number; isDeleted?: boolean; containerId?: string | null; customData?: Record<string, string>; version?: number; versionNonce?: number; index?: string; fileId?: string };
type CardEl = El & { width: number; height: number; angle: number };
type CoverAppState = {
  scrollX: number;
  scrollY: number;
  zoom: { value: number };
  activeTool: { type: string };
  newElement?: { type: string } | null;
  selectedElementIds?: Record<string, boolean>;
};
type CoverCache = {
  selectable?: boolean;
  scrollX: number;
  scrollY: number;
  zoom: number;
  worldEl: HTMLElement | null;
  stageEl: HTMLElement | null;
  bookX: string;
  bookY: string;
  cardIdx: Map<string, number>;
  coverState: WeakMap<HTMLElement, { hidden: boolean; x: number; y: number; w: number; h: number; a: number }>;
};
const sigOf = (e: El) => `${e.version}:${e.versionNonce}`;
const INK = "ink:";
/** What a stroke or shape is, leaving out what Excalidraw renumbers by itself (its place in the stack, its version counters). */
const bodyOf = (e: El) => JSON.stringify({ ...e, index: undefined, version: undefined, versionNonce: undefined, updated: undefined });

function toBlob(dataURL: string): Blob {
  const [head, data] = dataURL.split(",");
  const bin = atob(data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: head.match(/data:([^;]+)/)?.[1] ?? "application/octet-stream" });
}
const toDataURL = (b: Blob) => new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); });
export type Picked = { node?: string; ink: string[] };
export type BoardHandle = { flush():void; draw(): void; writing(ids:string[]):string[]; focus(ids: string[],ink?:boolean): void; inkImage(ids: string[]): Promise<string | null> };

const mine = (e: El) => !!(e.customData?.node || e.customData?.heading);

// Keep the view and pen between turns without syncing device-specific geometry.
type View = Pick<ReturnType<ExcalidrawImperativeAPI["getAppState"]>,"width"|"height"|"scrollX"|"scrollY"|"zoom">;
const pageViews = new Map<string,View>();
let lastPen: { currentItemStrokeColor:string; currentItemStrokeWidth:number; currentItemOpacity:number } | undefined;

export function Board(props: { papers?: Pick<PaperDeskProps,'correct'|'open'|'packet'|'unfold'|'related'>; embedded?:boolean; unfolded?:string; inline?(id:string):void; board: string; state: State; openNotebook(id:string):void; onPick(p: Picked): void; handle(h: BoardHandle): void; menu: ReactNode; paper: import("./agent.ts").Paper }) {
  const { board, state } = props;
  const [ink, setInk] = useState<{ board: string; elements: unknown[]; files: Record<string, unknown> } | null>(null);
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const applied = useRef(new Map<string, { x: number; y: number; sig: string }>()); // what this code last drew, per card
  const timer = useRef(0);
  const wrap = useRef<HTMLDivElement>(null);
  const isPage = !!state.nodes.get(board)?.meta.notebook;
  const covers = useRef<HTMLDivElement>(null);
  const coversWorld = useRef<HTMLDivElement>(null);
  const coverCache = useRef<CoverCache>({
    scrollX: NaN,
    scrollY: NaN,
    zoom: NaN,
    worldEl: null,
    stageEl: null,
    bookX: "",
    bookY: "",
    cardIdx: new Map(),
    coverState: new WeakMap(),
  });
  const { books, pagesByBook } = useMemo(() => {
    if (isPage) return { books: [] as BoardNode[], pagesByBook: new Map<string, string[]>() };
    const field = posField(board);
    const placed: BoardNode[] = [];
    const byBook = new Map<string, { id: string; page: number }[]>();
    for (const n of state.nodes.values()) {
      if (n.kind === "notebook" && state.fields.get(n.id)?.get(field)) {
        placed.push(n);
      } else if (n.kind === "board" && n.meta.notebook) {
        let list = byBook.get(n.meta.notebook);
        if (!list) { list = []; byBook.set(n.meta.notebook, list); }
        list.push({ id: n.id, page: Number(n.meta.page) });
      }
    }
    const pages = new Map<string, string[]>();
    for (const n of placed) {
      const list = byBook.get(n.id);
      if (list) {
        list.sort((a, b) => a.page - b.page);
        pages.set(n.id, list.map((p) => p.id));
      } else {
        pages.set(n.id, []);
      }
    }
    return { books: placed, pagesByBook: pages };
  }, [state, board, isPage]);
  // Pin covers to scene coordinates while panning, zooming or dragging a card.
  const positionCovers = (sceneElements?: readonly CardEl[], appState?: CoverAppState) => {
    const ex = api.current, layer = covers.current, world = coversWorld.current;
    if (!ex || !layer || !world?.childElementCount) return;
    const cache = coverCache.current;
    if (cache.worldEl !== world) {
      cache.worldEl = world;
      cache.stageEl = layer.closest<HTMLElement>(".stage");
      cache.selectable = undefined;
      cache.scrollX = NaN;
      cache.scrollY = NaN;
      cache.zoom = NaN;
      cache.bookX = "";
      cache.bookY = "";
      cache.cardIdx.clear();
    }
    const { scrollX, scrollY, zoom, activeTool } = appState ?? ex.getAppState();
    const selectable = activeTool.type === "selection";
    if (selectable !== cache.selectable) {
      cache.selectable = selectable;
      layer.classList.toggle("selectable", selectable);
    }
    const z = zoom.value;
    if (scrollX !== cache.scrollX || scrollY !== cache.scrollY || z !== cache.zoom) {
      cache.scrollX = scrollX;
      cache.scrollY = scrollY;
      cache.zoom = z;
      world.style.transform = `translate(${scrollX * z}px,${scrollY * z}px) scale(${z})`;
    }
    const children = world.children;
    const count = children.length;
    const elements = sceneElements ?? (ex.getSceneElements() as unknown as readonly CardEl[]);
    // Verify cached offsets against the current scene, even for in-place edits.
    // Reordering or inserting cards needs at most one rebuild per frame.
    let rebuilt = false;
    const unfoldedCover = props.unfolded ? "c:" + props.unfolded : "";
    for (let i = 0; i < count; i++) {
      const el = children[i] as HTMLElement;
      const id = el.dataset.cover!;
      if (!rebuilt && elements[cache.cardIdx.get(id) ?? -1]?.id !== id) {
        cache.cardIdx.clear();
        for (let j = 0; j < elements.length; j++) {
          const key = elements[j].id;
          if (key.startsWith('c:')) cache.cardIdx.set(key, j);
        }
        rebuilt = true;
      }
      const card = elements[cache.cardIdx.get(id) ?? -1];
      let st = cache.coverState.get(el);
      if (!card || card.isDeleted) {
        if (!st || !st.hidden) {
          el.hidden = true;
          cache.coverState.set(el, { hidden: true, x: NaN, y: NaN, w: NaN, h: NaN, a: NaN });
        }
        continue;
      }
      if (unfoldedCover && id === unfoldedCover) {
        const bx = `${(card.x + card.width + scrollX) * z + 12}px`;
        const by = `${(card.y + scrollY) * z - 140}px`;
        if (bx !== cache.bookX) { cache.bookX = bx; cache.stageEl?.style.setProperty("--book-x", bx); }
        if (by !== cache.bookY) { cache.bookY = by; cache.stageEl?.style.setProperty("--book-y", by); }
      }
      if (st && !st.hidden && st.x === card.x && st.y === card.y && st.w === card.width && st.h === card.height && st.a === card.angle) {
        continue;
      }
      if (!st || st.hidden) el.hidden = false;
      el.style.transform = `translate(${card.x}px,${card.y}px) scale(${card.width / CARD.w},${card.height / CARD.h}) rotate(${card.angle}rad)`;
      if (st) {
        st.hidden = false; st.x = card.x; st.y = card.y; st.w = card.width; st.h = card.height; st.a = card.angle;
      } else {
        cache.coverState.set(el, { hidden: false, x: card.x, y: card.y, w: card.width, h: card.height, a: card.angle });
      }
    }
  };
  useLayoutEffect(() => { positionCovers(); }, [state, ink, props.unfolded]);
  // A board pan moves the sheet without resizing it. Refresh pointer offsets
  // before the next stroke, not on every frame of the pan.
  useLayoutEffect(()=>{
    const el=wrap.current;
    if (!props.embedded || !el) return;
    const refresh=()=>api.current?.refresh();
    el.addEventListener('pointerdown',refresh,true);
    return ()=>el.removeEventListener('pointerdown',refresh,true);
  },[props.embedded,ink]);
  const picked = useRef("");
  const lastSelected = useRef<Record<string, boolean> | undefined>(undefined);
  const latest = useRef(state);
  latest.current = state;

  const inkSig = useRef(new Map<string, string>()); // per ink element: the version last written or drawn ("" = removed)
  const inkRaw = useRef(new Map<string, string>()); // per ink element: the stored text last seen
  const inkBody = useRef(new Map<string, string>()); // per ink element: its content as last written or drawn
  const filesHad = useRef(new Set<string>());

  useEffect(() => {
    let live = true;
    setInk(null);
    picked.current = ""; lastSelected.current = undefined;
    applied.current = new Map(); inkSig.current = new Map(); inkRaw.current = new Map(); inkBody.current = new Map(); filesHad.current = new Set();
    void (async () => {
      // drawings made before ink became events were kept as one lump on this device: turn them into events once
      const old = await getBlob(INK + board);
      if (typeof old === "string") {
        try {
          const saved = JSON.parse(old) as { elements?: El[]; files?: Record<string, { dataURL: string }> };
          if (!Array.isArray(saved.elements)) throw Error("Missing drawing elements");
          const ops = saved.elements.filter((e) => !e.isDeleted).map((e) => ({ op: "set" as const, node: board, field: INK + e.id, value: JSON.stringify(e) }));
          for (const [id, f] of Object.entries(saved.files ?? {})) await putBlob("inkfile:" + id, toBlob(f.dataURL));
          const replacements = ops.length ? commit("user", ops) : [];
          await dropBlob(INK + board, replacements);
        } catch (error) { console.error("Could not migrate the original drawing", error); }
      }
      if (!live) return;
      const elements: El[] = [];
      for (const [k, v] of latest.current.fields.get(board) ?? []) {
        if (!k.startsWith(INK)) continue;
        inkRaw.current.set(k.slice(4), v);
        if (!v) { inkSig.current.set(k.slice(4), ""); continue; }
        try { const e = JSON.parse(v) as El; elements.push(e); inkSig.current.set(e.id, sigOf(e)); inkBody.current.set(e.id, bodyOf(e)); } catch { /* skipped */ }
      }
      elements.sort((a, b) => ((a.index ?? "") < (b.index ?? "") ? -1 : 1));
      const files: Record<string, unknown> = {};
      for (const e of elements) if (e.fileId && !files[e.fileId]) { const b = await getBlob("inkfile:" + e.fileId); if (b instanceof Blob) { files[e.fileId] = { id: e.fileId, mimeType: b.type, dataURL: await toDataURL(b), created: Date.now() }; if (!hasPendingBlob("inkfile:" + e.fileId)) filesHad.current.add(e.fileId); } }
      if (live) setInk({ board, elements, files });
    })();
    return () => { live = false; };
  }, [board]);

  // State -> scene: redraw only the cards whose place or text differs from what was last drawn.
  const reconcile = () => {
    const ex = api.current;
    if (!ex) return;
    const want = wanted(latest.current, board);
    const wantKeys = new Map(want.map((w) => [w.key, w]));
    const all = ex.getSceneElementsIncludingDeleted() as unknown as El[];
    const stale = new Set<string>();
    for (const [key, a] of applied.current) {
      const w = wantKeys.get(key);
      if (!w || w.sig !== a.sig || w.x !== a.x || w.y !== a.y) stale.add(key);
    }
    const fresh = want.filter((w) => !applied.current.has(w.key) || stale.has(w.key));
    // ink that changed somewhere else (another device, an undo): the stored stroke replaces the drawn one
    const inkGone = new Set<string>(), inkNew: El[] = [];
    for (const [k, v] of latest.current.fields.get(board) ?? []) {
      if (!k.startsWith(INK)) continue;
      const id = k.slice(4);
      if (inkRaw.current.get(id) === v) continue;
      inkRaw.current.set(id, v);
      if (!v) { if (inkSig.current.get(id)) inkGone.add(id); inkSig.current.set(id, ""); continue; }
      try { const e = JSON.parse(v) as El; if (inkSig.current.get(id) !== sigOf(e)) { inkGone.add(id); inkNew.push(e); inkSig.current.set(id, sigOf(e)); inkBody.current.set(id, bodyOf(e)); } } catch { /* skipped */ }
    }
    // ink whose event is gone altogether (the request that drew it was undone)
    const stored = latest.current.fields.get(board);
    for (const [id, raw] of inkRaw.current) if (raw && !stored?.has(INK + id)) { inkGone.add(id); inkSig.current.set(id, ""); inkRaw.current.set(id, ""); }
    if (!stale.size && !fresh.length && !inkGone.size) return;
    const keep = all.filter((e) => !(stale.has(e.id) || stale.has(e.id.replace(/:[a-z]$/, "")) || inkGone.has(e.id)));
    const made = build(fresh.flatMap((w) => w.make()));
    for (const key of stale) applied.current.delete(key);
    for (const w of fresh) applied.current.set(w.key, { x: w.x, y: w.y, sig: w.sig });
    ex.updateScene({ elements: [...keep, ...inkNew, ...made] as never, captureUpdate: CaptureUpdateAction.NEVER });
    for (const e of inkNew) if (e.fileId && !filesHad.current.has(e.fileId)) {
      const fileId = e.fileId; filesHad.current.add(fileId);
      void getBlob("inkfile:" + fileId).then(async (b) => {
        if (b instanceof Blob) {
          ex.addFiles([{ id: fileId, mimeType: b.type, dataURL: await toDataURL(b), created: Date.now() }] as never);
          if (hasPendingBlob("inkfile:" + fileId)) filesHad.current.delete(fileId);
        } else filesHad.current.delete(fileId);
      });
    }
  };
  useEffect(reconcile, [state, board, ink]);

  // Scene -> state: a card the user dragged or deleted becomes an event; the rest is ink and is saved as it is.
  const settle = () => {
    const ex = api.current;
    if (!ex || !ink || ink.board !== board) return;
    const live = (ex.getSceneElements() as unknown as El[]);
    const byId = new Map(live.map((e) => [e.id, e]));
    const ops: Parameters<typeof commit>[1] = [];
    for (const [key, a] of applied.current) {
      if (!key.startsWith("c:")) continue;
      const node = key.slice(2);
      const e = byId.get(key);
      if (!e) { ops.push({ op: "set", node, field: posField(board), value: "" }); applied.current.delete(key); continue; }
      const x = Math.round(e.x), y = Math.round(e.y);
      if (x !== a.x || y !== a.y) { ops.push({ op: "set", node, field: posField(board), value: `${x},${y}` }); applied.current.set(key, { ...a, x, y }); }
    }
    // ink: every stroke or shape that is new or changed since it was last written, and every one that is gone
    const seen = new Set<string>();
    const newBlobs = new Map<string, Blob>();
    for (const e of live) {
      if (mine(e)) continue;
      seen.add(e.id);
      if (e.fileId && !filesHad.current.has(e.fileId) && !newBlobs.has(e.fileId)) {
        const f = (ex.getFiles() as Record<string, { dataURL?: string }>)[e.fileId];
        if (f?.dataURL) {
          try { newBlobs.set(e.fileId, toBlob(f.dataURL)); }
          catch (error) { console.error("Could not read drawing image", error); }
        }
      }
      if (inkSig.current.get(e.id) === sigOf(e)) continue;
      const body = bodyOf(e);
      inkSig.current.set(e.id, sigOf(e));
      if (inkRaw.current.get(e.id) && inkBody.current.get(e.id) === body) continue; // only renumbered by the canvas: nothing the user did
      inkBody.current.set(e.id, body);
      const value = JSON.stringify(e);
      inkSig.current.set(e.id, sigOf(e)); inkRaw.current.set(e.id, value);
      ops.push({ op: "set", node: board, field: INK + e.id, value });
    }
    const alive = !!wrap.current?.querySelector("canvas.interactive"); // a canvas already taken down reports nothing: that is not "everything was erased"
    if (alive) for (const [id, sig] of inkSig.current) if (sig && !seen.has(id)) { inkSig.current.set(id, ""); inkRaw.current.set(id, ""); ops.push({ op: "set", node: board, field: INK + id, value: "" }); }
    if (ops.length) {
      commit("user",ops);
      const nb=state.nodes.get(board)?.meta.notebook;
      if(nb&&ops.some(op=>op.op==='set'&&op.field.startsWith(INK)))editedPage(nb,board);
    }
    for (const [fileId, blob] of newBlobs) {
      void keepBlob("inkfile:" + fileId, blob).then((saved) => {
        if (saved) filesHad.current.add(fileId);
      });
    }
  };
  // Board is keyed by page. Flush the outgoing scene while its canvas still exists,
  // even when a page turn or Graph wins the race with the pointer-up timer.
  useLayoutEffect(() => () => {
    window.clearTimeout(timer.current);
    settle();
    if (isPage && api.current) {
      const {width,height,scrollX,scrollY,zoom,currentItemStrokeColor,currentItemStrokeWidth,currentItemOpacity} = api.current.getAppState();
      lastPen = {currentItemStrokeColor,currentItemStrokeWidth,currentItemOpacity};
      pageViews.delete(board);
      pageViews.set(board,{width,height,scrollX,scrollY,zoom});
      if (pageViews.size>64) pageViews.delete(pageViews.keys().next().value!);
    }
    api.current = null;
  }, [ink]);
  // leaving the page (closing, switching apps, turning the iPad off): write what is on the board now, not in half a second
  const settleRef = useRef(settle);
  settleRef.current = settle;
  useEffect(() => {
    const flush = () => { window.clearTimeout(timer.current); settleRef.current(); };
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", hidden);
    // the moment a finger, pen or mouse lifts, what was just drawn or moved is written (not half a second later),
    // so opening another board or page straight afterwards loses nothing
    const lifted = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => settleRef.current(), 40); };
    const el = wrap.current;
    const started=(event:PointerEvent)=>{
      if(!(event.target instanceof HTMLCanvasElement))return;
      const tool=api.current?.getAppState().activeTool.type;
      if(isPage&&(tool==='freedraw'||tool==='eraser'))writingStarted(board);
    };
    el?.addEventListener('pointerdown',started,true);
    el?.addEventListener("pointerup", lifted);
    return () => { window.clearTimeout(timer.current); el?.removeEventListener('pointerdown',started,true); el?.removeEventListener("pointerup", lifted); window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", hidden); };
  }, [board, ink]);

  const onChange = (elements: readonly unknown[], appState: CoverAppState) => {
    window.clearTimeout(timer.current);
    positionCovers(elements as readonly CardEl[], appState);
    // Don't save a half-drawn stroke just before the hold gesture snaps it.
    // Pointer-up and page-hide still flush immediately.
    if (appState.newElement?.type !== "freedraw") timer.current = window.setTimeout(settle, 450);
    const sel = appState.selectedElementIds;
    if (sel === lastSelected.current) return;
    lastSelected.current = sel;
    const ids: string[] = [];
    if (sel) for (const k in sel) if (sel[k]) ids.push(k);
    const key = ids.join(",");
    if (key === picked.current) return;
    picked.current = key;
    const idSet = new Set(ids);
    const nodes = new Set<string>();
    const pickedInk: string[] = [];
    for (const e of elements as readonly El[]) {
      if (!idSet.has(e.id) || e.isDeleted) continue;
      if (e.customData?.node) nodes.add(e.customData.node);
      if (!mine(e)) pickedInk.push(e.id);
    }
    props.onPick({ node: nodes.size === 1 ? [...nodes][0] : undefined, ink: pickedInk });
  };

  useEffect(() => {
    if (wrap.current) return attachDrawing(wrap.current, () => api.current);
  }, [ink, board]);

  // A sheet that was written in landscape should not open on an empty margin
  // after rotation. Wait for the canvas to measure its new container first.
  useEffect(() => {
    if (!isPage || !wrap.current) return;
    const el = wrap.current;
    let width = el.clientWidth, height = el.clientHeight, timer = 0;
    const observer = new ResizeObserver(()=>{
      if (width === el.clientWidth && height === el.clientHeight) return;
      width = el.clientWidth; height = el.clientHeight;
      clearTimeout(timer);
      timer = window.setTimeout(()=>{
        const ex = api.current;
        if (!ex?.getSceneElements().length || ex.getAppState().newElement) return;
        ex.scrollToContent(undefined,{fitToViewport:true,viewportZoomFactor:0.8,maxZoom:1});
      },120);
    });
    observer.observe(el);
    return () => {observer.disconnect();clearTimeout(timer);};
  },[ink,isPage]);

  if (!ink || ink.board !== board) return null;
  return (
    <div ref={wrap} className={"dots paper-" + props.paper} style={{ height: "100%" }}>
    <Excalidraw
      key={board}
      theme="dark"
      handleKeyboardGlobally={false}
      gridModeEnabled={false}
      excalidrawAPI={(a) => {
        api.current = a;
        window.setTimeout(() => { const st = a.getAppState(); dots(wrap.current, st.scrollX, st.scrollY, st.zoom.value); }, 0);
        if (!props.embedded) (window.moreganize as Record<string, unknown>).canvas = a; // the whiteboard itself, for tinkering
        if (!props.embedded) setAnchor(() => {
          const s = a.getAppState();
          return { x: Math.round(-s.scrollX + s.width / 2 / s.zoom.value), y: Math.round(-s.scrollY + s.height / 2 / s.zoom.value) };
        });
        const fitSurfaces=(ids:string[])=>{
          const {width,height}=a.getAppState();
          const view=surfaceView(now().state,board,ids,width,height);
          if(!view||isPage)return false;
          a.updateScene({appState:{...view,zoom:{value:view.zoom.value as View['zoom']['value']}},captureUpdate:CaptureUpdateAction.NEVER});
          return true;
        };
        props.handle({
          flush() { settleRef.current(); },
          draw() { a.setActiveTool({ type: "freedraw" }); },
          writing(ids) {
            const selected=new Set(ids);
            return a.getSceneElements().filter(e=>e.type==='freedraw'&&(!selected.size||selected.has(e.id))).map(e=>e.id);
          },
          focus(ids,ink=false) {
            if(!ink && fitSurfaces(ids))return;
            const selected=new Set(ids);
            window.setTimeout(() => {
              const els = a.getSceneElements().filter((e) => selected.has(ink?e.id:(e as unknown as El).customData?.node ?? ""));
              if (els.length) a.scrollToContent(els, { fitToViewport: true, viewportZoomFactor: 0.6, animate: true, maxZoom: 1 });
            }, 60);
          },
          async inkImage(ids) {
            const selected=new Set(ids);
            const els = a.getSceneElements().filter((e) => selected.has(e.id));
            if (!els.length) return null;
            const blob = await exportToBlob({ elements: els, files: a.getFiles(), mimeType: "image/png", maxWidthOrHeight: 2048, exportPadding: 24, appState: { exportBackground: true, viewBackgroundColor: "#ffffff", exportWithDarkMode: false } });
            const buf = new Uint8Array(await blob.arrayBuffer());
            let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
            return btoa(bin);
          },
        });
        window.setTimeout(() => {
          if (api.current !== a) return;
          reconcile();
          positionCovers();
          if (isPage) {
            a.setActiveTool({type:"freedraw"});
            const view = pageViews.get(board), current = a.getAppState();
            if (view && view.width===current.width && view.height===current.height) {
              const {scrollX,scrollY,zoom}=view;
              a.updateScene({appState:{scrollX,scrollY,zoom},captureUpdate:CaptureUpdateAction.NEVER});
              return;
            }
          }
          if(!isPage&&fitSurfaces([...now().state.fields.keys()]))return;
          // open on what is there, not on an empty corner
          if (a.getSceneElements().length) a.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.8, maxZoom: 1 });
        }, 0);
      }}
      initialData={{
        elements: ink.elements as never, files: ink.files as never,
        appState: { ...drawingDefaults, theme: "dark", ...(isPage ? lastPen : {}) },
      }}
      onChange={onChange as never}
      onScrollChange={(x, y, zoom) => dots(wrap.current, x, y, zoom.value)}
      UIOptions={drawingUI}
    >
      <MainMenu>{props.menu}<MainMenu.Separator /><MainMenu.DefaultItems.SaveAsImage /><MainMenu.DefaultItems.Help /></MainMenu>
    </Excalidraw>
    {!isPage&&!props.embedded&&<>
      <BoardPortals board={board} state={state} api={api} flush={()=>settleRef.current()}/>
      {props.papers&&<PaperDesk board={board} state={state} api={api} {...props.papers}/>}
    </>}
    {!isPage && books.length>0 && <div className="covers" ref={covers}>
      <div className="covers-world" ref={coversWorld} style={{ position: "absolute", top: 0, left: 0, transformOrigin: "0 0", pointerEvents: "none" }}>
        {books.map(n=><NotebookCover key={n.id} id={n.id} state={state} pages={pagesByBook.get(n.id)} open={props.openNotebook} inline={props.inline ?? props.openNotebook}/>)}
      </div>
    </div>}
    </div>
  );
}

/** The graph of tags: read-only, drawn fresh from the state each time it is opened. */
export function Graph(props: { state: State; onPick(node: string): void }) {
  const [elements] = useState(() => build(graph(props.state,now().associations?.matches)));
  const wrap = useRef<HTMLDivElement>(null);
  return (
    <div ref={wrap} className="dots" style={{ height: "100%" }}>
    <Excalidraw
      onScrollChange={(x, y, zoom) => dots(wrap.current, x, y, zoom.value)}
      key="graph" theme="dark" viewModeEnabled
      excalidrawAPI={(a) => window.setTimeout(() => a.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.8, maxZoom: 1 }), 250)}
      initialData={{ elements, appState: { viewBackgroundColor: "transparent", theme: "dark" } }}
      onChange={((els: El[], st: { selectedElementIds: Record<string, boolean> }) => {
        const id = Object.keys(st.selectedElementIds ?? {})[0];
        const node = els.find((e) => e.id === id)?.customData?.node;
        if (node) props.onPick(node);
      }) as never}
    />
    </div>
  );
}
