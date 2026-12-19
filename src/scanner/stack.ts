import type { Corners } from "./scan.ts";

export type Filter = "Sheet" | "Clean" | "Original";
export type SheetStatus = "pending" | "reading" | "saving" | "saved" | "failed";
export type SaveMode = "packet" | "separate";
export type PageRead = { text: string; by: "device" | "ai"; uncertain?:boolean };

export type ScanPage = {
  id: string;
  source: Blob;
  thumb: string;
  width: number;
  height: number;
  corners: Corners;
  found: boolean;
  filter: Filter;
  turns: number;
  status?: SheetStatus;
  /** Node ID returned by bringScan before ensureSaved confirms durability. */
  committedId?: string;
  /** Node ID confirmed durable after ensureSaved succeeded. */
  savedId?: string;
  error?: string;
};

export type StackProgress = {
  total: number;
  saved: number;
  failed: number;
  remaining: number;
  currentIndex: number;
  phase: "idle" | "reading" | "saving";
};

export type SessionDraft = {
  pages: ScanPage[];
  index: number;
  about: string;
  singlePdf: boolean;
  mode: SaveMode;
  packetCommittedId?: string;
  warning: string;
};

export type SeparateDeps = {
  flatten: (page: ScanPage) => Promise<Blob>;
  readPage: (image: Blob) => Promise<PageRead>;
  bringScan: (file: Blob, reads: PageRead[], about: string) => Promise<string>;
  ensureSaved: (action?: string) => Promise<void>;
  onPages?: (pages: ScanPage[]) => void;
  onProgress?: (progress: StackProgress, label: string) => void;
};

export type SeparateResult = {
  pages: ScanPage[];
  savedIds: string[];
  failedIndex: number;
  error?: string;
};

let sessionDraft: SessionDraft | null = null;

export function getSessionDraft(): SessionDraft | null {
  return sessionDraft;
}

export function setSessionDraft(draft: SessionDraft | null): void {
  sessionDraft = draft;
}

export function clearSessionDraft(): void {
  sessionDraft = null;
}

export function savedIdsOf(pages: readonly ScanPage[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const p of pages) {
    if (p.status === "saved" && p.savedId && !seen.has(p.savedId)) {
      seen.add(p.savedId);
      ids.push(p.savedId);
    }
  }
  return ids;
}

export function computeProgress(
  pages: readonly ScanPage[],
  currentIndex = -1,
  phase: StackProgress["phase"] = "idle",
): StackProgress {
  const total = pages.length;
  let saved = 0;
  let failed = 0;
  for (const p of pages) {
    if (p.status === "saved" && p.savedId) saved++;
    else if (p.status === "failed") failed++;
  }
  return { total, saved, failed, remaining: total - saved, currentIndex, phase };
}

export function progressLabel(progress: StackProgress, index: number): string {
  const verb = progress.phase === "saving" ? "Saving" : "Reading";
  const tail = progress.saved > 0 ? ` (${progress.saved} saved)` : "";
  return `${verb} sheet ${index + 1} of ${progress.total}${tail}…`;
}

export function failureSummary(pages: readonly ScanPage[], failedIndex: number): string {
  const total = pages.length;
  const saved = pages.filter((p) => p.status === "saved" && p.savedId).length;
  const remaining = total - saved;
  if (saved > 0) {
    return `Saved ${saved} of ${total} sheets. Sheet ${failedIndex + 1} could not be saved. ${remaining} remaining — check storage and retry.`;
  }
  return `Could not save sheet ${failedIndex + 1} of ${total}. Your pages are still here. Check storage and try again.`;
}

/**
 * File each unsaved page as an individual OCR'd, auto-sorted scan node.
 * Already-saved pages are skipped; already-committed pages only re-run ensureSaved.
 */
export async function fileSeparateSheets(
  initialPages: readonly ScanPage[],
  about: string,
  deps: SeparateDeps,
): Promise<SeparateResult> {
  const pages = initialPages.map((p) => ({ ...p }));
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (p.status === "saved" && p.savedId) continue;
    try {
      let id = p.committedId;
      if (!id) {
        pages[i] = { ...p, status: "reading", error: undefined };
        deps.onPages?.(pages.slice());
        const readProg = computeProgress(pages, i, "reading");
        deps.onProgress?.(readProg, progressLabel(readProg, i));
        const image = await deps.flatten(pages[i]);
        const read = await deps.readPage(image);
        pages[i] = { ...pages[i], status: "saving" };
        deps.onPages?.(pages.slice());
        const saveProg = computeProgress(pages, i, "saving");
        deps.onProgress?.(saveProg, progressLabel(saveProg, i));
        id = await deps.bringScan(image, [read], about);
        pages[i] = { ...pages[i], committedId: id };
        deps.onPages?.(pages.slice());
      } else {
        pages[i] = { ...p, status: "saving", error: undefined };
        deps.onPages?.(pages.slice());
        const saveProg = computeProgress(pages, i, "saving");
        deps.onProgress?.(saveProg, progressLabel(saveProg, i));
      }
      await deps.ensureSaved("Scan");
      pages[i] = { ...pages[i], status: "saved", savedId: id, committedId: id, error: undefined };
      deps.onPages?.(pages.slice());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save this sheet.";
      pages[i] = { ...pages[i], status: "failed", error: msg };
      deps.onPages?.(pages.slice());
      const idle = computeProgress(pages, -1, "idle");
      deps.onProgress?.(idle, "");
      return { pages, savedIds: savedIdsOf(pages), failedIndex: i, error: msg };
    }
  }
  const done = computeProgress(pages, -1, "idle");
  deps.onProgress?.(done, "");
  return { pages, savedIds: savedIdsOf(pages), failedIndex: -1 };
}
