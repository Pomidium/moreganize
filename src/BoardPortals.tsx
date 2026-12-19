import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CaptureUpdateAction, exportToCanvas } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { Op, State } from "../kernel/log.ts";
import { titleOf } from "../kernel/find.ts";
import { boardPaper, boardTitle, HOME, posField } from "./agent.ts";
import { build, wanted } from "./cards.ts";
import { commit, now } from "./store.ts";
import { surfacePositions, surfaceView } from "./surfacePositions.ts";
import "./portals.css";

const PORTAL_W = 330;
const PORTAL_H = 455;
const PORTAL_Y_OFFSET = 42;
const EDGE_DWELL_MS = 750;
const MOUNT_GRACE_MS = 600;
const DROP_SETTLE_DELAY_MS = 65;
const INK = "ink:";

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  isDeleted?: boolean;
  customData?: Record<string, string>;
};

type SavedView = {
  scrollX: number;
  scrollY: number;
  zoom: { value: number };
  childId?: string;
};

type DropState = {
  portalId: string;
  nodeIds: string[];
  blocked: boolean;
} | null;

// Device-local navigation memory so returning to a parent restores focus
// and drawing into a portal hands off directly to freedraw on the child.
const savedViews = new Map<string, SavedView>();
let pendingRestore: { board: string; childId?: string } | null = null;
let pendingFreedrawBoard: string | null = null;

function parsePos(raw?: string): { x: number; y: number } | null {
  if (!raw) return null;
  const [xs, ys] = raw.split(",");
  const x = Number(xs);
  const y = Number(ys);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Resolve the parent board of any non-home, non-notebook board, with safe fallback to HOME. */
export function resolveParentBoard(state: State, boardId: string): string | null {
  if (boardId === HOME) return null;
  const node = state.nodes.get(boardId);
  if (!node || node.meta.notebook) return null;
  const raw = state.fields.get(boardId)?.get("parentBoard");
  if (!raw || raw === HOME) return HOME;
  if (raw === boardId) return HOME;
  const parentNode = state.nodes.get(raw);
  if (!parentNode || parentNode.kind !== "board" || parentNode.meta.notebook) return HOME;
  return raw;
}

/** Cycle-safe ancestor trail from root (HOME) down to the direct parent of boardId. */
function ancestorPath(state: State, boardId: string): string[] {
  const path: string[] = [];
  const seen = new Set<string>([boardId]);
  let cur = resolveParentBoard(state, boardId);
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    path.unshift(cur);
    cur = resolveParentBoard(state, cur);
  }
  return path;
}

/** Prevent moving a board into itself or any of its descendants (via parentBoard or at:<board>). */
export function wouldCreateBoardCycle(state: State, movingId: string, targetBoardId: string): boolean {
  if (movingId === targetBoardId) return true;
  const movingNode = state.nodes.get(movingId);
  if (!movingNode || movingNode.kind !== "board") return false;

  // 1. Walk parentBoard pointers upward from targetBoardId
  const visitedUp = new Set<string>([targetBoardId]);
  let cur = resolveParentBoard(state, targetBoardId);
  while (cur && !visitedUp.has(cur)) {
    if (cur === movingId) return true;
    visitedUp.add(cur);
    cur = resolveParentBoard(state, cur);
  }

  // 2. BFS downward through at:<board> placement edges starting from movingId
  const queue: string[] = [movingId];
  const visitedDown = new Set<string>([movingId]);
  while (queue.length) {
    const bId = queue.shift()!;
    const field = posField(bId);
    for (const [nid, fields] of state.fields) {
      if (!fields.get(field) || visitedDown.has(nid)) continue;
      const n = state.nodes.get(nid);
      if (!n || n.kind !== "board" || n.meta.notebook) continue;
      if (nid === targetBoardId) return true;
      visitedDown.add(nid);
      queue.push(nid);
    }
  }

  return false;
}

