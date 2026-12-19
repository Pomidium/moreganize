import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { CaptureUpdateAction } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { Node as BoardNode, State } from '../kernel/log.ts';
import { titleOf } from '../kernel/find.ts';
import { posField } from './agent.ts';
import { isBook, isImageFile } from './pages.ts';
import { commit, getBlob } from './store.ts';
import { pdfBytes } from './books.ts';
import { openPdf, type Pdf } from './text.ts';
import { FileInk, type Edit, type Pen } from './FileInk.tsx';
import './paperDesk.css';

const DESK_OFFSET_Y = 42;
const OVERLAY_W = 330;
const OVERLAY_H = 455;
const SURFACE_W = 326;
const SURFACE_H = 417;
const VIEW_MARGIN = 220;
const MAX_HISTORY = 64;

const COLORS = [
  ['Ink', '#172135'],
  ['Blue', '#1554cf'],
  ['Red', '#c02545'],
  ['Green', '#00755c'],
] as const;

type SceneCard = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isDeleted?: boolean;
};

type TransformAppState = {
  scrollX: number;
  scrollY: number;
  zoom: { value: number };
  width?: number;
  height?: number;
};

type PaperEntry = {
  node: BoardNode;
  x: number;
  y: number;
  unfolded: boolean;
  isPdf: boolean;
};

type SyncCache = {
  scrollX: number;
  scrollY: number;
  zoom: number;
  worldEl: HTMLElement | null;
  cardIdx: Map<string, number>;
  itemState: WeakMap<HTMLElement, { hidden: boolean; x: number; y: number }>;
};

export type PaperDeskProps = {
  board: string;
  state: State;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  open: (id: string) => void;
  related?: (id:string)=>void;
  correct: (id: string, join: boolean) => void;
  packet?: (id: string) => string[];
  unfold?: (id: string) => void;
};

function parsePos(raw: string | undefined): [number, number] | null {
  if (!raw) return null;
  const parts = raw.split(',');
  if (parts.length < 2) return null;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}

