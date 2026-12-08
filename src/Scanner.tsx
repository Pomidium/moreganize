// The scanner: photograph a page, check the corners, keep it. The finding, flattening and cleaning are
// OSS-DocumentScanner's own code; the words are read on the device.
import { useEffect, useRef, useState } from "react";
import wasmUrl from "./scanner/core.wasm?url";
import { detect, crop, wholePicture, type Corners, type Pixels } from "./scanner/scan.ts";
import { bringScan } from "./world.ts";

type Page = { photo: HTMLCanvasElement; corners: Corners; found: boolean; clean: boolean };
const MAX = 2400; // a photo's long side, in pixels, as it is worked on

async function toCanvas(src: Blob | HTMLVideoElement): Promise<HTMLCanvasElement> {
  const bitmap = src instanceof Blob ? await createImageBitmap(src, { imageOrientation: "from-image" }) : src;
  const w = "videoWidth" in bitmap ? bitmap.videoWidth : bitmap.width, h = "videoHeight" in bitmap ? bitmap.videoHeight : bitmap.height;
  const k = Math.min(1, MAX / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const pixels = (c: HTMLCanvasElement): Pixels => c.getContext("2d")!.getImageData(0, 0, c.width, c.height);

async function flatten(p: Page): Promise<HTMLCanvasElement> {
  const out = await crop(pixels(p.photo), p.corners, p.clean, wasmUrl);
  const canvas = document.createElement("canvas");
  canvas.width = out.width; canvas.height = out.height;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
  return canvas;
}

export function Scanner(props: { onClose(): void; onSaved(ids: string[]): void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [current, setCurrent] = useState<Page | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [about, setAbout] = useState("");
  const [camera, setCamera] = useState<"asking" | "live" | "none">("asking");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLInputElement>(null);

  // The live camera, when the device offers one; otherwise the system camera through the photo button.
  useEffect(() => {
    let off = false;
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) { setCamera("none"); return; }
    media.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false })
      .then((s) => { if (off) { s.getTracks().forEach((t) => t.stop()); return; } stream.current = s; setCamera("live"); })
      .catch(() => setCamera("none"));
    return () => { off = true; stream.current?.getTracks().forEach((t) => t.stop()); };
  }, []);
  useEffect(() => { if (camera === "live" && video.current && !current) { video.current.srcObject = stream.current; void video.current.play().catch(() => {}); } }, [camera, current]);

  const take = async (src: Blob | HTMLVideoElement) => {
    setBusy("Finding the page…");
    try {
      const photo = await toCanvas(src);
      const found = await detect(pixels(photo), wasmUrl);
      setCurrent({ photo, corners: found ?? wholePicture(photo.width, photo.height), found: !!found, clean: true });
    } catch { setBusy("That picture could not be opened."); return; }
    setBusy("");
  };
  const takeMany = async (files: FileList | null) => {
    const list = [...(files ?? [])];
    if (!list.length) return;
    if (list.length === 1) return take(list[0]);
    setBusy("Finding the pages…"); // several pictures at once: each becomes a page with the corners that were found
    const more: Page[] = [];
    for (const f of list) { const photo = await toCanvas(f); const found = await detect(pixels(photo), wasmUrl); more.push({ photo, corners: found ?? wholePicture(photo.width, photo.height), found: !!found, clean: true }); }
    setPages((p) => [...p, ...more]); setBusy("");
  };

  // the flattened page under the current corners, shown small beside the photo
  useEffect(() => {
    if (!current) { setPreview(null); return; }
    let live = true;
    const t = window.setTimeout(() => void flatten(current).then((c) => { if (live) setPreview(c.toDataURL("image/jpeg", 0.7)); }).catch(() => {}), 120);
    return () => { live = false; window.clearTimeout(t); };
  }, [current]);

  const keep = () => { if (current) { setPages((p) => [...p, current]); setCurrent(null); } };
  const save = async () => {
    const all = current ? [...pages, current] : pages;
    if (!all.length) return;
    const ids: string[] = [];
    for (let i = 0; i < all.length; i++) {
      setBusy(`Reading page ${i + 1} of ${all.length}…`);
      const page = await flatten(all[i]);
      const blob = await new Promise<Blob>((ok) => page.toBlob((b) => ok(b!), "image/jpeg", 0.85));
      ids.push(await bringScan(blob, i + 1, all.length, ids[0], about));
    }
    props.onSaved(ids);
  };

  const count = pages.length + (current ? 1 : 0);
  return (
    <div className="scanner">
      <header>
        <span className="title">Scan</span>
        <span className="label">{busy || (current ? (current.found ? "Page found. Drag a corner if it is off." : "No page found: drag the corners onto it.") : count ? `${count} page${count === 1 ? "" : "s"} kept` : "Point at a page")}</span>
        <button className="btn plain" onClick={props.onClose}>Close</button>
      </header>
      <main>
        {current ? <CornerEditor page={current} onChange={(corners) => setCurrent({ ...current, corners })} /> : camera === "live" ? <video ref={video} playsInline muted /> : (
          <div className="empty">{camera === "asking" ? "Opening the camera…" : "Take a photo of a page, or choose pictures you already have."}</div>
        )}
        {current && preview && <img className="flat" src={preview} alt="The flattened page" />}
      </main>
      <footer>
        {current ? (
          <>
            <button className="btn" onClick={() => setCurrent(null)}>Retake</button>
            <button className={"btn" + (current.clean ? " on" : "")} onClick={() => setCurrent({ ...current, clean: !current.clean })}>{current.clean ? "Clean" : "Original"}</button>
            <button className="btn" onClick={keep} disabled={!!busy}>+ Another page</button>
          </>
        ) : (
          <>
            {camera === "live" && <button className="btn go shutter" disabled={!!busy} onClick={() => video.current && void take(video.current)}>Take</button>}
            <button className={"btn" + (camera === "live" ? "" : " go")} disabled={!!busy} onClick={() => shoot.current?.click()}>{camera === "live" ? "System camera" : "Take a photo"}</button>
            <button className="btn" disabled={!!busy} onClick={() => picker.current?.click()}>Choose pictures</button>
          </>
        )}
        {count > 0 && <input className="field" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="what is it? (optional)" autoComplete="off" aria-label="what it is" />}
        <button className="btn go" onClick={() => void save()} disabled={!count || !!busy}>Save{count ? ` ${count} page${count === 1 ? "" : "s"}` : ""}</button>
      </footer>
      <input ref={shoot} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void takeMany(e.target.files); e.target.value = ""; }} />
      <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(e) => { void takeMany(e.target.files); e.target.value = ""; }} />
    </div>
  );
}

