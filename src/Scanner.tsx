import { useEffect, useRef, useState } from "react";
import wasmUrl from "./scanner/core.wasm?url";
import { detect, crop, type Corners } from "./scanner/scan.ts";
import { evenPaper, usable } from "./scanner/sheet.ts";
import {
  clearSessionDraft,
  computeProgress,
  failureSummary,
  fileSeparateSheets,
  getSessionDraft,
  savedIdsOf,
  setSessionDraft,
  type Filter,
  type SaveMode,
  type ScanPage,
  type StackProgress,
} from "./scanner/stack.ts";
import { scanAsPdf } from "../kernel/policy.generated.ts";
import { ensureSaved } from "./store.ts";
import { bringScan, readPage } from "./world.ts";

const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error("Could not encode photo."))), "image/jpeg", quality),
  );
const pixels = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function full(w: number, h: number): Corners {
  return [[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]];
}

// Only the page being processed needs a full-sized canvas, even for a large batch.
async function capture(src: Blob | HTMLVideoElement): Promise<ScanPage> {
  const img = src instanceof Blob ? await createImageBitmap(src, { imageOrientation: "from-image" }) : src;
  const w = "videoWidth" in img ? img.videoWidth : img.width,
    h = "videoHeight" in img ? img.videoHeight : img.height;
  const scale = Math.min(1, 2400 / Math.max(w, h));
  const width = Math.round(w * scale),
    height = Math.round(h * scale);
  const photo = canvas(width, height),
    small = canvas(96, Math.max(1, Math.round((96 * height) / width)));
  try {
    if (Math.min(width, height) < 20) throw Error("Photo too small.");
    photo.getContext("2d")!.drawImage(img, 0, 0, width, height);
    small.getContext("2d")!.drawImage(photo, 0, 0, small.width, small.height);
    const corners = await detect(pixels(photo), wasmUrl);
    const found = !!corners && usable(corners);
    const source = src instanceof Blob && scale === 1 ? src : await jpeg(photo, 0.96);
    return {
      id: crypto.randomUUID(),
      source,
      width,
      height,
      thumb: small.toDataURL("image/jpeg", 0.75),
      corners: found ? corners : full(width, height),
      found,
      filter: "Sheet",
      turns: 0,
      status: "pending",
    };
  } finally {
    if ("close" in img) img.close();
    photo.width = small.width = 0;
  }
}

async function flatten(p: ScanPage, preview = false) {
  if (!usable(p.corners)) throw Error("Check the corners.");
  const img = await createImageBitmap(p.source, { imageOrientation: "from-image" });
  const c = canvas(p.width, p.height);
  try {
    c.getContext("2d")!.drawImage(img, 0, 0);
    img.close();
    const pts = p.corners.map((_, i) => p.corners[(i + 4 - p.turns) % 4]);
    const out = await crop(pixels(c), pts, p.filter === "Clean", wasmUrl);
    if (p.filter === "Sheet") evenPaper(out);
    c.width = out.width;
    c.height = out.height;
    c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
    return await jpeg(c, preview ? 0.74 : 0.91);
  } finally {
    img.close();
    c.width = 0;
  }
}

