// Writing by hand instead of typing: a strip to write on with the Pencil (or a finger). A moment after the pen lifts,
// the writing is read into text and put into the field it was opened for, where it can be checked.
import { useEffect, useRef, useState } from "react";
import { readWriting } from "./world.ts";
import { settings } from "./store.ts";

type Pt = [number, number];
export function HandPad(props: { label?: string; onText(text: string): void; onClose(): void; onEnter?(): void }) {
  const latest = useRef(props);
  latest.current = props; // the field written into can change while the pad stays open
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLDivElement>(null); // what the pen touches: not the canvas itself, because the whiteboard ends its text editing when any canvas is pressed
  const strokes = useRef<Pt[][]>([]);
  const timer = useRef(0);
  const [note, setNote] = useState(settings().key ? "Write here" : "Reading handwriting needs an AI key (Settings).");

  const paint = (c: HTMLCanvasElement, ink: string, paper: string | null, k: number) => {
    const g = c.getContext("2d")!;
    if (paper) { g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height); } else g.clearRect(0, 0, c.width, c.height);
    g.strokeStyle = ink; g.lineWidth = 2.4 * k; g.lineCap = "round"; g.lineJoin = "round";
    for (const s of strokes.current) { g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); if (s.length === 1) g.lineTo(s[0][0] * k + 0.1, s[0][1] * k); g.stroke(); }
  };
  useEffect(() => {
    const c = canvas.current!, t = surface.current!;
    const k = window.devicePixelRatio || 1;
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
    let drawing: number | null = null;
    const at = (e: PointerEvent): Pt => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const down = (e: PointerEvent) => { e.preventDefault(); if (drawing !== null && e.pointerType !== "pen") return; t.setPointerCapture(e.pointerId); drawing = e.pointerId; window.clearTimeout(timer.current); strokes.current.push([at(e)]); setNote(""); paint(c, "#e6e6e6", null, k); };
    const move = (e: PointerEvent) => { if (drawing !== e.pointerId) return; strokes.current[strokes.current.length - 1].push(at(e)); paint(c, "#e6e6e6", null, k); };
    const up = (e: PointerEvent) => { if (drawing !== e.pointerId) return; drawing = null; timer.current = window.setTimeout(read, 1300); }; // a pause means the line is finished
    const read = async () => {
      if (!strokes.current.length) return;
      if (!settings().key) { setNote("Reading handwriting needs an AI key (Settings)."); return; }
      setNote("Reading…");
      const out = document.createElement("canvas"); out.width = c.clientWidth * 2; out.height = c.clientHeight * 2;
      paint(out, "#111111", "#ffffff", 2); // dark ink on white paper reads best
      try {
        const text = await readWriting(out.toDataURL("image/png").split(",")[1]);
        if (text) { strokes.current = []; paint(c, "#e6e6e6", null, k); setNote("Write here"); latest.current.onText(text); } else setNote("Could not read that. Write it again, or type.");
      } catch (e) { setNote(e instanceof Error ? e.message : String(e)); }
    };
    t.addEventListener("pointerdown", down); t.addEventListener("pointermove", move); t.addEventListener("pointerup", up); t.addEventListener("pointercancel", up);
    return () => { window.clearTimeout(timer.current); t.removeEventListener("pointerdown", down); t.removeEventListener("pointermove", move); t.removeEventListener("pointerup", up); t.removeEventListener("pointercancel", up); observer.disconnect(); };
  }, []);
  const clear = () => { strokes.current = []; window.clearTimeout(timer.current); const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setNote("Write here"); };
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
