// The whiteboard. Ink is the user's; cards are drawn from the state and their moves are written back as events.
import { useEffect, useRef, useState, type ReactNode, type ReactElement } from "react";
import { Excalidraw, exportToBlob, CaptureUpdateAction, MainMenu } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import type { State } from "../kernel/log.ts";
import { posField } from "./agent.ts";
import { wanted, graph, build } from "./cards.ts";
import { commit, getBlob, putBlob } from "./store.ts";
import { setAnchor } from "./world.ts";

type El = { id: string; type: string; x: number; y: number; isDeleted?: boolean; containerId?: string | null; customData?: Record<string, string> };
export type Picked = { node?: string; ink: string[] };
export type BoardHandle = { focus(ids: string[]): void; inkImage(ids: string[]): Promise<string | null> };

const mine = (e: El) => !!(e.customData?.node || e.customData?.heading);

export function Board(props: { board: string; state: State; onPick(p: Picked): void; handle(h: BoardHandle): void; top: ReactElement | null; menu: ReactNode }) {
  const { board, state } = props;
  const [ink, setInk] = useState<{ board: string; elements: unknown[]; files: Record<string, unknown> } | null>(null);
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const applied = useRef(new Map<string, { x: number; y: number; sig: string }>()); // what this code last drew, per card
  const timer = useRef(0);
  const picked = useRef("");
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    let live = true;
    setInk(null);
    applied.current = new Map();
    void getBlob("ink:" + board).then((raw) => {
      if (!live) return;
      let saved = { elements: [] as unknown[], files: {} as Record<string, unknown> };
      try { if (typeof raw === "string") saved = JSON.parse(raw); } catch { /* a broken save starts clean */ }
      setInk({ board, elements: saved.elements ?? [], files: saved.files ?? {} });
    });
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
    if (!stale.size && !fresh.length) return;
    const keep = all.filter((e) => !(stale.has(e.id) || stale.has(e.id.replace(/:[a-z]$/, ""))));
    const made = build(fresh.flatMap((w) => w.make()));
    for (const key of stale) applied.current.delete(key);
    for (const w of fresh) applied.current.set(w.key, { x: w.x, y: w.y, sig: w.sig });
    ex.updateScene({ elements: [...keep, ...made] as never, captureUpdate: CaptureUpdateAction.NEVER });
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
    if (ops.length) commit("user", ops);
    const inkOnly = live.filter((e) => !mine(e));
    void putBlob("ink:" + board, JSON.stringify({ elements: inkOnly, files: ex.getFiles() }));
  };

  const onChange = (elements: readonly unknown[], appState: { selectedElementIds: Record<string, boolean> }) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(settle, 450);
    const ids = Object.keys(appState.selectedElementIds ?? {}).filter((k) => appState.selectedElementIds[k]);
    const key = ids.join(",");
    if (key === picked.current) return;
    picked.current = key;
    const els = (elements as El[]).filter((e) => ids.includes(e.id) && !e.isDeleted);
    const nodes = new Set(els.map((e) => e.customData?.node).filter(Boolean) as string[]);
    props.onPick({ node: nodes.size === 1 ? [...nodes][0] : undefined, ink: els.filter((e) => !mine(e)).map((e) => e.id) });
  };

  // With a Pencil in use, Excalidraw's pen mode stops fingers from drawing but leaves one finger doing nothing
  // (two fingers move the board). Here one finger moves it too, so the hand that holds the iPad can pan.
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const fingers = new Map<number, { x: number; y: number }>();
    const down = (e: PointerEvent) => { if (e.pointerType === "touch" && e.target instanceof HTMLCanvasElement) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
    const move = (e: PointerEvent) => {
      const was = fingers.get(e.pointerId), ex = api.current;
      if (!was || !ex) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const s = ex.getAppState();
      if (fingers.size !== 1 || !s.penMode || ["selection", "text", "image"].includes(s.activeTool.type)) return;
      ex.updateScene({ appState: { scrollX: s.scrollX + (e.clientX - was.x) / s.zoom.value, scrollY: s.scrollY + (e.clientY - was.y) / s.zoom.value }, captureUpdate: CaptureUpdateAction.NEVER });
    };
    const up = (e: PointerEvent) => { fingers.delete(e.pointerId); };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    return () => { el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
  }, [ink, board]);

  if (!ink || ink.board !== board) return null;
  return (
    <div ref={wrap} style={{ height: "100%" }}>
    <Excalidraw
      key={board}
      theme="dark"
      excalidrawAPI={(a) => {
        api.current = a;
        (window.moreganize as Record<string, unknown>).canvas = a; // the whiteboard itself, for tinkering
        setAnchor(() => {
          const s = a.getAppState();
          return { x: Math.round(-s.scrollX + s.width / 2 / s.zoom.value), y: Math.round(-s.scrollY + s.height / 2 / s.zoom.value) };
        });
        props.handle({
          focus(ids) {
            window.setTimeout(() => {
              const els = a.getSceneElements().filter((e) => ids.includes((e as unknown as El).customData?.node ?? ""));
              if (els.length) a.scrollToContent(els, { fitToViewport: true, viewportZoomFactor: 0.6, animate: true, maxZoom: 1 });
            }, 60);
          },
          async inkImage(ids) {
            const els = a.getSceneElements().filter((e) => ids.includes(e.id));
            if (!els.length) return null;
            const blob = await exportToBlob({ elements: els, files: a.getFiles(), mimeType: "image/png", exportPadding: 24, appState: { exportBackground: true, viewBackgroundColor: "#ffffff", exportWithDarkMode: false } });
            const buf = new Uint8Array(await blob.arrayBuffer());
            let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
            return btoa(bin);
          },
        });
        window.setTimeout(() => {
          reconcile();
          // open on what is there, not on an empty corner
          if (a.getSceneElements().length) a.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.8, maxZoom: 1 });
        }, 0);
      }}
      initialData={{
        elements: ink.elements as never, files: ink.files as never,
        appState: { viewBackgroundColor: "#ffffff", currentItemRoughness: 0, currentItemStrokeWidth: 1, currentItemFontFamily: 6, theme: "dark" },
      }}
      onChange={onChange as never}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, changeViewBackgroundColor: false, saveAsImage: true, clearCanvas: false } }}
      renderTopRightUI={() => props.top}
    >
      <MainMenu>{props.menu}<MainMenu.Separator /><MainMenu.DefaultItems.SaveAsImage /><MainMenu.DefaultItems.Help /></MainMenu>
    </Excalidraw>
    </div>
  );
}

/** The graph of tags: read-only, drawn fresh from the state each time it is opened. */
export function Graph(props: { state: State; onPick(node: string): void; top: ReactElement | null }) {
  const [elements] = useState(() => build(graph(props.state)));
  return (
    <Excalidraw
      key="graph" theme="dark" viewModeEnabled
      excalidrawAPI={(a) => window.setTimeout(() => a.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.8, maxZoom: 1 }), 250)}
      initialData={{ elements, appState: { viewBackgroundColor: "#ffffff", theme: "dark" } }}
      onChange={((els: El[], st: { selectedElementIds: Record<string, boolean> }) => {
        const id = Object.keys(st.selectedElementIds ?? {})[0];
        const node = els.find((e) => e.id === id)?.customData?.node;
        if (node) props.onPick(node);
      }) as never}
      renderTopRightUI={() => props.top}
    />
  );
}
