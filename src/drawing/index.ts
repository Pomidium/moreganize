import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { pencil } from "./pencil.ts";

export const drawingDefaults = { viewBackgroundColor: "transparent", currentItemRoughness: 0, currentItemStrokeWidth: 1, currentItemFontFamily: 6 } as const;
export const drawingUI = { canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, changeViewBackgroundColor: false, saveAsImage: true, clearCanvas: false } } as const;
export { papers } from "./papers.ts";

/**
 * Dots behind the board, so that moving and zooming can be seen. The canvas is see-through and the dots are the
 * wrapper's background, moved with the board: one dot every 24 board units, doubled while they would crowd.
 */
export function dots(el: HTMLElement | null, scrollX: number, scrollY: number, zoom: number) {
  if (!el) return;
  let gap = 24 * zoom;
  while (gap < 14) gap *= 2;
  el.style.backgroundSize = `${gap}px ${gap}px`;
  el.style.backgroundPosition = `${scrollX * zoom - gap / 2}px ${scrollY * zoom - gap / 2}px`;
}

// Pen mode leaves a single finger free to pan. Keep Excalidraw's two-finger gestures.
export function attachDrawing(el: HTMLElement, api: () => ExcalidrawImperativeAPI | null) {
  const removePencil = pencil(el, api);
  const fingers = new Map<number, { x: number; y: number }>();
  const down = (e: PointerEvent) => { if (e.pointerType === "touch" && e.target instanceof HTMLCanvasElement) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: PointerEvent) => {
    const was = fingers.get(e.pointerId), ex = api();
    if (!was || !ex) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = ex.getAppState();
    if (fingers.size !== 1 || s.newElement?.type === "freedraw" || !s.penMode || ["selection", "text", "image"].includes(s.activeTool.type)) return;
    ex.updateScene({ appState: { scrollX: s.scrollX + (e.clientX - was.x) / s.zoom.value, scrollY: s.scrollY + (e.clientY - was.y) / s.zoom.value }, captureUpdate: CaptureUpdateAction.NEVER });
  };
  const up = (e: PointerEvent) => { fingers.delete(e.pointerId); };
  el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  return () => { removePencil(); el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
}
