// Writing by hand instead of typing: a strip to write on with the Pencil (or a finger). A moment after the pen lifts,
// the writing is read into text and put into the field it was opened for, where it can be checked.
import { useLayoutEffect, useRef, useState } from "react";
import { readWriting } from "./world.ts";
import { settings } from "./store.ts";

type Pt = [number, number];
export function HandPad(props: { field: Field; label?: string; onText(text: string): void; onClose(): void; onEnter?(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLDivElement>(null); // what the pen touches: not the canvas itself, because the whiteboard ends its text editing when any canvas is pressed
  const strokes = useRef<Pt[][]>([]);
  const timer = useRef(0);
  const revision = useRef(0);
  const drawing = useRef<number | null>(null);
  const hint = settings().key ? "Write here" : "Reading handwriting needs an AI key (Settings).";
  const [note, setNote] = useState(hint);
  // A response belongs only to the exact ink and destination that requested it.
  const invalidate = () => { ++revision.current; window.clearTimeout(timer.current); };
  const clear = () => {
    invalidate();
    drawing.current = null;
    strokes.current = [];
    paint(canvas.current!, "#e6e6e6", null, window.devicePixelRatio || 1);
    setNote(hint);
  };

  const paint = (c: HTMLCanvasElement, ink: string, paper: string | null, k: number) => {
    const g = c.getContext("2d")!;
    if (paper) { g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height); } else g.clearRect(0, 0, c.width, c.height);
    g.strokeStyle = ink; g.lineWidth = 2.4 * k; g.lineCap = "round"; g.lineJoin = "round";
    for (const s of strokes.current) { g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); if (s.length === 1) g.lineTo(s[0][0] * k + 0.1, s[0][1] * k); g.stroke(); }
  };
  useLayoutEffect(() => {
    const c = canvas.current!, t = surface.current!;
    const k = window.devicePixelRatio || 1;
    clear();
    let width = c.clientWidth, height = c.clientHeight;
    const size = () => {
      const w = c.clientWidth, h = c.clientHeight;
      if (!w || !h) return;
      // Keep existing ink centered on expansion and in bounds on rotation.
      const scale = Math.min(1, w / width, h / height);
      for (const stroke of strokes.current) for (const p of stroke) {
        p[0] = (p[0] - width / 2) * scale + w / 2;
        p[1] = (p[1] - height / 2) * scale + h / 2;
      }
      width = w; height = h;
      c.width = w * k; c.height = h * k; paint(c, "#e6e6e6", null, k);
    };
    size();
    const observer = new ResizeObserver(size);
    observer.observe(c);
    const repaint = () => paint(c, "#e6e6e6", null, k);
    const at = (e: PointerEvent): Pt => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let started = 0;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      if (e.button !== 0) return;
      if (drawing.current !== null) {
        if (e.pointerType !== "pen") return;
        strokes.current.pop(); // Pencil takes priority over an incidental touch
      }
      invalidate();
      t.setPointerCapture(e.pointerId);
      started = e.timeStamp;
      drawing.current = e.pointerId;
      strokes.current.push([at(e)]);
      setNote("");
      repaint();
    };
    const move = (e: PointerEvent) => {
      if (drawing.current !== e.pointerId) return;
      const samples = e.getCoalescedEvents?.();
      for (const sample of samples?.length ? samples : [e]) strokes.current.at(-1)!.push(at(sample));
      repaint();
    };
    const finish = (e: PointerEvent) => {
      if (drawing.current !== e.pointerId) return;
      drawing.current = null;
      const stroke = strokes.current.at(-1)!;
      const [x0, y0] = stroke[0];
      // A resting tip can jitter. Keep dots on letters, not a lone press on a blank pad.
      const moved = stroke.some(([x, y]) => Math.hypot(x - x0, y - y0) >= 5);
      if (e.type !== "pointerup" || (!moved && (strokes.current.length === 1 || e.timeStamp - started > 350))) {
        strokes.current.pop();
        repaint();
        setNote(strokes.current.length ? "Continue writing" : hint);
        if (!strokes.current.length || e.type !== "pointerup") return;
      }
      timer.current = window.setTimeout(read, 1300);
    };
    const read = async () => {
      if (!strokes.current.length || drawing.current !== null) return;
      const current = revision.current;
      if (!settings().key) { setNote("Reading handwriting needs an AI key (Settings)."); return; }
      setNote("Reading…");
      const out = document.createElement("canvas"); out.width = c.clientWidth * 2; out.height = c.clientHeight * 2;
      paint(out, "#111111", "#ffffff", 2); // dark ink on white paper reads best
      try {
        const text = await readWriting(out.toDataURL("image/png").split(",")[1]);
        if (current !== revision.current) return;
        if (text) { clear(); props.onText(text); }
        else setNote("Could not read that. Write it again, or type.");
      } catch (e) {
        if (current === revision.current) setNote(e instanceof Error ? e.message : String(e));
      }
    };
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    t.addEventListener("pointerdown", down, options);
    t.addEventListener("pointermove", move, options);
    t.addEventListener("pointerup", finish, options);
    t.addEventListener("pointercancel", finish, options);
    t.addEventListener("lostpointercapture", finish, options);
    t.addEventListener("contextmenu", e => e.preventDefault(), options);
    return () => { invalidate(); listeners.abort(); observer.disconnect(); };
  }, [props.field]);
  return (
    // pressing anything on the pad must not take the cursor out of the field being written into
    <div className="handpad" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      <canvas ref={canvas} />
      <div ref={surface} className="surface" aria-label="write here" />
      <span className="note">{note}{props.label ? <i> · into: {props.label}</i> : null}</span>
      <span className="row">
        <button type="button" className="btn plain" onClick={clear}>Clear</button>
        {props.onEnter && <button type="button" className="btn plain" aria-label="enter" title="Enter" onClick={() => props.onEnter?.()}>↵</button>}
        <button type="button" className="btn plain" onClick={props.onClose}>Close</button>
      </span>
    </div>
  );
}

type Field = HTMLInputElement | HTMLTextAreaElement;
/** A place where text is typed (not a password, a checkbox or a file). */
export function isTextField(t: EventTarget | null): t is Field {
  if (t instanceof HTMLTextAreaElement) return !t.readOnly && !t.disabled;
  return t instanceof HTMLInputElement && ["text", "search", "url", "email", "tel", "number", ""].includes(t.getAttribute("type") ?? "") && !t.readOnly && !t.disabled;
}
/** Put text into a field as if it had been typed there (so the app, and the whiteboard's own text tool, see it). */
export function typeInto(el: Field, text: string): boolean {
  if (!el.isConnected) return false;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const v = el.value;
  let a = v.length, b = v.length;
  try { a = el.selectionStart ?? v.length; b = el.selectionEnd ?? v.length; } catch { /* a number field has no cursor: at the end */ }
  const before = v.slice(0, a), gap = before && !/\s$/.test(before) ? " " : "";
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, before + gap + text + v.slice(b));
  try { el.setSelectionRange((before + gap + text).length, (before + gap + text).length); } catch { /* as above */ }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}
export const nameOf = (el: Field) => (el.getAttribute("aria-label") || el.getAttribute("placeholder") || (el.classList.contains("excalidraw-wysiwyg") ? "text on the board" : "this field")).slice(0, 40);