function fitBox(nw: number, nh: number): { w: number; h: number } {
  if (!nw || !nh) return { w: SURFACE_W, h: Math.round(SURFACE_W * 1.25) };
  const k = Math.min(SURFACE_W / nw, SURFACE_H / nh);
  return {
    w: Math.max(1, Math.round(nw * k)),
    h: Math.max(1, Math.round(nh * k)),
  };
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

const PaperSheet = memo(function PaperSheet({
  entry,
  title,
  visible,
  pen,
  hand,
  members,
  canJoin,
  onEdited,
  onOpen,
  onRelated,
  onCorrect,
  onCollapse,
}: {
  entry: PaperEntry;
  title: string;
  visible: boolean;
  pen: Pen;
  hand: { current: number };
  members: string[];
  canJoin: boolean;
  onEdited: (edit: Edit) => void;
  onOpen: (id: string) => void;
  onRelated?: (id:string)=>void;
  onCorrect: (id: string, join: boolean) => void;
  onCollapse: (id: string) => void;
}) {
  const { node, isPdf } = entry;
  const id = node.id;
  const [pdfPage, setPdfPage] = useState(1);
  const [numPages, setNumPages] = useState(() => (isPdf ? Math.max(1, Number(node.meta.pages) || 1) : 1));
  const [imgState, setImgState] = useState<{ url: string; w: number; h: number } | null>(null);
  const [pdfDoc, setPdfDoc] = useState<Pdf | null>(null);
  const [pdfSize, setPdfSize] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Reset PDF page when switching node id.
  useEffect(() => {
    setPdfPage(1);
    setNumPages(isPdf ? Math.max(1, Number(node.meta.pages) || 1) : 1);
  }, [id, isPdf, node.meta.pages]);

  // Lazy-load image or PDF document only while visible in the viewport.
  useEffect(() => {
    if (!visible) {
      setImgState(null);
      setPdfDoc(null);
      setPdfSize(null);
      setError('');
      return;
    }
    let live = true;
    let url = '';
    let loadedPdf: Pdf | null = null;
    setError('');
    void (async () => {
      if (!isPdf) {
        const blob = await getBlob(id);
        if (!live) return;
        if (!(blob instanceof Blob)) {
          setError('Original not on this device.');
          return;
        }
        url = URL.createObjectURL(blob);
        const probe = new Image();
        probe.src = url;
        await probe.decode();
        if (!live) {
          URL.revokeObjectURL(url);
          return;
        }
        const { w, h } = fitBox(probe.naturalWidth, probe.naturalHeight);
        setImgState({ url, w, h });
        return;
      }
      const bytes = await pdfBytes(id);
      if (!live) return;
      loadedPdf = await openPdf(bytes);
      if (!live) {
        await loadedPdf.loadingTask.destroy();
        return;
      }
      setNumPages(loadedPdf.numPages);
      setPdfPage((prev) => Math.max(1, Math.min(loadedPdf!.numPages, prev)));
      setPdfDoc(loadedPdf);
    })().catch(() => {
      if (live) setError(isPdf ? 'Could not display PDF.' : 'Could not display image.');
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
      if (loadedPdf) void loadedPdf.loadingTask.destroy();
    };
  }, [id, isPdf, visible]);

  // Render active PDF page onto canvas whenever doc or page changes.
  useEffect(() => {
    if (!visible || !isPdf || !pdfDoc) return;
    let gone = false;
    let cancelRender: (() => void) | null = null;
    setError('');
    void (async () => {
      const p = await pdfDoc.getPage(pdfPage);
      if (gone) {
        p.cleanup();
        return;
      }
      const base = p.getViewport({ scale: 1 });
      const { w, h } = fitBox(base.width, base.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = p.getViewport({ scale: (w * dpr) / base.width });
      setPdfSize({ w, h });
      const canvas = canvasRef.current;
      if (!canvas || gone) {
        p.cleanup();
        return;
      }
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const task = p.render({ canvas, viewport });
      cancelRender = () => task.cancel();
      try {
        await task.promise;
      } finally {
        p.cleanup();
      }
    })().catch(() => {
      if (!gone) setError('Could not render PDF page.');
    });
    return () => {
      gone = true;
      cancelRender?.();
    };
  }, [visible, isPdf, pdfDoc, pdfPage]);

  const turnPdf = useCallback(
    (dir: -1 | 1) => {
      setPdfPage((prev) => Math.max(1, Math.min(numPages, prev + dir)));
    },
    [numPages],
  );

  const packetSize = members.length;
  const packetIndex = Math.max(0, members.indexOf(id));
  const isPacket = packetSize > 1;
  const loaded = visible && (isPdf ? !!pdfDoc && !!pdfSize : !!imgState);
  const pageLabel = isPacket
    ? `Packet · ${packetIndex + 1} of ${packetSize}`
    : isPdf && numPages > 1
      ? 'PDF'
      : node.meta.index&&!node.meta.about?'Check text':isPdf?'PDF':'Sheet';

  return (
    <div
      className="paper-desk-sheet"
      data-paper-id={id}
      data-loaded={loaded ? '1' : '0'}
      data-packet-size={isPacket ? String(packetSize) : undefined}
      data-packet-index={isPacket ? String(packetIndex + 1) : undefined}
    >
      <div className="paper-desk-bar">
        <span className="paper-desk-page" title={title}>
          {pageLabel}
        </span>
        {isPdf && numPages > 1 && (
          <div className="paper-desk-pdf-nav">
            <button
              type="button"
              className="paper-desk-btn paper-desk-prev"
              aria-label="Previous PDF page"
              title="Previous PDF page"
              disabled={pdfPage <= 1}
              onClick={() => turnPdf(-1)}
            >
              ‹
            </button>
            <span className="paper-desk-pdf-count">
              {pdfPage}/{numPages}
            </span>
            <button
              type="button"
              className="paper-desk-btn paper-desk-next"
              aria-label="Next PDF page"
              title="Next PDF page"
              disabled={pdfPage >= numPages}
              onClick={() => turnPdf(1)}
            >
              ›
            </button>
          </div>
        )}
        <div className="paper-desk-actions">
          {onRelated&&<button type="button" className="paper-desk-btn paper-desk-related" title="What went with this?" aria-label="Related papers" onClick={()=>onRelated(id)}>Related</button>}
          {isPacket && (
            <button
              type="button"
              className="paper-desk-btn paper-desk-split"
              aria-label="Split packet"
              title="Split packet into separate pages"
              onClick={() => onCorrect(id, false)}
            >
              Split
            </button>
          )}
          {canJoin && (
            <button
              type="button"
              className="paper-desk-btn paper-desk-join"
              aria-label="Join adjacent paper"
              title="Join with adjacent paper"
              onClick={() => onCorrect(id, true)}
            >
              Join
            </button>
          )}
          <button
            type="button"
            className="paper-desk-btn paper-desk-expand"
            aria-label="Expand paper"
            title="Open in full reader"
            onClick={() => onOpen(id)}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9.5 2.5h4v4M13.5 2.5 8 8M6.5 13.5h-4v-4M2.5 13.5 8 8" />
            </svg>
          </button>
          <button
            type="button"
            className="paper-desk-btn paper-desk-collapse"
            aria-label="Collapse paper"
            title="Fold back to card"
            onClick={() => onCollapse(id)}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3.5 8h9" />
            </svg>
          </button>
        </div>
      </div>

      {/* .book-paper class satisfies FileInk's svg.closest('.book-paper') lookup safely. */}
      <div className="paper-desk-surface book-paper">
        {!visible ? (
          <div className="paper-desk-placeholder" aria-hidden="true" />
        ) : error ? (
          <div className="paper-desk-placeholder err">{error}</div>
        ) : isPdf ? (
          <div
            className="file-leaf"
            style={pdfSize ? { width: pdfSize.w, height: pdfSize.h } : { width: SURFACE_W, height: 380 }}
          >
            <canvas ref={canvasRef} aria-label={`PDF page ${pdfPage}`} />
            {pdfDoc && pdfSize && (
              <FileInk
                id={id}
                page={pdfPage}
                pen={pen}
                edited={onEdited}
                turn={turnPdf}
                canTurn={false}
                hand={hand}
              />
            )}
          </div>
        ) : imgState ? (
          <div className="file-leaf" style={{ width: imgState.w, height: imgState.h }}>
            <img
              src={imgState.url}
              alt={title}
              width={imgState.w}
              height={imgState.h}
              style={{ width: imgState.w, height: imgState.h }}
              draggable={false}
            />
            <FileInk
              id={id}
              page={1}
              pen={pen}
              edited={onEdited}
              turn={turnPdf}
              canTurn={false}
              hand={hand}
            />
          </div>
        ) : (
          <div className="paper-desk-placeholder">Loading…</div>
        )}
      </div>
    </div>
  );
});

export function PaperDesk({ board, state, api, open, correct, packet, unfold, related }: PaperDeskProps) {
  const deskRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const hand = useRef(0);
  const [pen, setPen] = useState<Pen>({ mode: 'pen', color: COLORS[1][1], size: 3 });
  const [history, setHistory] = useState<Edit[]>([]);
  const [visibleIds, setVisibleIds] = useState<Set<string>>(() => new Set());
  const visibleRef = useRef<Set<string>>(visibleIds);
  visibleRef.current = visibleIds;

  const cacheRef = useRef<SyncCache>({
    scrollX: NaN,
    scrollY: NaN,
    zoom: NaN,
    worldEl: null,
    cardIdx: new Map(),
    itemState: new WeakMap(),
  });

  // Collect all image and PDF cards placed on this board.
  const papers = useMemo<PaperEntry[]>(() => {
    const posKey = posField(board);
    const deskKey = 'desk:' + board;
    const out: PaperEntry[] = [];
    for (const [id, fields] of state.fields) {
      const node = state.nodes.get(id);
      if (!node) continue;
      const isPdf = isBook(node);
      if (!isPdf && !isImageFile(node)) continue;
      const pos = parsePos(fields.get(posKey));
      if (!pos) continue;
      out.push({
        node,
        x: pos[0],
        y: pos[1],
        unfolded: fields.get(deskKey) === '1',
        isPdf,
      });
    }
    return out;
  }, [state, board]);

  const papersById = useMemo(() => new Map(papers.map((p) => [p.node.id, p])), [papers]);
  const papersByIdRef = useRef(papersById);
  papersByIdRef.current = papersById;

  const unfolded = useMemo(() => papers.filter((p) => p.unfolded), [papers]);
  const folded = useMemo(() => papers.filter((p) => !p.unfolded), [papers]);

  const sync = useCallback(
    (sceneElements?: readonly SceneCard[], appState?: TransformAppState) => {
      const ex = api.current;
      const world = worldRef.current;
      const desk = deskRef.current;
      if (!ex || !world || !desk) return;

      const cache = cacheRef.current;
      if (cache.worldEl !== world) {
        cache.worldEl = world;
        cache.scrollX = NaN;
        cache.scrollY = NaN;
        cache.zoom = NaN;
        cache.cardIdx.clear();
      }

      const st = appState ?? (ex.getAppState() as TransformAppState);
      const { scrollX, scrollY } = st;
      const z = st.zoom.value;
      if (scrollX !== cache.scrollX || scrollY !== cache.scrollY || z !== cache.zoom) {
        cache.scrollX = scrollX;
        cache.scrollY = scrollY;
        cache.zoom = z;
        world.style.transform = `translate(${scrollX * z}px,${scrollY * z}px) scale(${z})`;
      }

      const elements = sceneElements ?? (ex.getSceneElements() as unknown as readonly SceneCard[]);
      const vw = st.width ?? desk.clientWidth;
      const vh = st.height ?? desk.clientHeight;
      const margin = VIEW_MARGIN / Math.max(0.1, z);
      const viewLeft = -scrollX - margin;
      const viewTop = -scrollY - margin;
      const viewRight = -scrollX + vw / z + margin;
      const viewBottom = -scrollY + vh / z + margin;

      const byId = papersByIdRef.current;
      const nextVisible = new Set<string>();
      let rebuilt = false;
      const children = world.children;

      for (let i = 0; i < children.length; i++) {
        const el = children[i] as HTMLElement;
        const paperId = el.dataset.paperId;
        const unfoldId = el.dataset.unfoldFor;
        const id = paperId ?? unfoldId;
        if (!id) continue;
        const key = 'c:' + id;

        if (!rebuilt && elements[cache.cardIdx.get(key) ?? -1]?.id !== key) {
          cache.cardIdx.clear();
          for (let j = 0; j < elements.length; j++) {
            const k = elements[j].id;
            if (k.startsWith('c:')) cache.cardIdx.set(k, j);
          }
          rebuilt = true;
        }

        const card = elements[cache.cardIdx.get(key) ?? -1];
        const fallback = byId.get(id);
        let itemSt = cache.itemState.get(el);

        if ((card && card.isDeleted) || (!card && !fallback)) {
          if (!itemSt || !itemSt.hidden) {
            el.hidden = true;
            cache.itemState.set(el, { hidden: true, x: NaN, y: NaN });
          }
          continue;
        }

        const cx = card ? card.x : fallback!.x;
        const cy = card ? card.y : fallback!.y;
        const tx = cx;
        const ty = paperId ? cy + DESK_OFFSET_Y : cy;

        if (paperId) {
          const inView =
            tx + OVERLAY_W >= viewLeft &&
            tx <= viewRight &&
            ty + OVERLAY_H >= viewTop &&
            ty <= viewBottom;
          if (inView) nextVisible.add(paperId);
        }

        if (itemSt && !itemSt.hidden && itemSt.x === tx && itemSt.y === ty) continue;
        if (!itemSt || itemSt.hidden) el.hidden = false;
        el.style.transform = `translate(${tx}px,${ty}px)`;
        if (itemSt) {
          itemSt.hidden = false;
          itemSt.x = tx;
          itemSt.y = ty;
        } else {
          cache.itemState.set(el, { hidden: false, x: tx, y: ty });
        }
      }

      if (!sameSet(visibleRef.current, nextVisible)) {
        visibleRef.current = nextVisible;
        setVisibleIds(nextVisible);
      }
    },
    [api],
  );

  // Subscribe to Excalidraw's onChange and onScrollChange on mount (polling briefly if api.current mounts async).
  useEffect(() => {
    let live = true;
    let raf = 0;
    let unsubChange: (() => void) | undefined;
    let unsubScroll: (() => void) | undefined;

    const attach = () => {
      if (!live) return;
      const ex = api.current;
      if (!ex) {
        raf = requestAnimationFrame(attach);
        return;
      }
      sync();
      unsubChange = ex.onChange((elements, appState) => {
        sync(elements as unknown as readonly SceneCard[], appState as TransformAppState);
      });
      unsubScroll = ex.onScrollChange?.((scrollX, scrollY, zoom) => {
        sync(undefined, { scrollX, scrollY, zoom });
      });
    };
    attach();

    return () => {
      live = false;
      cancelAnimationFrame(raf);
      unsubChange?.();
      unsubScroll?.();
    };
  }, [api, board, sync]);

  // Sync positions whenever papers list changes.
  useLayoutEffect(() => {
    sync();
  }, [papers, sync]);

  // Clear undo history when switching boards.
  useEffect(() => {
    setHistory([]);
  }, [board]);

  // Forward wheel pan/zoom and single-finger touch pan over unfolded paper surfaces to Excalidraw.
  useEffect(() => {
    const world = worldRef.current;
    const desk = deskRef.current;
    if (!world || !desk) return;

    const onWheel = (e: WheelEvent) => {
      const ex = api.current;
      if (!ex) return;
      if (!(e.target instanceof Element) || !e.target.closest('.paper-desk-sheet')) return;
      e.preventDefault();
      const st = ex.getAppState();
      const z = st.zoom.value;
      if (e.ctrlKey || e.metaKey) {
        const rect = desk.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const nextZ = Math.min(30, Math.max(0.1, z * Math.exp(-e.deltaY * 0.01)));
        const scrollX = st.scrollX + sx * (1 / nextZ - 1 / z);
        const scrollY = st.scrollY + sy * (1 / nextZ - 1 / z);
        ex.updateScene({
          appState: { scrollX, scrollY, zoom: { value: nextZ as typeof st.zoom.value } },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      } else {
        ex.updateScene({
          appState: {
            scrollX: st.scrollX - e.deltaX / z,
            scrollY: st.scrollY - e.deltaY / z,
          },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }
    };

    let panTouch: { id: number; x: number; y: number; scrollX: number; scrollY: number; z: number; target: Element } | null = null;

    const onPointerDownCapture = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !e.isPrimary || hand.current % 2 === 1) return;
      if (!(e.target instanceof Element)) return;
      if (e.target.closest('button, select, input, a')) return;
      const surface = e.target.closest('.paper-desk-surface');
      if (!surface) return;
      const ex = api.current;
      if (!ex) return;
      const st = ex.getAppState();
      panTouch = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        scrollX: st.scrollX,
        scrollY: st.scrollY,
        z: st.zoom.value,
        target: surface,
      };
      e.stopPropagation();
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        /* ignore if capture unavailable */
      }
    };

    const onPointerMoveCapture = (e: PointerEvent) => {
      if (!panTouch || e.pointerId !== panTouch.id) return;
      const ex = api.current;
      if (!ex) return;
      e.stopPropagation();
      ex.updateScene({
        appState: {
          scrollX: panTouch.scrollX + (e.clientX - panTouch.x) / panTouch.z,
          scrollY: panTouch.scrollY + (e.clientY - panTouch.y) / panTouch.z,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    };

    const onPointerEndCapture = (e: PointerEvent) => {
      if (!panTouch || e.pointerId !== panTouch.id) return;
      e.stopPropagation();
      panTouch = null;
    };

    world.addEventListener('wheel', onWheel, { passive: false });
    world.addEventListener('pointerdown', onPointerDownCapture, true);
    world.addEventListener('pointermove', onPointerMoveCapture, true);
    world.addEventListener('pointerup', onPointerEndCapture, true);
    world.addEventListener('pointercancel', onPointerEndCapture, true);
    return () => {
      world.removeEventListener('wheel', onWheel);
      world.removeEventListener('pointerdown', onPointerDownCapture, true);
      world.removeEventListener('pointermove', onPointerMoveCapture, true);
      world.removeEventListener('pointerup', onPointerEndCapture, true);
      world.removeEventListener('pointercancel', onPointerEndCapture, true);
    };
  }, [api]);

  const onEdited = useCallback((edit: Edit) => {
    setHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), edit]);
  }, []);

  const handleUnfold = useCallback(
    (id: string) => {
      if (unfold) {
        unfold(id);
        return;
      }
      commit('user', [{ op: 'set', node: id, field: 'desk:' + board, value: '1' }]);
    },
    [board, unfold],
  );

  const handleCollapse = useCallback(
    (id: string) => {
      commit('user', [{ op: 'set', node: id, field: 'desk:' + board, value: '' }]);
    },
    [board],
  );

  const handleUndo = useCallback(() => {
    const last = history[history.length - 1];
    if (!last) return;
    commit('user', [{ op: 'revert', batch: last.batch }]);
    setHistory((prev) => prev.slice(0, -1));
  }, [history]);

  return (
    <div className="paper-desk" ref={deskRef}>
      <div className="paper-desk-world" ref={worldRef}>
        {folded.map((entry) => {
          const id = entry.node.id;
          const title = titleOf(state, entry.node);
          return (
            <div key={'u:' + id} className="paper-desk-unfold-wrap" data-unfold-for={id}>
              <button
                type="button"
                className="paper-desk-unfold"
                data-paper-id={id}
                aria-label={`Unfold ${title || 'paper'}`}
                title="Unfold on desk to write"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleUnfold(id);
                }}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 6l4 4 4-4" />
                </svg>
                <span>Unfold</span>
              </button>
            </div>
          );
        })}

        {unfolded.map((entry) => {
          const id = entry.node.id;
          const rawMembers = packet ? packet(id) : [id];
          const members = rawMembers.length ? rawMembers : [id];
          return (
            <PaperSheet
              key={id}
              entry={entry}
              title={titleOf(state, entry.node)}
              visible={visibleIds.has(id)}
              pen={pen}
              hand={hand}
              members={members}
              canJoin={!entry.isPdf && unfolded.some(other=>!other.isPdf&&!members.includes(other.node.id))}
              onEdited={onEdited}
              onOpen={open}
              onRelated={related}
              onCorrect={correct}
              onCollapse={handleCollapse}
            />
          );
        })}
      </div>

      {unfolded.some(p=>visibleIds.has(p.node.id)) && (
        <div className="paper-desk-toolbar" role="toolbar" aria-label="Paper desk annotation">
          {COLORS.map(([label, color]) => (
            <button
              key={color}
              type="button"
              className="btn swatch"
              aria-label={`${label} pen`}
              title={`${label} pen`}
              aria-pressed={pen.mode === 'pen' && pen.color === color}
              onClick={() => setPen((p) => ({ ...p, color, mode: 'pen' }))}
            >
              <i style={{ background: color }} />
            </button>
          ))}
          <select
            className="btn"
            aria-label="Paper pen width"
            value={pen.size}
            onChange={(e) => setPen((p) => ({ ...p, mode: 'pen', size: Number(e.target.value) }))}
          >
            <option value="1.8">Fine</option>
            <option value="3">Medium</option>
            <option value="5.5">Bold</option>
          </select>
          <button
            type="button"
            className="btn"
            aria-label="Paper eraser"
            aria-pressed={pen.mode === 'erase'}
            onClick={() => setPen((p) => ({ ...p, mode: p.mode === 'erase' ? 'pen' : 'erase' }))}
          >
            Eraser
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Undo paper mark"
            disabled={!history.length}
            onClick={handleUndo}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
