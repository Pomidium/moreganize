// Writing a request by hand: a strip to write on with the Pencil (or a finger). A moment after the pen lifts, the
// writing is read into text and put in the ask box, where it can be checked before it is sent.
import { useEffect, useRef, useState } from "react";
import { readWriting } from "./world.ts";
import { settings } from "./store.ts";

type Pt = [number, number];
export function HandPad(props: { onText(text: string): void; onClose(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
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
    const c = canvas.current!;
    const k = window.devicePixelRatio || 1;
    const size = () => { c.width = c.clientWidth * k; c.height = c.clientHeight * k; paint(c, "#e6e6e6", null, k); };
    size();
    let drawing = false;
    const at = (e: PointerEvent): Pt => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const down = (e: PointerEvent) => { e.preventDefault(); c.setPointerCapture(e.pointerId); drawing = true; window.clearTimeout(timer.current); strokes.current.push([at(e)]); setNote(""); paint(c, "#e6e6e6", null, k); };
    const move = (e: PointerEvent) => { if (!drawing) return; strokes.current[strokes.current.length - 1].push(at(e)); paint(c, "#e6e6e6", null, k); };
    const up = () => { if (!drawing) return; drawing = false; timer.current = window.setTimeout(read, 1300); }; // a pause means the line is finished
    const read = async () => {
      if (!strokes.current.length) return;
      if (!settings().key) { setNote("Reading handwriting needs an AI key (Settings)."); return; }
      setNote("Reading…");
      const out = document.createElement("canvas"); out.width = c.clientWidth * 2; out.height = c.clientHeight * 2;
      paint(out, "#111111", "#ffffff", 2); // dark ink on white paper reads best
      try {
        const text = await readWriting(out.toDataURL("image/png").split(",")[1]);
        if (text) { strokes.current = []; props.onText(text); } else setNote("Could not read that. Write it again, or type.");
      } catch (e) { setNote(e instanceof Error ? e.message : String(e)); }
    };
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move); c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up); window.addEventListener("resize", size);
    return () => { window.clearTimeout(timer.current); c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move); c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up); window.removeEventListener("resize", size); };
  }, []);
  return (
    <div className="handpad">
      <canvas ref={canvas} aria-label="write your request" />
      <span className="note">{note}</span>
      <span className="row"><button type="button" className="btn plain" onClick={() => { strokes.current = []; window.clearTimeout(timer.current); const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setNote("Write here"); }}>Clear</button>
        <button type="button" className="btn plain" onClick={props.onClose}>Type</button></span>
    </div>
  );
}
