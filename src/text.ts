// Reading the words out of pictures and PDFs, on the device. The recogniser and its English data are served by this app.
import type { Worker } from "tesseract.js";

const here = (path: string) => new URL(path, document.baseURI).href;
let worker: Promise<Worker> | null = null;

function recogniser(): Promise<Worker> {
  worker ??= import("tesseract.js").then(({ createWorker }) =>
    createWorker("eng", 1, { workerPath: here("ocr/worker.min.js"), corePath: here("ocr/"), langPath: here("ocr/"), gzip: true, workerBlobURL: false }));
  return worker;
}

/** The text in a picture, and how sure the recogniser is (0 to 100). Empty when there is none, or when it cannot be read. */
export async function readPictureSure(picture: Blob | HTMLCanvasElement): Promise<{ text: string; sure: number }> {
  try {
    const w = await recogniser();
    const { data } = await w.recognize(picture);
    return { text: tidy(data.text), sure: data.confidence ?? 0 };
  } catch { return { text: "", sure: 0 }; }
}
const readPicture = async (picture: Blob | HTMLCanvasElement) => (await readPictureSure(picture)).text;

const tidy = (s: string) => s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

export async function openPdf(bytes: ArrayBuffer) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  return pdfjs.getDocument({ data: bytes, useSystemFonts: true }).promise;
}
export type Pdf = Awaited<ReturnType<typeof openPdf>>;
export async function scanPage(doc: Pdf, number: number) {
  const page = await doc.getPage(number);
  const base = page.getViewport({scale:1});
  const view = page.getViewport({scale:Math.min(2, 2100 / Math.max(base.width,base.height))});
  const canvas = document.createElement('canvas');
  canvas.width = view.width; canvas.height = view.height;
  try {
    await page.render({canvas, viewport:view}).promise;
    return await readPicture(canvas);
  } finally { canvas.width = canvas.height = 0; page.cleanup(); }
}

// Keep physical offsets even for blank pages and damaged text layers. Only the
// compact excerpt goes into the event log; this local cache can be rebuilt.
export async function readPdf(bytes: ArrayBuffer, progress?: (done:number,total:number)=>void) {
  const doc = await openPdf(bytes);
  const pages: string[] = [], pending: number[] = [];
  try {
    const labels = await doc.getPageLabels().catch(() => null);
    let scans = 0;
    for (let i=1; i<=doc.numPages; i++) {
      let text = '';
      try {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        text = tidy(content.items.map(it => 'str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '').join(''));
        page.cleanup();
        if (text.length < 20) {
          if (scans++ < 5) {
            const ocr = await scanPage(doc,i);
            if (ocr.length > text.length) text = ocr;
          } else pending.push(i);
        }
      } catch { pending.push(i); }
      pages.push(text);
      if (i % 10 === 0 || i === doc.numPages) progress?.(i,doc.numPages);
    }
    return {pages, pending, labels};
  } finally { await doc.loadingTask.destroy(); }
}
