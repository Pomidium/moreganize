import { exportToBlob } from '@excalidraw/excalidraw';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import type { State } from '../kernel/log.ts';
import { titleOf } from '../kernel/find.ts';
import { placedItemsBySheet } from '../kernel/notebookIndex.ts';
import { pagesOf } from './agent.ts';
import { getBlob } from './store.ts';

type InkElement = {
  id: string;
  type: string;
  isDeleted?: boolean;
  index?: string;
  fileId?: string | null;
  customData?: Record<string, string>;
};

type ExcalidrawFile = {
  id: string;
  mimeType: string;
  dataURL: string;
  created: number;
};

type LegacyInk = {
  elements?: unknown;
  files?: Record<string, { id?: string; mimeType?: string; dataURL?: string; created?: number }>;
};

type RGB = readonly [number, number, number];

// Printable US Letter (8.5 x 11 in) in PDF points.
const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN_X = 36;
const MARGIN_TOP = 36;
const MARGIN_BOTTOM = 30;
const INNER_W = PAGE_W - MARGIN_X * 2;

// Cap per-page ink raster size for predictable print quality (~220+ DPI) and sane memory.
const MAX_INK_PX = 2048;
const INK_EXPORT_SCALE = 2;
const INK_PADDING = 20;
const LABEL_CANVAS_SCALE = 3;
const MAX_PLACED_LINES = 10;

const INK_PREFIX = 'ink:';
const INKFILE_PREFIX = 'inkfile:';

const COLOR_DARK: RGB = [0.1, 0.1, 0.1];
const COLOR_MUTED: RGB = [0.42, 0.42, 0.42];
const COLOR_RULE: RGB = [0.84, 0.84, 0.84];
const COLOR_SECTION_BG: RGB = [0.94, 0.95, 0.97];
const COLOR_SECTION_ACCENT: RGB = [0.22, 0.34, 0.52];
const COLOR_PLACED_BG: RGB = [0.97, 0.97, 0.97];
const COLOR_PLACED_TEXT: RGB = [0.24, 0.24, 0.24];

const cleanLabel = (text: string) => text.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();

function safeFilename(title: string): string {
  const base = cleanLabel(title)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\.+$/, '')
    .slice(0, 80)
    .trim();
  return (base || 'notebook') + '.pdf';
}

function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) resolve(reader.result);
      else reject(new Error('Could not read inline image data.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read inline image data.'));
    reader.readAsDataURL(blob);
  });
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.size === 0) {
          reject(new Error('Could not render Unicode label to image.'));
          return;
        }
        blob.arrayBuffer().then(
          (buf) => resolve(new Uint8Array(buf)),
          (err) => reject(err instanceof Error ? err : new Error(String(err))),
        );
      },
      'image/png',
    );
  });
}

function canEncodeWinAnsi(font: PDFFont, text: string): boolean {
  try {
    font.encodeText(text);
    return true;
  } catch {
    return false;
  }
}

function wrapText(text: string, maxWidth: number, measure: (s: string) => number, maxLines?: number): string[] {
  const cleaned = cleanLabel(text);
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushWrappedToken = (token: string) => {
    let chunk = '';
    for (const ch of Array.from(token)) {
      const next = chunk + ch;
      if (chunk && measure(next) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = next;
      }
    }
    current = chunk;
  };

  for (const word of words) {
    const candidate = current ? current + ' ' + word : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
    } else if (!current) {
      pushWrappedToken(word);
    } else {
      lines.push(current);
      if (measure(word) <= maxWidth) current = word;
      else pushWrappedToken(word);
    }
  }
  if (current) lines.push(current);

  if (maxLines && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const ellipsis = '...';
    let last = kept[maxLines - 1];
    while (last.length > 0 && measure(last + ellipsis) > maxWidth) {
      const chars = Array.from(last);
      chars.pop();
      last = chars.join('').trimEnd();
    }
    kept[maxLines - 1] = last ? last + ellipsis : ellipsis;
    return kept;
  }
  return lines;
}

class TextPainter {
  private readonly doc: PDFDocument;
  private readonly regular: PDFFont;
  private readonly bold: PDFFont;
  private readonly unicodeCache = new Map<string, { image: PDFImage; width: number; height: number }>();
  private measureCtx: CanvasRenderingContext2D | null = null;

  constructor(doc: PDFDocument, regular: PDFFont, bold: PDFFont) {
    this.doc = doc;
    this.regular = regular;
    this.bold = bold;
  }

  private ctx(): CanvasRenderingContext2D {
    if (!this.measureCtx) {
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('Browser 2D canvas is unavailable for Unicode PDF labels.');
      this.measureCtx = ctx;
    }
    return this.measureCtx;
  }