/** Find a natural center point inside a child board for strokes initiated from its portal. */
function childContentCenter(state: State, childId: string): { cx: number; cy: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const field = posField(childId);
  for (const [id, fields] of state.fields) {
    if (id === childId) continue;
    const pos = parsePos(fields.get(field));
    if (!pos) continue;
    if (pos.x < minX) minX = pos.x;
    if (pos.y < minY) minY = pos.y;
    if (pos.x + 240 > maxX) maxX = pos.x + 240;
    if (pos.y + 96 > maxY) maxY = pos.y + 96;
  }
  for (const [k, v] of state.fields.get(childId) ?? []) {
    if (!k.startsWith(INK) || !v) continue;
    try {
      const e = JSON.parse(v) as El;
      if (e.isDeleted || !Number.isFinite(e.x) || !Number.isFinite(e.y)) continue;
      if (e.x < minX) minX = e.x;
      if (e.y < minY) minY = e.y;
      if (e.x + (e.width ?? 0) > maxX) maxX = e.x + (e.width ?? 0);
      if (e.y + (e.height ?? 0) > maxY) maxY = e.y + (e.height ?? 0);
    } catch { /* skip unreadable element */ }
  }
  if (!Number.isFinite(minX)) return { cx: 0, cy: 0 };
  return { cx: Math.round((minX + maxX) / 2), cy: Math.round((minY + maxY) / 2) };
}

/** Build a fully Excalidraw-compatible freedraw element for persistence via ink:<id>. */
function buildFreedrawElement(
  rawPoints: { x: number; y: number; pressure: number }[],
  strokeColor: string,
  strokeWidth: number,
  opacity: number,
  simulatePressure: boolean,
) {
  let minX = rawPoints[0].x, maxX = rawPoints[0].x;
  let minY = rawPoints[0].y, maxY = rawPoints[0].y;
  for (const p of rawPoints) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const points: [number, number][] = rawPoints.map((p) => [
    Math.round((p.x - minX) * 100) / 100,
    Math.round((p.y - minY) * 100) / 100,
  ]);
  if (points.length === 1) points.push([0.5, 0.5]);
  const pressures = rawPoints.map((p) => Math.round(p.pressure * 100) / 100);
  if (pressures.length === 1) pressures.push(pressures[0]);
  const id = "p" + crypto.randomUUID().replace(/-/g, "").slice(0, 19);
  const rand = () => Math.floor(Math.random() * 2_000_000_000) + 1;
  return {
    id,
    type: "freedraw",
    x: Math.round(minX * 100) / 100,
    y: Math.round(minY * 100) / 100,
    width: Math.max(1, Math.round((maxX - minX) * 100) / 100),
    height: Math.max(1, Math.round((maxY - minY) * 100) / 100),
    angle: 0,
    strokeColor,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth,
    strokeStyle: "solid",
    roughness: 0,
    opacity,
    groupIds: [],
    frameId: null,
    index: null,
    roundness: null,
    seed: rand(),
    version: 1,
    versionNonce: rand(),
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    points,
    pressures,
    simulatePressure,
    lastCommittedPoint: points[points.length - 1],
  };
}

type PortalCardProps = {
  childId: string;
  state: State;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  dropMode: "none" | "accept" | "cycle";
  onEnter: (childId: string, freedraw?: boolean) => void;
};

