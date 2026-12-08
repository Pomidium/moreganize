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
export const readPicture = async (picture: Blob | HTMLCanvasElement) => (await readPictureSure(picture)).text;

export const tidy = (s: string) => s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/** The text of a PDF: what it carries as text, and for pages that are only pictures, what can be read off them. */
export async function readPdf(bytes: ArrayBuffer, maxPages = 30, maxPicturePages = 5): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const doc = await pdfjs.getDocument({ data: bytes, useSystemFonts: true }).promise;
  const pages: string[] = [];
  let pictures = 0;
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let text = tidy(content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join(""));
    if (text.length < 20 && pictures < maxPicturePages) {
      pictures++;
      const view = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = view.width; canvas.height = view.height;
      await page.render({ canvas, viewport: view }).promise;
      text = await readPicture(canvas);
    }
    if (text) pages.push(text);
  }
  await doc.loadingTask.destroy();
  return pages.join("\n\n");
}