  private canvasFont(size: number, bold: boolean): string {
    return `${bold ? '600 ' : ''}${size * LABEL_CANVAS_SCALE}px system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  }

  measureLines(text: string, maxWidth: number, size: number, bold: boolean, maxLines?: number): { lines: string[]; unicode: boolean; height: number } {
    const cleaned = cleanLabel(text);
    if (!cleaned) return { lines: [], unicode: false, height: 0 };
    const font = bold ? this.bold : this.regular;
    const lineHeight = size * 1.3;
    if (canEncodeWinAnsi(font, cleaned)) {
      const lines = wrapText(cleaned, maxWidth, (s) => font.widthOfTextAtSize(s, size), maxLines);
      return { lines, unicode: false, height: lines.length * lineHeight };
    }
    const ctx = this.ctx();
    ctx.font = this.canvasFont(size, bold);
    const lines = wrapText(cleaned, maxWidth * LABEL_CANVAS_SCALE, (s) => ctx.measureText(s).width, maxLines);
    const lineH = Math.ceil(size * 1.3 * LABEL_CANVAS_SCALE);
    const height = lines.length ? (lines.length * lineH + Math.ceil(2 * LABEL_CANVAS_SCALE)) / LABEL_CANVAS_SCALE : 0;
    return { lines, unicode: true, height };
  }

  async draw(
    page: PDFPage,
    text: string,
    opts: { x: number; topY: number; maxWidth: number; size: number; bold?: boolean; color: RGB; align?: 'left' | 'right'; maxLines?: number },
  ): Promise<number> {
    const bold = !!opts.bold;
    const align = opts.align ?? 'left';
    const { lines, unicode, height } = this.measureLines(text, opts.maxWidth, opts.size, bold, opts.maxLines);
    if (!lines.length) return 0;

    if (!unicode) {
      const font = bold ? this.bold : this.regular;
      const lineHeight = opts.size * 1.3;
      const color = rgb(opts.color[0], opts.color[1], opts.color[2]);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const w = font.widthOfTextAtSize(line, opts.size);
        const drawX = align === 'right' ? opts.x + opts.maxWidth - w : opts.x;
        const baselineY = opts.topY - opts.size * 0.88 - i * lineHeight;
        page.drawText(line, { x: drawX, y: baselineY, size: opts.size, font, color });
      }
      return height;
    }

    const cacheKey = `${bold ? 1 : 0}:${opts.size}:${opts.color.join(',')}:${align}:${Math.round(opts.maxWidth)}:${lines.join('\n')}`;
    let cached = this.unicodeCache.get(cacheKey);
    if (!cached) {
      const scale = LABEL_CANVAS_SCALE;
      const lineH = Math.ceil(opts.size * 1.3 * scale);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser 2D canvas is unavailable for Unicode PDF labels.');
      const fontSpec = this.canvasFont(opts.size, bold);
      ctx.font = fontSpec;
      const maxLinePx = Math.max(...lines.map((l) => ctx.measureText(l).width), 1);
      const canvasW = Math.max(1, Math.min(Math.ceil(opts.maxWidth * scale), Math.ceil(maxLinePx + 4 * scale)));
      const canvasH = Math.max(1, lines.length * lineH + Math.ceil(2 * scale));
      canvas.width = canvasW;
      canvas.height = canvasH;
      ctx.font = fontSpec;
      ctx.textBaseline = 'top';
      ctx.fillStyle = `rgb(${Math.round(opts.color[0] * 255)}, ${Math.round(opts.color[1] * 255)}, ${Math.round(opts.color[2] * 255)})`;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const drawX = align === 'right' ? Math.max(0, canvasW - ctx.measureText(line).width - scale) : 0;
        ctx.fillText(line, drawX, i * lineH + scale);
      }
      try {
        const png = await canvasToPngBytes(canvas);
        const image = await this.doc.embedPng(png);
        cached = { image, width: canvasW / scale, height: canvasH / scale };
        if (this.unicodeCache.size < 128) this.unicodeCache.set(cacheKey, cached);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    const drawX = align === 'right' ? opts.x + opts.maxWidth - cached.width : opts.x;
    page.drawImage(cached.image, {
      x: drawX,
      y: opts.topY - cached.height,
      width: cached.width,
      height: cached.height,
    });
    return cached.height;
  }

  dispose() {
    if (this.measureCtx) {
      this.measureCtx.canvas.width = 0;
      this.measureCtx.canvas.height = 0;
      this.measureCtx = null;
    }
    this.unicodeCache.clear();
  }
}

const isBoardCardElement = (e: InkElement) => !!(e.customData?.node || e.customData?.heading);

async function loadSheetInk(
  state: State,
  pageId: string,
  pageNumber: number,
): Promise<{ elements: InkElement[]; files: Record<string, ExcalidrawFile> }> {
  const fields = state.fields.get(pageId);
  const elements: InkElement[] = [];
  const seenIds = new Set<string>();

  if (fields) {
    for (const [k, v] of fields) {
      if (!k.startsWith(INK_PREFIX)) continue;
      const id = k.slice(INK_PREFIX.length);
      seenIds.add(id);
      if (!v) continue; // deleted stroke tombstone
      let parsed: unknown;
      try {
        parsed = JSON.parse(v);
      } catch {
        throw new Error(`Cannot export PDF: page ${pageNumber} has unreadable ink data (${k}).`);
      }
      if (!parsed || typeof parsed !== 'object' || typeof (parsed as InkElement).type !== 'string') {
        throw new Error(`Cannot export PDF: page ${pageNumber} has malformed ink element (${k}).`);
      }
      const el = parsed as InkElement;
      if (el.isDeleted || isBoardCardElement(el)) continue;
      elements.push(el);
    }
  }

  // Also include pre-migration legacy ink blob if this sheet has never been opened since migration.
  const legacyFiles: Record<string, ExcalidrawFile> = {};
  const legacyRaw = await getBlob(INK_PREFIX + pageId);
  if (typeof legacyRaw === 'string') {
    let saved: LegacyInk;
    try {
      saved = JSON.parse(legacyRaw) as LegacyInk;
    } catch {
      throw new Error(`Cannot export PDF: page ${pageNumber} has unreadable legacy ink data.`);
    }
    if (!Array.isArray(saved.elements)) {
      throw new Error(`Cannot export PDF: page ${pageNumber} has malformed legacy ink data.`);
    }
    for (const rawEl of saved.elements) {
      if (!rawEl || typeof rawEl !== 'object' || typeof (rawEl as InkElement).id !== 'string' || typeof (rawEl as InkElement).type !== 'string') {
        throw new Error(`Cannot export PDF: page ${pageNumber} has a malformed legacy ink element.`);
      }
      const el = rawEl as InkElement;
      if (seenIds.has(el.id) || el.isDeleted || isBoardCardElement(el)) continue;
      seenIds.add(el.id);
      elements.push(el);
    }
    for (const [fid, f] of Object.entries(saved.files ?? {})) {
      if (f && typeof f.dataURL === 'string' && f.dataURL.startsWith('data:')) {
        legacyFiles[fid] = {
          id: f.id || fid,
          mimeType: f.mimeType || 'image/png',
          dataURL: f.dataURL,
          created: f.created ?? Date.now(),
        };
      }
    }
  } else if (legacyRaw !== undefined) {
    throw new Error(`Cannot export PDF: page ${pageNumber} has an unexpected legacy ink record.`);
  }

  elements.sort((a, b) => {
    const ai = a.index ?? '';
    const bi = b.index ?? '';
    return ai < bi ? -1 : ai > bi ? 1 : 0;
  });

  // Load every inline image referenced by live elements; fail explicitly if any image blob is missing.
  const files: Record<string, ExcalidrawFile> = {};
  for (const el of elements) {
    if (el.type === 'image' && !el.fileId) {
      throw new Error(`Cannot export PDF: page ${pageNumber} has an inline image without a file reference (${el.id}).`);
    }
    const fileId = el.fileId;
    if (!fileId || files[fileId]) continue;
    const blob = await getBlob(INKFILE_PREFIX + fileId);
    if (blob instanceof Blob && blob.size > 0) {
      const typed = blob.type ? blob : blob.slice(0, blob.size, 'image/png');
      files[fileId] = {
        id: fileId,
        mimeType: typed.type,
        dataURL: await blobToDataURL(typed),
        created: Date.now(),
      };
    } else if (legacyFiles[fileId]) {
      files[fileId] = legacyFiles[fileId];
    } else {
      throw new Error(
        `Cannot export PDF: page ${pageNumber} is missing inline image data (${fileId}). Sync or open this page on the device where the image was added.`,
      );
    }
  }

  return { elements, files };
}

async function renderInkPng(
  elements: InkElement[],
  files: Record<string, ExcalidrawFile>,
  pageNumber: number,
): Promise<Uint8Array> {
  let blob: Blob;
  try {
    blob = await exportToBlob({
      elements: elements as never,
      files: files as never,
      mimeType: 'image/png',
      maxWidthOrHeight: MAX_INK_PX,
      exportPadding: INK_PADDING,
      appState: {
        exportBackground: true,
        viewBackgroundColor: '#ffffff',
        exportWithDarkMode: false,
        exportScale: INK_EXPORT_SCALE,
      },
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Cannot export PDF: failed to render ink on page ${pageNumber} (${detail}).`);
  }
  if (!blob || blob.size === 0) {
    throw new Error(`Cannot export PDF: Excalidraw returned an empty image for page ${pageNumber}.`);
  }
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Build and trigger a browser download of a printable PDF for the whole notebook:
 * one ordered PDF page per sheet (including blank sheets), with ink, inline images,
 * notebook title, section dividers, page titles, page numbers, and placed file names.
 * Throws an explicit error if notebook/sheet/ink/inline-image data is missing or unreadable.
 */