const PortalCard = memo(function PortalCard({ childId, state, api, dropMode, onEnter }: PortalCardProps) {
  const node = state.nodes.get(childId);
  const title = node ? titleOf(state, node) : childId;
  const paper = boardPaper(state, childId);
  const previewHost = useRef<HTMLDivElement>(null);
  const drawSvg = useRef<SVGSVGElement>(null);
  const livePath = useRef<SVGPolylineElement>(null);
  const [drawingHere, setDrawingHere] = useState(false);

  // Extract child ink and cards for recognizable preview & counts.
  const { inkElements, inkCount, cardTitles, cardCount, subBoardsCount, previewSig } = useMemo(() => {
    const childFields = state.fields.get(childId);
    const parsedInk: El[] = [];
    const inkSigParts: string[] = [];
    if (childFields) {
      for (const [k, v] of childFields) {
        if (!k.startsWith(INK) || !v) continue;
        inkSigParts.push(k + ":" + v.length + ":" + v.slice(-24));
        try {
          const e = JSON.parse(v) as El;
          if (!e.isDeleted && e.type !== "image") parsedInk.push(e);
        } catch { /* skip broken ink */ }
      }
    }
    const field = posField(childId);
    const titles: string[] = [];
    const cardSigParts: string[] = [];
    let subBoards = 0;
    for (const [nid, fields] of state.fields) {
      if (nid === childId) continue;
      const at = fields.get(field);
      if (!at) continue;
      const n = state.nodes.get(nid);
      if (!n) continue;
      const t = titleOf(state, n) || "(untitled)";
      titles.push(t);
      cardSigParts.push(nid + "@" + at + ":" + t);
      if (n.kind === "board" && !n.meta.notebook) subBoards++;
    }
    return {
      inkElements: parsedInk,
      inkCount: parsedInk.length,
      cardTitles: titles,
      cardCount: titles.length,
      subBoardsCount: subBoards,
      previewSig: inkSigParts.sort().join("|") + "||" + cardSigParts.sort().join("|"),
    };
  }, [state, childId]);

  const latestPreview = useRef({ state, inkElements, cardCount });
  latestPreview.current = { state, inkElements, cardCount };

  useEffect(() => {
    const host = previewHost.current;
    if (!host) return;
    if (!latestPreview.current.inkElements.length && !latestPreview.current.cardCount) {
      host.replaceChildren();
      return;
    }
    let live = true;
    void (async () => {
      const { state: s, inkElements: inkEls } = latestPreview.current;
      const want = wanted(s, childId);
      const cardEls = want.length ? build(want.flatMap((w) => w.make())) : [];
      const all = [...cardEls, ...inkEls];
      if (!all.length) {
        if (live) host.replaceChildren();
        return;
      }
      const canvas = await exportToCanvas({
        elements: all as never,
        files: {},
        maxWidthOrHeight: 580,
        exportPadding: 20,
        appState: { exportBackground: false, exportWithDarkMode: true },
      });
      if (live) host.replaceChildren(canvas);
    })().catch(() => { /* fallback summary remains visible */ });
    return () => { live = false; };
  }, [childId, previewSig]);

  // Direct pen/mouse drawing near center of portal routes stroke into child from first stroke.
  useEffect(() => {
    const svg = drawSvg.current;
    const poly = livePath.current;
    if (!svg || !poly) return;

    let activePointer = -1;
    let isPen = false;
    let strokePoints: { x: number; y: number; pressure: number }[] = [];
    let movedDist = 0;

    const toLocal = (clientX: number, clientY: number) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return {
        x: ((clientX - rect.left) / rect.width) * 330,
        y: ((clientY - rect.top) / rect.height) * 380,
        normX: (clientX - rect.left) / rect.width,
        normY: (clientY - rect.top) / rect.height,
      };
    };

    const renderLive = () => {
      poly.setAttribute("points", strokePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "));
    };

    const pushSample = (e: PointerEvent) => {
      const events = e.getCoalescedEvents?.();
      const list = events && events.length ? events : [e];
      for (const ev of list) {
        const pt = toLocal(ev.clientX, ev.clientY);
        if (!pt) continue;
        const prev = strokePoints.at(-1);
        if (prev) {
          const dx = pt.x - prev.x;
          const dy = pt.y - prev.y;
          const d = Math.hypot(dx, dy);
          if (d < 0.5) continue;
          movedDist += d;
        }
        const pressure = ev.pointerType === "pen" && ev.pressure > 0 ? ev.pressure : 0.5;
        strokePoints.push({ x: pt.x, y: pt.y, pressure });
      }
      renderLive();
    };

    const finish = (commitStroke: boolean) => {
      if (activePointer < 0) return;
      activePointer = -1;
      setDrawingHere(false);
      poly.removeAttribute("points");
      const pts = strokePoints;
      const dist = movedDist;
      strokePoints = [];
      movedDist = 0;

      if (!commitStroke || pts.length === 0) return;
      // Avoid stray 1px dots on accidental mouse clicks; any real stroke or pen mark routes in.
      if (!isPen && dist < 3) return;

      const s = now().state;
      const { cx, cy } = childContentCenter(s, childId);
      const scale = 2.2;
      const boardPts = pts.map((p) => ({
        x: cx + (p.x - 165) * scale,
        y: cy + (p.y - 190) * scale,
        pressure: p.pressure,
      }));
      const appSt = api.current?.getAppState();
      const strokeColor = appSt?.currentItemStrokeColor || "#1e1e1e";
      const strokeWidth = appSt?.currentItemStrokeWidth || 2;
      const opacity = appSt?.currentItemOpacity ?? 100;
      const el = buildFreedrawElement(boardPts, strokeColor, strokeWidth, opacity, !isPen);
      commit("user", [{ op: "set", node: childId, field: INK + el.id, value: JSON.stringify(el) }]);
      onEnter(childId, true);
    };

    const onDown = (e: PointerEvent) => {
      if (activePointer >= 0) return;
      if (e.pointerType !== "pen" && e.pointerType !== "mouse") return;
      if (e.button !== 0) return;
      const pt = toLocal(e.clientX, e.clientY);
      if (!pt) return;
      // Accept strokes starting in the center draw region (generous inner 88% of preview).
      if (pt.normX < 0.06 || pt.normX > 0.94 || pt.normY < 0.06 || pt.normY > 0.94) return;

      e.preventDefault();
      e.stopPropagation();
      activePointer = e.pointerId;
      isPen = e.pointerType === "pen";
      strokePoints = [];
      movedDist = 0;
      setDrawingHere(true);
      try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic events may not support capture */ }
      pushSample(e);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      e.preventDefault();
      e.stopPropagation();
      pushSample(e);
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === "pointerup") pushSample(e);
      finish(e.type === "pointerup" || strokePoints.length >= 2);
    };

    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("lostpointercapture", onUp);
    return () => {
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointermove", onMove);
      svg.removeEventListener("pointerup", onUp);
      svg.removeEventListener("pointercancel", onUp);
      svg.removeEventListener("lostpointercapture", onUp);
    };
  }, [childId, api, onEnter]);

  const stats = [
    cardCount ? `${cardCount} ${cardCount === 1 ? "card" : "cards"}` : "",
    inkCount ? `${inkCount} ${inkCount === 1 ? "stroke" : "strokes"}` : "",
  ].filter(Boolean).join(" · ") || "Empty board";

  return (
    <section
      className={
        "board-portal" +
        (drawingHere ? " drawing" : "") +
        (dropMode === "accept" ? " drop-accept" : dropMode === "cycle" ? " drop-cycle" : "")
      }
      data-portal={childId}
      data-ink-count={inkCount}
      data-card-count={cardCount}
      aria-label={"Portal to " + title}
    >
      <header className="portal-header">
        <div className="portal-heading">
          <strong className="portal-title" title={title}>Inside board</strong>
          <span className="portal-stats">
            {stats}
            {subBoardsCount > 0 && ` · ↳ ${subBoardsCount}`}
          </span>
        </div>
        <button
          type="button"
          className="btn portal-open-btn"
          data-portal-open={childId}
          aria-label={"Open board " + title}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onEnter(childId, false);
          }}
        >
          Open →
        </button>
      </header>

      <div className={"portal-surface dots paper-" + paper}>
        <div className="portal-canvas-host" ref={previewHost} />
        {!inkCount && !cardCount && (
          <div className="portal-empty-cue" aria-hidden="true">
            <span className="portal-target-ring" />
            <span>Draw near center to write inside</span>
          </div>
        )}
        <svg
          ref={drawSvg}
          className="portal-draw-zone"
          data-portal-draw={childId}
          viewBox="0 0 330 380"
          preserveAspectRatio="none"
          aria-label={"Draw inside " + title}
        >
          <polyline
            ref={livePath}
            fill="none"
            stroke="var(--bubble-accent, #65dcff)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {dropMode !== "none" && (
          <div className={"portal-drop-banner " + dropMode} role="status">
            {dropMode === "accept" ? `Drop to move into ${title}` : "Can't nest a board inside itself"}
          </div>
        )}
      </div>

      <footer className="portal-footer">
        {cardTitles.length > 0 ? (
          <div className="portal-card-pills">
            {cardTitles.slice(0, 3).map((t, i) => (
              <span className="portal-pill" key={i} title={t}>{t}</span>
            ))}
            {cardTitles.length > 3 && <span className="portal-pill more">+{cardTitles.length - 3}</span>}
          </div>
        ) : (
          <span className="portal-cue">Draw near center to enter · Drop cards here</span>
        )}
      </footer>
    </section>
  );
});

