import { CaptureUpdateAction, mutateElement, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { recognize } from "./hold.ts";

// Safari supplies intermediate Pencil positions together on a single animation frame.
// Keep Excalidraw's own down/up, pressure renderer, history and file format.
export function pencil(el: HTMLElement, api: () => ExcalidrawImperativeAPI | null) {
  let start: PointerEvent | undefined;
  let tapping = false;
  let timer = 0, anchor: PointerEvent | undefined;
  let snap: ReturnType<typeof recognize>;
  type Stroke = Extract<ReturnType<ExcalidrawImperativeAPI['getAppState']>['newElement'], { type: 'freedraw' }>;
  const reset = () => {
    window.clearTimeout(timer);
    anchor = undefined;
    snap = undefined;
    start = undefined;
  };
  const preview = (stroke: Stroke, end: readonly [number, number]) => {
    if (!snap) return;
    const points = snap.preview(end) as Stroke['points'];
    // An unfinished freehand path is streamlined towards the tip. With only
    // three line samples this leaves ~30% of the line missing until lift.
    // Render each fitted outline as a complete stroke, even while resizing.
    mutateElement(stroke, { points, pressures: points.map(() => 0.5), simulatePressure: false, lastCommittedPoint: points.at(-1)! });
  };
  const hold = (e: PointerEvent, stroke: Stroke) => {
    if (anchor && Math.hypot(e.clientX - anchor.clientX, e.clientY - anchor.clientY) <= 4) return;
    anchor = e;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const state = api()?.getAppState();
      if (!start || state?.newElement !== stroke || document.hidden) return;
      snap = recognize(stroke.points, state.zoom.value);
      if (snap) preview(stroke, stroke.points.at(-1)!);
    }, 480);
  };
  let dot: { x: number; y: number; time: number; id: string } | undefined;
  const down = (e: PointerEvent) => {
    if (e.pointerType !== "pen" || e.button !== 0 || !(e.target instanceof HTMLCanvasElement) ||
        !e.target.matches("canvas.interactive") || api()?.getAppState().activeTool.type !== "freedraw") {
      dot = undefined;
      return;
    }
    reset();
    start = e;
    tapping = true;
  };
  const move = (e: PointerEvent) => {
    if (!start || start.pointerId !== e.pointerId) return;
    const state = api()?.getAppState(), stroke = state?.newElement;
    if (!state || stroke?.type !== "freedraw") return;
    if (snap) {
      e.stopPropagation();
      const pos = viewportCoordsToSceneCoords(e, state);
      preview(stroke, [pos.x - stroke.x, pos.y - stroke.y]);
      return;
    }
    const points = [...stroke.points], pressures = [...stroke.pressures];
    type Point = typeof points[number];
    const batch = e.getCoalescedEvents?.();
    for (const sample of batch?.length ? batch : [e]) {
      if (Math.hypot(sample.clientX - start.clientX, sample.clientY - start.clientY) > 3) tapping = false;
      if (!tapping) hold(sample, stroke);
      const scene = viewportCoordsToSceneCoords(sample, state);
      const x = scene.x - stroke.x, y = scene.y - stroke.y;
      const b = points.at(-1)!, a = points.at(-2);
      if (x === b[0] && y === b[1]) continue;
      // Smooth the previous sample only on forward motion. Preserve corners,
      // cap the correction at one screen pixel, and never drag the tip behind.
      if (a && (b[0] - a[0]) * (x - b[0]) + (b[1] - a[1]) * (y - b[1]) > 0) {
        const dx = a[0] + x - 2 * b[0], dy = a[1] + y - 2 * b[1];
        const k = Math.min(0.22, 1 / (state.zoom.value * Math.hypot(dx, dy)));
        points[points.length - 1] = [b[0] + k * dx, b[1] + k * dy] as Point;
      }
      points.push([x, y] as Point);
      if (!stroke.simulatePressure) pressures.push(0.35 * pressures.at(-1)! + 0.65 * sample.pressure);
    }
    // Replace the built-in throttled move (one point per frame), not the lift.
    e.stopPropagation();
    if (points.length !== stroke.points.length) mutateElement(stroke, { points, pressures });
  };
  const up = (e: PointerEvent) => {
    if (!start || start.pointerId !== e.pointerId) return;
    const first = start, ex = api(), stroke = ex?.getAppState().newElement;
    if (snap && stroke?.type === 'freedraw' && e.type === 'pointerup') {
      // Excalidraw appends the raw lift point on pointerup. Keep the preview
      // instead, so a snapped edge doesn't acquire a little hook on release.
      const { points, pressures } = stroke;
      window.addEventListener('pointerup', () => {
        if (stroke === ex?.getSceneElements().find(s => s.id === stroke.id)) {
          mutateElement(stroke, { points, pressures, lastCommittedPoint: points.at(-1)! });
        }
      }, { once: true });
    }
    reset();
    const prev = dot;
    dot = undefined;
    if (!ex || stroke?.type !== "freedraw" || e.type !== "pointerup" || !tapping ||
        e.timeStamp - first.timeStamp > 180 || Math.hypot(e.clientX - first.clientX, e.clientY - first.clientY) > 3) return;
    if (!prev || e.timeStamp - prev.time > 330 || Math.hypot(first.clientX - prev.x, first.clientY - prev.y) > 12) {
      dot = { x: first.clientX, y: first.clientY, time: e.timeStamp, id: stroke.id };
      return;
    }
    // Wait for the board's pointerup to finish before retiring just the two tap marks.
    window.setTimeout(() => {
      if (!el.isConnected || api() !== ex) return;
      const all = ex.getSceneElementsIncludingDeleted();
      if (!all.some(s => s.id === prev.id && !s.isDeleted)) return;
      ex.updateScene({ elements: all.filter(s => s.id !== prev.id && s.id !== stroke.id), captureUpdate: CaptureUpdateAction.NEVER });
      ex.setActiveTool({ type: "eraser" });
    }, 0);
  };
  el.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
  return () => {
    reset();
    el.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
  };
}