export async function exportNotebookPDF(state: State, nb: string): Promise<void> {
  const notebook = state.nodes.get(nb);
  if (!notebook || notebook.kind !== 'notebook') {
    throw new Error('Cannot export PDF: notebook not found.');
  }

  const pages = pagesOf(state, nb);
  if (!pages.length) {
    throw new Error('Cannot export PDF: this notebook has no sheets yet.');
  }

  const notebookTitle = cleanLabel(titleOf(state, notebook) || notebook.title || 'Notebook');
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle(notebookTitle);

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const painter = new TextPainter(doc, regular, bold);
  const placedBySheet = placedItemsBySheet(state, pages);

  let currentSection = '';

  try {
    for (let i = 0; i < pages.length; i++) {
      const pageId = pages[i];
      const pageNum = i + 1;
      const sheetNode = state.nodes.get(pageId);
      if (!sheetNode) {
        throw new Error(`Cannot export PDF: sheet data missing for page ${pageNum} (${pageId}).`);
      }

      const sheetFields = state.fields.get(pageId);
      const pageSection = cleanLabel(sheetFields?.get('section') ?? '');
      if (pageSection) currentSection = pageSection;
      const pageTitle = cleanLabel(sheetFields?.get('pageTitle') ?? '');
      const placed = placedBySheet.get(pageId) ?? [];

      // Load ink and inline images sequentially so only one sheet's buffers live in RAM at a time.
      const { elements, files } = await loadSheetInk(state, pageId, pageNum);
      let inkImage: PDFImage | null = null;
      if (elements.length > 0) {
        const pngBytes = await renderInkPng(elements, files, pageNum);
        inkImage = await doc.embedPng(pngBytes);
      }

      const page = doc.addPage([PAGE_W, PAGE_H]);

      // --- Header ---
      let cursorY = PAGE_H - MARGIN_TOP;
      const runningSection = pageSection ? '' : currentSection;
      const leftW = runningSection ? INNER_W * 0.62 : INNER_W;
      const rightW = INNER_W - leftW - 12;

      const leftH = await painter.draw(page, notebookTitle, {
        x: MARGIN_X,
        topY: cursorY,
        maxWidth: leftW,
        size: 9,
        bold: false,
        color: COLOR_MUTED,
        maxLines: 1,
      });
      const rightH = runningSection
        ? await painter.draw(page, runningSection, {
            x: MARGIN_X + leftW + 12,
            topY: cursorY,
            maxWidth: rightW,
            size: 9,
            bold: false,
            color: COLOR_MUTED,
            align: 'right',
            maxLines: 1,
          })
        : 0;
      cursorY -= Math.max(leftH, rightH, 12) + 6;

      if (pageSection) {
        const secMeasured = painter.measureLines(pageSection, INNER_W - 20, 11, true, 2);
        const barH = Math.max(22, secMeasured.height + 10);
        page.drawRectangle({
          x: MARGIN_X,
          y: cursorY - barH,
          width: INNER_W,
          height: barH,
          color: rgb(COLOR_SECTION_BG[0], COLOR_SECTION_BG[1], COLOR_SECTION_BG[2]),
        });
        page.drawRectangle({
          x: MARGIN_X,
          y: cursorY - barH,
          width: 3,
          height: barH,
          color: rgb(COLOR_SECTION_ACCENT[0], COLOR_SECTION_ACCENT[1], COLOR_SECTION_ACCENT[2]),
        });
        await painter.draw(page, pageSection, {
          x: MARGIN_X + 10,
          topY: cursorY - 5,
          maxWidth: INNER_W - 20,
          size: 11,
          bold: true,
          color: COLOR_SECTION_ACCENT,
          maxLines: 2,
        });
        cursorY -= barH + 8;
      }

      if (pageTitle) {
        const titleH = await painter.draw(page, pageTitle, {
          x: MARGIN_X,
          topY: cursorY,
          maxWidth: INNER_W,
          size: 14,
          bold: true,
          color: COLOR_DARK,
          maxLines: 2,
        });
        cursorY -= titleH + 6;
      }

      page.drawLine({
        start: { x: MARGIN_X, y: cursorY },
        end: { x: PAGE_W - MARGIN_X, y: cursorY },
        thickness: 0.75,
        color: rgb(COLOR_RULE[0], COLOR_RULE[1], COLOR_RULE[2]),
      });
      const contentTop = cursorY - 10;

      // --- Footer ---
      const footerRuleY = MARGIN_BOTTOM + 16;
      page.drawLine({
        start: { x: MARGIN_X, y: footerRuleY },
        end: { x: PAGE_W - MARGIN_X, y: footerRuleY },
        thickness: 0.5,
        color: rgb(COLOR_RULE[0], COLOR_RULE[1], COLOR_RULE[2]),
      });

      const pageNumberText = `Page ${pageNum} of ${pages.length}`;
      await painter.draw(page, pageNumberText, {
        x: MARGIN_X,
        topY: MARGIN_BOTTOM + 11,
        maxWidth: INNER_W,
        size: 9,
        bold: false,
        color: COLOR_MUTED,
        align: 'right',
        maxLines: 1,
      });

      let contentBottom = footerRuleY + 8;

      // --- Placed file names (never file contents) ---
      if (placed.length > 0) {
        const heading = `Placed files (${placed.length})`;
        const shown: string[] = [];
        let linesUsed = 0;
        let bodyH = 0;
        let omitted = 0;

        for (let p = 0; p < placed.length; p++) {
          const entry = `- ${placed[p].label}`;
          const m = painter.measureLines(entry, INNER_W - 16, 8.5, false, 2);
          const needed = Math.max(1, m.lines.length);
          const remainingAfter = placed.length - p - 1;
          const reserve = remainingAfter > 0 ? 1 : 0;
          if (linesUsed + needed + reserve > MAX_PLACED_LINES) {
            omitted = placed.length - p;
            break;
          }
          shown.push(entry);
          linesUsed += needed;
          bodyH += m.height;
        }
        if (omitted > 0) {
          const more = `... and ${omitted} more`;
          shown.push(more);
          bodyH += painter.measureLines(more, INNER_W - 16, 8.5, false, 1).height;
        }

        const headingH = painter.measureLines(heading, INNER_W - 16, 8.5, true, 1).height || 12;
        const boxH = 6 + headingH + 3 + bodyH + 6;
        const boxTop = contentBottom + boxH;

        page.drawRectangle({
          x: MARGIN_X,
          y: contentBottom,
          width: INNER_W,
          height: boxH,
          color: rgb(COLOR_PLACED_BG[0], COLOR_PLACED_BG[1], COLOR_PLACED_BG[2]),
          borderColor: rgb(COLOR_RULE[0], COLOR_RULE[1], COLOR_RULE[2]),
          borderWidth: 0.5,
        });

        let listY = boxTop - 6;
        await painter.draw(page, heading, {
          x: MARGIN_X + 8,
          topY: listY,
          maxWidth: INNER_W - 16,
          size: 8.5,
          bold: true,
          color: COLOR_PLACED_TEXT,
          maxLines: 1,
        });
        listY -= headingH + 3;

        for (const entry of shown) {
          const h = await painter.draw(page, entry, {
            x: MARGIN_X + 8,
            topY: listY,
            maxWidth: INNER_W - 16,
            size: 8.5,
            bold: false,
            color: COLOR_PLACED_TEXT,
            maxLines: 2,
          });
          listY -= h;
        }

        contentBottom = boxTop + 10;
      }

      // --- Sheet ink & inline images ---
      if (inkImage) {
        const contentW = INNER_W;
        const contentH = Math.max(60, contentTop - contentBottom);
        const maxScale = 1 / INK_EXPORT_SCALE;
        const scale = Math.min(contentW / inkImage.width, contentH / inkImage.height, maxScale);
        const drawW = inkImage.width * scale;
        const drawH = inkImage.height * scale;
        const drawX = MARGIN_X + (contentW - drawW) / 2;
        const drawY = contentTop - drawH;
        page.drawImage(inkImage, { x: drawX, y: drawY, width: drawW, height: drawH });
      }
    }
  } finally {
    painter.dispose();
  }

  const pdfBytes = await doc.save();
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeFilename(notebookTitle);
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