export function BoardPortals({
  board,
  state,
  api,
  flush,
}: {
  board: string;
  state: State;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  flush: () => void;
}) {
  const worldRef = useRef<HTMLDivElement>(null);
  const latestState = useRef(state);
  latestState.current = state;
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const [draggingCard, setDraggingCard] = useState(false);
  const [dropState, setDropState] = useState<DropState>(null);
  const dropStateRef = useRef<DropState>(null);
  dropStateRef.current = dropState;

  const [edgeArming, setEdgeArming] = useState<"left" | "right" | null>(null);
  const edgeHoverRef = useRef<"left" | "right" | null>(null);
  const edgeTimerRef = useRef(0);
  const edgeWheelRef = useRef(0);
  const pointerDownRef = useRef(false);
  const mountedAtRef = useRef(Date.now());
  const portalRectsRef = useRef(new Map<string, { x: number; y: number }>());

  const isNotebookPage = !!state.nodes.get(board)?.meta.notebook;
  const parentBoard = useMemo(() => resolveParentBoard(state, board), [state, board]);
  const ancestors = useMemo(() => (parentBoard ? ancestorPath(state, board) : []), [state, board, parentBoard]);

  // All non-notebook child boards placed on this board via at:<board>.
  const portals = useMemo(() => {
    if (isNotebookPage) return [];
    const field = posField(board);
    const list: { id: string; x: number; y: number }[] = [];
    for (const n of state.nodes.values()) {
      if (n.kind !== "board" || n.meta.notebook || n.id === board) continue;
      const pos = parsePos(state.fields.get(n.id)?.get(field));
      if (pos) list.push({ id: n.id, x: pos.x, y: pos.y });
    }
    return list;
  }, [state, board, isNotebookPage]);

  const portalsRef = useRef(portals);
  portalsRef.current = portals;

  const enterChild = useMemo(() => {
    return (childId: string, freedraw = false) => {
      const ex = api.current;
      if (ex) {
        const s = ex.getAppState();
        savedViews.set(board, { scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom, childId });
      }
      flushRef.current();
      if (freedraw) pendingFreedrawBoard = childId;
      commit("user", [{ op: "set", node: "app", field: "board", value: childId }]);
    };
  }, [board, api]);

  const exitToBoard = useMemo(() => {
    return (targetBoard: string) => {
      window.clearTimeout(edgeTimerRef.current);
      setEdgeArming(null);
      flushRef.current();
      pendingRestore = { board: targetBoard, childId: board };
      commit("user", [{ op: "set", node: "app", field: "board", value: targetBoard }]);
    };
  }, [board]);

  const exitToBoardRef = useRef(exitToBoard);
  exitToBoardRef.current = exitToBoard;

  // Position portals in scene coordinates (x, y + 42) and detect card drags over portals.
  const applyTransform = (
    scrollX: number,
    scrollY: number,
    zoom: number,
    elements?: readonly El[],
    appState?: { selectedElementsAreBeingDragged?: boolean; selectedElementIds?: Record<string, boolean>; activeTool?: { type: string } },
  ) => {
    const worldEl = worldRef.current;
    if (!worldEl) return;
    worldEl.style.transform = `translate(${scrollX * zoom}px,${scrollY * zoom}px) scale(${zoom})`;

    const byId = new Map<string, El>();
    if (elements) {
      for (const e of elements) if (!e.isDeleted && e.id.startsWith("c:")) byId.set(e.id, e);
    }

    const rects = new Map<string, { x: number; y: number }>();
    const children = worldEl.children;
    for (let i = 0; i < children.length; i++) {
      const el = children[i] as HTMLElement;
      const cid = el.dataset.portal;
      if (!cid) continue;
      const liveCard = byId.get("c:" + cid);
      const fallback = portalsRef.current.find((p) => p.id === cid);
      const x = liveCard ? liveCard.x : fallback?.x ?? 0;
      const y = liveCard ? liveCard.y : fallback?.y ?? 0;
      rects.set(cid, { x, y: y + PORTAL_Y_OFFSET });
      el.style.transform = `translate(${x}px,${y + PORTAL_Y_OFFSET}px)`;
    }
    portalRectsRef.current = rects;

    if (!elements || !appState) return;

    const isDragging = !!appState.selectedElementsAreBeingDragged && appState.activeTool?.type === "selection";
    setDraggingCard((prev) => (prev === isDragging ? prev : isDragging));

    if (!isDragging || rects.size === 0) {
      if (!pointerDownRef.current && dropStateRef.current) setDropState(null);
      return;
    }

    // Check if any currently dragged/selected card's center is over a portal's drop zone.
    const selected = appState.selectedElementIds ?? {};
    const draggedCards: { nodeId: string; cx: number; cy: number }[] = [];
    for (const e of elements) {
      if (e.isDeleted || !e.id.startsWith("c:")) continue;
      const nodeId = e.customData?.node || e.id.slice(2);
      if (!selected[e.id]) continue;
      draggedCards.push({
        nodeId,
        cx: e.x + (e.width ?? 240) / 2,
        cy: e.y + (e.height ?? 96) / 2,
      });
    }

    if (!draggedCards.length) {
      if (dropStateRef.current) setDropState(null);
      return;
    }

    let found: DropState = null;
    for (const [portalId, pos] of rects) {
      const hitNodes = draggedCards.filter(
        (c) =>
          c.cx >= pos.x + 12 &&
          c.cx <= pos.x + PORTAL_W - 12 &&
          c.cy >= pos.y + 32 &&
          c.cy <= pos.y + PORTAL_H - 12,
      );
      if (!hitNodes.length) continue;
      const nodeIds = [...new Set(hitNodes.map((h) => h.nodeId))];
      const blocked = nodeIds.some((nid) => wouldCreateBoardCycle(latestState.current, nid, portalId));
      found = { portalId, nodeIds, blocked };
      break;
    }

    const prev = dropStateRef.current;
    if (
      prev?.portalId !== found?.portalId ||
      prev?.blocked !== found?.blocked ||
      prev?.nodeIds.join(",") !== found?.nodeIds.join(",")
    ) {
      setDropState(found);
    }
  };

  // Subscribe to Excalidraw transform & scene changes on mount, and handle view restoration / freedraw handoff.
  useEffect(() => {
    mountedAtRef.current = Date.now();
    let alive = true;
    let raf = 0;
    let restoreTimer = 0;
    let freedrawTimer = 0;
    let unsubChange: (() => void) | undefined;
    let unsubScroll: (() => void) | undefined;

    const attach = () => {
      if (!alive) return;
      const ex = api.current;
      if (!ex) {
        raf = requestAnimationFrame(attach);
        return;
      }

      const st = ex.getAppState();
      applyTransform(
        st.scrollX,
        st.scrollY,
        st.zoom.value,
        ex.getSceneElements() as unknown as readonly El[],
        st as never,
      );

      unsubChange = ex.onChange((elements, appState) => {
        applyTransform(
          appState.scrollX,
          appState.scrollY,
          appState.zoom.value,
          elements as unknown as readonly El[],
          appState as never,
        );
      });

      if (typeof ex.onScrollChange === "function") {
        unsubScroll = ex.onScrollChange((scrollX, scrollY, zoom) => {
          const worldEl = worldRef.current;
          if (worldEl) worldEl.style.transform = `translate(${scrollX * zoom.value}px,${scrollY * zoom.value}px) scale(${zoom.value})`;
        });
      }

      if (pendingFreedrawBoard === board) {
        pendingFreedrawBoard = null;
        freedrawTimer = window.setTimeout(() => {
          if (alive && api.current === ex) ex.setActiveTool({ type: "freedraw" });
        }, 30);
      }

      if (pendingRestore?.board === board) {
        const restore = pendingRestore;
        pendingRestore = null;
        restoreTimer = window.setTimeout(() => {
          if (!alive || api.current !== ex) return;
          const view = savedViews.get(board);
          if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
            const tile=Array.from(worldRef.current?.children??[]).find(el=>(el as HTMLElement).dataset.portal===restore.childId);
            tile?.animate([{scale:'1.12',opacity:.65},{scale:'1',opacity:1}],{duration:220,easing:'ease-out'});
          }
          if (view) {
            ex.updateScene({
              appState: { scrollX: view.scrollX, scrollY: view.scrollY, zoom: view.zoom } as never,
              captureUpdate: CaptureUpdateAction.NEVER,
            });
          } else if (restore.childId) {
            const {width,height}=ex.getAppState();
            const focus=surfaceView(now().state,board,[restore.childId],width,height);
            if(focus)ex.updateScene({appState:focus as never,captureUpdate:CaptureUpdateAction.NEVER});
          }
        }, 70);
      }
    };

    attach();
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(restoreTimer);
      window.clearTimeout(freedrawTimer);
      unsubChange?.();
      unsubScroll?.();
    };
  }, [board, api]);

  // Re-position portals whenever the set of placed child boards updates.
  useLayoutEffect(() => {
    const ex = api.current;
    if (!ex) return;
    const st = ex.getAppState();
    applyTransform(st.scrollX, st.scrollY, st.zoom.value, ex.getSceneElements() as unknown as readonly El[], st as never);
  }, [portals, state]);

  // Handle global pointerdown/pointerup for:
  // 1) Preventing mid-stroke edge exits,
  // 2) Arming edge dwell cleanly after pen-up,
  // 3) Committing card drop-into-portal after Board.tsx settles.
  useEffect(() => {
    const transferCardsToPortal = (nodeIds: string[], targetBoardId: string) => {
      const s = now().state;
      if (!s.nodes.has(targetBoardId)) return;
      const parentField = posField(board);
      const childField = posField(targetBoardId);

      const validIds = nodeIds.filter(
        (id) =>
          s.nodes.has(id) &&
          !!s.fields.get(id)?.get(parentField) &&
          !wouldCreateBoardCycle(s, id, targetBoardId),
      );
      if (!validIds.length) return;

      const needPlace = validIds.filter((id) => !s.fields.get(id)?.get(childField));
      const posOps: Op[] = needPlace.length ? surfacePositions(s, targetBoardId, needPlace, { x: 0, y: 0 }) : [];
      const placedIds = new Set(
        posOps
          .filter((op): op is Extract<Op, { op: "set" }> => op.op === "set" && op.field === childField && !!op.value)
          .map((op) => op.node),
      );

      const ops: Op[] = [...posOps];
      for (const id of needPlace) {
        if (!placedIds.has(id)) {
          // Never lose a card if surfacePositions omitted it.
          ops.push({ op: "set", node: id, field: childField, value: "0,0" });
        }
      }
      for (const id of validIds) {
        ops.push({ op: "set", node: id, field: parentField, value: "" });
        const n = s.nodes.get(id);
        if (n?.kind === "board" && !n.meta.notebook) {
          ops.push({ op: "set", node: id, field: "parentBoard", value: targetBoardId });
        }
      }
      commit("user", ops, "portal-move:" + crypto.randomUUID());
    };

    const canExitNow = () => {
      if (!parentBoard) return false;
      if (pointerDownRef.current) return false;
      if (Date.now() - mountedAtRef.current < MOUNT_GRACE_MS) return false;
      const st = api.current?.getAppState();
      if (st?.newElement || st?.selectedElementsAreBeingDragged || st?.resizingElement) return false;
      if (document.querySelector(".sheet,.book-reader,.scanner")) return false;
      return true;
    };

    const armEdge = (side: "left" | "right") => {
      if (!canExitNow()) return;
      window.clearTimeout(edgeTimerRef.current);
      setEdgeArming(side);
      edgeTimerRef.current = window.setTimeout(() => {
        if (edgeHoverRef.current === side && canExitNow() && parentBoard) {
          exitToBoardRef.current(parentBoard);
        } else {
          setEdgeArming(null);
        }
      }, EDGE_DWELL_MS);
    };

    const onPointerDown = () => {
      pointerDownRef.current = true;
      window.clearTimeout(edgeTimerRef.current);
      edgeWheelRef.current = 0;
      setEdgeArming(null);
    };

    const onPointerUp = () => {
      pointerDownRef.current = false;
      setDraggingCard(false);
      const pendingDrop = dropStateRef.current;
      if (pendingDrop) {
        setDropState(null);
        if (!pendingDrop.blocked && pendingDrop.nodeIds.length) {
          window.setTimeout(() => transferCardsToPortal(pendingDrop.nodeIds, pendingDrop.portalId), DROP_SETTLE_DELAY_MS);
        }
      }
      // If pointer is resting on an edge rail after pen-up, start deliberate dwell now.
      if (edgeHoverRef.current && parentBoard) {
        armEdge(edgeHoverRef.current);
      }
    };

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    return () => {
      window.clearTimeout(edgeTimerRef.current);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
    };
  }, [board, parentBoard, api]);

  const handleEdgeEnter = (side: "left" | "right") => {
    edgeHoverRef.current = side;
    edgeWheelRef.current = 0;
    if (!parentBoard) return;
    if (pointerDownRef.current) return;
    if (Date.now() - mountedAtRef.current < MOUNT_GRACE_MS) return;
    const st = api.current?.getAppState();
    if (st?.newElement || st?.selectedElementsAreBeingDragged || st?.resizingElement) return;
    if (document.querySelector(".sheet,.book-reader,.scanner")) return;

    window.clearTimeout(edgeTimerRef.current);
    setEdgeArming(side);
    edgeTimerRef.current = window.setTimeout(() => {
      const curSt = api.current?.getAppState();
      if (
        edgeHoverRef.current === side &&
        !pointerDownRef.current &&
        !curSt?.newElement &&
        !curSt?.selectedElementsAreBeingDragged &&
        !curSt?.resizingElement &&
        parentBoard
      ) {
        exitToBoardRef.current(parentBoard);
      } else {
        setEdgeArming(null);
      }
    }, EDGE_DWELL_MS);
  };

  const handleEdgeLeave = (side: "left" | "right") => {
    if (edgeHoverRef.current === side) edgeHoverRef.current = null;
    edgeWheelRef.current = 0;
    window.clearTimeout(edgeTimerRef.current);
    setEdgeArming((cur) => (cur === side ? null : cur));
  };

  const handleEdgeWheel = (side: "left" | "right", deltaX: number) => {
    if (!parentBoard || pointerDownRef.current) return;
    if (Date.now() - mountedAtRef.current < MOUNT_GRACE_MS) return;
    const st = api.current?.getAppState();
    if (st?.newElement || st?.selectedElementsAreBeingDragged) return;
    const outward = side === "left" ? -deltaX : deltaX;
    if (outward > 0) {
      edgeWheelRef.current += outward;
      if (edgeWheelRef.current >= 160) {
        edgeWheelRef.current = 0;
        exitToBoardRef.current(parentBoard);
      }
    }
  };

  const parentTitle = parentBoard ? boardTitle(state, parentBoard) : "";

  return (
    <div className={"portals-layer" + (draggingCard ? " dragging-card" : "")} data-board={board}>
      {portals.length > 0 && (
        <div className="portals-world" ref={worldRef}>
          {portals.map((p) => {
            const dropMode =
              dropState?.portalId === p.id
                ? dropState.blocked
                  ? "cycle"
                  : "accept"
                : "none";
            return (
              <PortalCard
                key={p.id}
                childId={p.id}
                state={state}
                api={api}
                dropMode={dropMode}
                onEnter={enterChild}
              />
            );
          })}
        </div>
      )}

      {parentBoard && (
        <>
          <nav className="portal-nav" aria-label="Nested board navigation">
            <button
              type="button"
              className="btn portal-back-btn"
              data-portal-back={parentBoard}
              aria-label={"Back to " + parentTitle}
              onClick={() => exitToBoard(parentBoard)}
            >
              ← {parentTitle}
            </button>
            {ancestors.length > 1 && (
              <div className="portal-crumbs" aria-label="Board path">
                {ancestors.map((aid) => (
                  <button
                    key={aid}
                    type="button"
                    className="btn plain portal-crumb"
                    onClick={() => exitToBoard(aid)}
                  >
                    {boardTitle(state, aid)}
                  </button>
                ))}
                <span className="portal-crumb-here">{boardTitle(state, board)}</span>
              </div>
            )}
            <span className="portal-nav-cue">Hold edge to zoom out</span>
          </nav>

          {(["left", "right"] as const).map((side) => (
            <div
              key={side}
              className={"portal-edge-rail " + side + (edgeArming === side ? " arming" : "")}
              data-portal-edge={side}
              role="button"
              tabIndex={-1}
              aria-label={`Zoom out to ${parentTitle} (${side} edge)`}
              onPointerEnter={() => handleEdgeEnter(side)}
              onPointerMove={() => {
                if (edgeHoverRef.current !== side && !pointerDownRef.current) handleEdgeEnter(side);
              }}
              onPointerLeave={() => handleEdgeLeave(side)}
              onWheel={(e) => handleEdgeWheel(side, e.deltaX)}
              onClick={() => {
                if (!pointerDownRef.current && Date.now() - mountedAtRef.current >= MOUNT_GRACE_MS) {
                  exitToBoard(parentBoard);
                }
              }}
            >
              <span className="portal-edge-pill">
                <span className="portal-edge-bar" />
                <span>{side === "left" ? "← " : ""}{parentTitle}{side === "right" ? " →" : ""}</span>
              </span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