export function Scanner(props: {
  onClose(): void;
  onSaved(id: string, count: number, pdf: boolean): void;
  onSeparated?(ids: string[]): void;
}) {
  const initialDraft = useRef(getSessionDraft()).current;
  const [pages, setPages] = useState<ScanPage[]>(() => initialDraft?.pages ?? []);
  const [index, select] = useState(() =>
    initialDraft ? Math.min(initialDraft.index, initialDraft.pages.length - 1) : -1,
  );
  const current = pages[index];
  const [busy, setBusy] = useState("");
  const [warning, warn] = useState(() => initialDraft?.warning ?? "");
  const [enlarged, enlarge] = useState(false);
  const [preview, setPreview] = useState("");
  const [about, setAbout] = useState(() => initialDraft?.about ?? "");
  const [singlePdf, setSinglePdf] = useState(() => initialDraft?.singlePdf ?? false);
  const [mode, setMode] = useState<SaveMode>(() => initialDraft?.mode ?? "packet");
  const [packetCommittedId, setPacketCommittedId] = useState(() => initialDraft?.packetCommittedId ?? "");
  const [progress, setProgress] = useState<StackProgress>(() => computeProgress(initialDraft?.pages ?? []));
  const [camera, setCamera] = useState<"asking" | "live" | "none">("asking");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLInputElement>(null);

  const count = pages.length;
  const savedIds = savedIdsOf(pages);
  const savedCount = pages.filter(p=>p.status==='saved').length;
  const separateCommitted = pages.some(p=>!!p.committedId);
  const failedCount = pages.filter((p) => p.status === "failed").length;
  const remainingCount = count - savedCount;
  const isSeparate = (count > 1 && mode === "separate") || separateCommitted;
  const pdf = !isSeparate && scanAsPdf(count, singlePdf);
  const hasRecoverable = savedCount > 0 || failedCount > 0 || !!packetCommittedId;
  const locked = !!packetCommittedId || !!current && (current.status === "saved" || !!current.committedId);

  // Keep any partially-failed queue recoverable within the current session.
  useEffect(() => {
    if (hasRecoverable) {
      setSessionDraft({
        pages,
        index,
        about,
        singlePdf,
        mode: isSeparate ? "separate" : mode,
        packetCommittedId: packetCommittedId || undefined,
        warning,
      });
    } else if (!count) {
      clearSessionDraft();
    }
  }, [hasRecoverable, pages, index, about, singlePdf, mode, isSeparate, packetCommittedId, warning, count]);

  // The live camera, when the device offers one; otherwise the system camera through the photo button.
  useEffect(() => {
    let off = false;
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      setCamera("none");
      return;
    }
    media
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false })
      .then((s) => {
        if (off) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = s;
        setCamera("live");
      })
      .catch(() => setCamera("none"));
    return () => {
      off = true;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(() => {
    if (camera === "live" && video.current && !current) {
      video.current.srcObject = stream.current;
      void video.current.play().catch(() => {});
    }
  }, [camera, current]);

  useEffect(() => {
    setPreview("");
    if (!current || busy || !usable(current.corners)) return;
    let live = true,
      url = "";
    const timer = setTimeout(
      () =>
        void flatten(current, true)
          .then((blob) => {
            if (live) setPreview((url = URL.createObjectURL(blob)));
          })
          .catch(() => {
            if (live) warn("Preview unavailable. Try Full page or another photo.");
          }),
      180,
    );
    return () => {
      live = false;
      clearTimeout(timer);
      if (url) requestAnimationFrame(() => URL.revokeObjectURL(url));
    };
  }, [current, busy]);

  const finishSeparated = (ids: string[]) => {
    clearSessionDraft();
    if (props.onSeparated) props.onSeparated(ids);
    else if (ids.length) props.onSaved(ids[0], ids.length, false);
    else props.onClose();
  };

  const add = async (sources: (File | HTMLVideoElement)[]) => {
    if (!sources.length || busy || packetCommittedId) return;
    warn("");
    const added: ScanPage[] = [];
    let failed = 0;
    try {
      for (const [i, src] of sources.entries()) {
        setBusy(`Finding page ${i + 1} of ${sources.length}…`);
        try {
          added.push(await capture(src));
        } catch {
          failed++;
        }
      }
      if (added.length) {
        const next = [...pages, ...added];
        setPages(next);
        setProgress(computeProgress(next));
        select(pages.length);
      }
      if (failed) warn(`${failed} photo(s) could not be opened. Check the page count and try again.`);
    } finally {
      setBusy("");
    }
  };

  const update = (patch: Partial<ScanPage>) => {
    if (!current || locked) return;
    warn("");
    setPages((list) =>
      list.map((p) => (p.id === current.id ? { ...p, ...patch, status: "pending", error: undefined } : p)),
    );
  };
  const move = (step: number) => {
    if (!current || locked) return;
    const list = pages.slice();
    list.splice(index, 1);
    list.splice(index + step, 0, current);
    setPages(list);
    select(index + step);
  };
  const remove = () => {
    if (!current || locked) return;
    const next = pages.filter((p) => p !== current);
    setPages(next);
    setProgress(computeProgress(next));
    select(Math.min(count - 2, index));
    warn("");
  };

  const close = () => {
    if (hasRecoverable) {
      if (isSeparate && remainingCount === 0 && savedCount > 0) {
        finishSeparated(savedIds);
        return;
      }
      setSessionDraft({
        pages,
        index,
        about,
        singlePdf,
        mode: isSeparate ? "separate" : mode,
        packetCommittedId: packetCommittedId || undefined,
        warning,
      });
      props.onClose();
      return;
    }
    if (!count || confirm("Discard these unsaved scans?")) {
      clearSessionDraft();
      props.onClose();
    }
  };

  const discardRemaining = () => {
    const prompt = savedCount > 0 ? "Discard the remaining unsaved sheets?" : "Discard these unsaved scans?";
    if (!confirm(prompt)) return;
    clearSessionDraft();
    if (savedIds.length) finishSeparated(savedIds);
    else props.onClose();
  };

  const save = async () => {
    if (!count || busy) return;
    if (isSeparate) {
      if (remainingCount === 0 && savedCount > 0) {
        finishSeparated(savedIds);
        return;
      }
      const bad = pages.findIndex((p) => p.status !== "saved" && !p.committedId && !usable(p.corners));
      if (bad >= 0) {
        select(bad);
        warn(`Check the corners on page ${bad + 1}.`);
        return;
      }
      warn("");
      const result = await fileSeparateSheets(pages, about, {
        flatten: (p) => flatten(p),
        readPage,
        bringScan,
        ensureSaved,
        onPages: (next) => {
          setPages(next);
          setProgress(computeProgress(next));
        },
        onProgress: (prog, label) => {
          setProgress(prog);
          setBusy(label);
        },
      });
      setBusy("");
      setPages(result.pages);
      setProgress(computeProgress(result.pages));
      if (result.failedIndex >= 0) {
        const msg = failureSummary(result.pages, result.failedIndex);
        select(result.failedIndex);
        warn(msg);
        setSessionDraft({
          pages: result.pages,
          index: result.failedIndex,
          about,
          singlePdf,
          mode: "separate",
          warning: msg,
        });
      } else {
        finishSeparated(result.savedIds);
      }
      return;
    }

    const bad = pages.findIndex((p) => !usable(p.corners));
    if (bad >= 0) {
      select(bad);
      warn(`Check the corners on page ${bad + 1}.`);
      return;
    }
    warn("");
    let committed = packetCommittedId;
    try {
      if (!committed) {
        const images: Blob[] = [],
          reads: Awaited<ReturnType<typeof readPage>>[] = [];
        for (const [i, p] of pages.entries()) {
          setBusy(`Reading page ${i + 1} of ${count}…`);
          const image = await flatten(p);
          images.push(image);
          reads.push(await readPage(image));
        }
        setBusy(pdf ? "Saving one PDF…" : "Saving photo…");
        const file = pdf ? await (await import("./scanner/document.ts")).documentPdf(images) : images[0];
        committed = await bringScan(file, reads, about);
        setPacketCommittedId(committed);
      } else {
        setBusy(pdf ? "Finishing PDF save…" : "Finishing photo save…");
      }
      await ensureSaved("Scan");
      clearSessionDraft();
      props.onSaved(committed, count, pdf);
    } catch {
      const msg = "Could not finish saving. Your pages are still here. Check storage and try again.";
      setBusy("");
      warn(msg);
      setPages(pages.map(p=>({...p,status:"failed"})));
      setSessionDraft({
        pages,
        index,
        about,
        singlePdf,
        mode,
        packetCommittedId: committed || undefined,
        warning: msg,
      });
    }
  };

  useEffect(() => {
    enlarge(false);
  }, [current, busy]);
  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    void add([...(e.target.files ?? [])]);
    e.target.value = "";
  };

  const pageStatusText = !current
    ? count
      ? `${count} kept · Add a page or save`
      : "Point at a page"
    : current.status === "saved"
      ? `Page ${index + 1} of ${count} · Saved.`
      : current.status === "failed"
        ? `Page ${index + 1} of ${count} · Could not save. Check storage and retry.`
        : `Page ${index + 1} of ${count} · ` +
          (!usable(current.corners)
            ? "Corners overlap or crop too small."
            : current.found
              ? "Page found. Drag a corner to adjust."
              : "Check the edges. Drag corners to crop.");

  const saveLabel = !isSeparate
    ? pdf
      ? `Save PDF · ${count}`
      : "Save photo"
    : remainingCount === 0 && savedCount > 0
      ? `Done · ${savedCount} saved`
      : savedCount > 0
        ? `Retry ${remainingCount} sheet${remainingCount === 1 ? "" : "s"}`
        : `Save ${count} sheets`;

  return (
    <div
      className="scanner"
      data-mode={count <= 1 && !savedCount ? "single" : isSeparate ? "separate" : "packet"}
      data-progress={isSeparate ? `${progress.saved}/${progress.total}` : undefined}
    >
      <header>
        <span className="title">Scan</span>
        <span role="status" className="label">
          {busy || warning || pageStatusText}
          {!busy && hasRecoverable && remainingCount>0 && ' Keep this tab open until saved.'}
        </span>
        {hasRecoverable && remainingCount > 0 && (
          <button className="btn plain" disabled={!!busy} onClick={discardRemaining}>
            Discard
          </button>
        )}
        <button className="btn plain" disabled={!!busy} onClick={close}>
          Close
        </button>
      </header>
      <main className={enlarged ? "reviewing" : ""} style={{ pointerEvents: busy ? "none" : undefined }}>
        {current ? (
          <CornerEditor key={current.id} page={current} locked={locked} onChange={(corners) => update({ corners })} />
        ) : camera === "live" ? (
          <video ref={video} playsInline muted />
        ) : (
          <div className="empty">
            {camera === "asking"
              ? "Opening the camera…"
              : "Take a photo or choose pictures. Save multiple pages as one PDF or separate sheets."}
          </div>
        )}
        {enlarged && preview && (
          <button className="scan-zoom" aria-label="Close preview" onClick={() => enlarge(false)}>
            <img src={preview} alt="Corrected page" />
            <span className="btn">Back to crop</span>
          </button>
        )}
        {current &&
          (preview ? (
            <img className="flat" src={preview} alt="The flattened page" />
          ) : (
            <div className="flat" style={{ visibility: "hidden" }} />
          ))}
      </main>
      <fieldset disabled={!!busy} className="scan-controls">
        {count > 0 && (
          <div className="scan-strip">
            <div className="scan-pages">
              {pages.map((p, i) => (
                <button
                  key={p.id}
                  data-state={p.status ?? "pending"}
                  aria-label={`Page ${i + 1}${p.status === "saved" ? " (saved)" : p.status === "failed" ? " (failed)" : ""}`}
                  aria-pressed={index === i}
                  className={"btn" + (index === i ? " on" : "")}
                  onClick={() => {
                    select(i);
                    if (!hasRecoverable) warn("");
                  }}
                >
                  <img src={p.thumb} alt="" style={{ transform: `rotate(${p.turns * 90}deg)` }} />
                  {i + 1}
                  {p.status === "saved" ? " ✓" : p.status === "failed" || !usable(p.corners) || !p.found ? " !" : ""}
                </button>
              ))}
            </div>
            {current && count > 1 && (
              <>
                <button className="btn" aria-label="Move earlier" disabled={!index || locked} onClick={() => move(-1)}>
                  ←
                </button>
                <button
                  className="btn"
                  aria-label="Move later"
                  disabled={index === count - 1 || locked}
                  onClick={() => move(1)}
                >
                  →
                </button>
              </>
            )}
            {current && (
              <button className="btn" disabled={locked} onClick={remove}>
                {count > 1 ? "Remove" : "Retake"}
              </button>
            )}
          </div>
        )}
        <footer>
          {current ? (
            <>
              <button className="btn" disabled={!preview} onClick={() => enlarge(true)}>
                Preview
              </button>
              <select
                aria-label="Page filter"
                className="btn"
                disabled={locked}
                value={current.filter}
                onChange={(e) => update({ filter: e.target.value as Filter })}
              >
                <option>Sheet</option>
                <option>Clean</option>
                <option>Original</option>
              </select>
              <button className="btn" disabled={locked} onClick={() => update({ turns: (current.turns + 1) % 4 })}>
                Rotate
              </button>
              <button
                className="btn"
                disabled={locked}
                onClick={() => update({ corners: full(current.width, current.height), found: true })}
              >
                Full page
              </button>
              <button
                className="btn"
                disabled={!!packetCommittedId}
                onClick={() => {
                  select(-1);
                  if (!hasRecoverable) warn("");
                }}
              >
                + Another page
              </button>
            </>
          ) : (
            <>
              {camera === "live" && (
                <button className="btn go shutter" onClick={() => video.current && void add([video.current])}>
                  Take
                </button>
              )}
              <button className="btn" onClick={() => shoot.current?.click()}>
                {camera === "live" ? "System camera" : "Take a photo"}
              </button>
              <button className="btn" onClick={() => picker.current?.click()}>
                Choose pictures
              </button>
            </>
          )}
          {count > 0 && (
            <>
              <input
                className="field"
                disabled={!!packetCommittedId || separateCommitted}
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                placeholder={isSeparate ? "Note for each sheet (optional)" : "Document name (optional)"}
                aria-label="what it is"
              />
              {count === 1 && !separateCommitted ? (
                <select
                  className="btn"
                  aria-label="Save as"
                  disabled={!!packetCommittedId}
                  value={pdf ? "PDF" : "Photo"}
                  onChange={(e) => setSinglePdf(e.target.value === "PDF")}
                >
                  <option>Photo</option>
                  <option>PDF</option>
                </select>
              ) : (
                <select
                  className="btn"
                  aria-label="Save as"
                  disabled={separateCommitted || !!packetCommittedId}
                  value={isSeparate ? "separate" : "packet"}
                  onChange={(e) => setMode(e.target.value as SaveMode)}
                >
                  <option value="packet">One PDF</option>
                  <option value="separate">Separate sheets</option>
                </select>
              )}
              <button className="btn go" onClick={save}>
                {saveLabel}
              </button>
            </>
          )}
        </footer>
      </fieldset>
      <input ref={shoot} type="file" accept="image/*" capture="environment" hidden onChange={choose} />
      <input ref={picker} type="file" accept="image/*" multiple hidden onChange={choose} />
    </div>
  );
}
/** The photo with the page's outline over it; each corner is a handle for a finger or the Pencil. */
function CornerEditor(props: { page: ScanPage; locked?: boolean; onChange(c: Corners): void }) {
  const photo = props.page,
    { corners } = photo;
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(photo.source);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo.source]);
  const drag = (i: number) => (e: React.PointerEvent) => {
    if (props.locked) return;
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = box.current!.getBoundingClientRect();
      const x = Math.max(0, Math.min(photo.width, ((ev.clientX - r.left) / r.width) * photo.width));
      const y = Math.max(0, Math.min(photo.height, ((ev.clientY - r.top) / r.height) * photo.height));
      props.onChange(corners.map((c, k) => (k === i ? [Math.round(x), Math.round(y)] : c)) as Corners);
    };
    const up = () => {
      el.removeEventListener("pointermove", move as EventListener);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return (
    <div
      className="corners"
      ref={box}
      style={{ aspectRatio: `${photo.width} / ${photo.height}`, "--photo-ratio": photo.width / photo.height } as React.CSSProperties}
    >
      <img src={url} alt="The photo" draggable={false} />
      <svg viewBox={`0 0 ${photo.width} ${photo.height}`} preserveAspectRatio="none">
        <polygon points={corners.map((c) => c.join(",")).join(" ")} />
      </svg>
      {!props.locked &&
        corners.map((c, i) => (
          <div
            key={i}
            className="handle"
            data-corner={i}
            onPointerDown={drag(i)}
            style={{ left: `${(c[0] / photo.width) * 100}%`, top: `${(c[1] / photo.height) * 100}%` }}
          />
        ))}
    </div>
  );
}