/** The photo with the page's outline over it; each corner is a handle for a finger or the Pencil. */
function CornerEditor(props: { page: Page; onChange(c: Corners): void }) {
  const { photo, corners } = props.page;
  const box = useRef<HTMLDivElement>(null);
  const [url] = useState(() => photo.toDataURL("image/jpeg", 0.8));
  const drag = (i: number) => (e: React.PointerEvent) => {
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = box.current!.getBoundingClientRect();
      const x = Math.max(0, Math.min(photo.width, ((ev.clientX - r.left) / r.width) * photo.width));
      const y = Math.max(0, Math.min(photo.height, ((ev.clientY - r.top) / r.height) * photo.height));
      props.onChange(corners.map((c, k) => (k === i ? [Math.round(x), Math.round(y)] : c)) as Corners);
    };
    const up = () => { el.removeEventListener("pointermove", move as EventListener); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
    el.addEventListener("pointermove", move as EventListener); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };
  return (
    <div className="corners" ref={box} style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
      <img src={url} alt="The photo" draggable={false} />
      <svg viewBox={`0 0 ${photo.width} ${photo.height}`} preserveAspectRatio="none">
        <polygon points={corners.map((c) => c.join(",")).join(" ")} />
      </svg>
      {corners.map((c, i) => <div key={i} className="handle" data-corner={i} onPointerDown={drag(i)} style={{ left: `${(c[0] / photo.width) * 100}%`, top: `${(c[1] / photo.height) * 100}%` }} />)}
    </div>
  );
}
