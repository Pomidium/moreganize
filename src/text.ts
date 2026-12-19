// Reading the words out of pictures and PDFs, on the device. The recogniser and its English data are served by this app.
import type { Worker } from "tesseract.js";

const here = (path: string) => new URL(path, document.baseURI).href;
let worker: Promise<Worker> | null = null;

function recogniser(): Promise<Worker> {
  worker ??= import("tesseract.js").then(({ createWorker }) =>
    createWorker("eng", 1, { workerPath: here("ocr/worker.min.js"), corePath: here("ocr/"), langPath: here("ocr/"), gzip: true, workerBlobURL: false }));
  return worker;
}

// Look for the small rotation that puts printed edges on the same rows.
// Vertical differences ignore smooth lighting gradients. Avoid rotating
// diagrams or blank sheets without a clear peak.
function textAngle(g:CanvasRenderingContext2D,w:number,h:number){
  const pixels=g.getImageData(0,0,w,h).data;
  const points:number[]=[];
  for(let y=4;y<h-4;y++)for(let x=4;x<w-4;x+=2){
    const i=(y*w+x)*4;
    if(pixels[i-4*w+1]-pixels[i+1]>16)points.push(x,y);
  }
  if(points.length<600)return 0;
  let best=0,peak=0,base=0;
  const rows=new Uint16Array(h+2*w);
  for(let step=-20;step<=20;step++){
    const slope=step*Math.PI/900;
    rows.fill(0);
    let score=0;
    for(let i=0;i<points.length;i+=2){
      const row=Math.round(points[i+1]+slope*points[i])+w;
      score+=rows[row]++;
    }
    if(!step)base=score;
    if(score>peak){best=slope;peak=score;}
  }
  return peak>base*1.06?best:0;
}

// Low-resolution copies lose thin type to compression and shadows. Enlarge
// before recognition; divide by the local paper tone, never alter the original.
async function smallPrint(picture:Blob|HTMLCanvasElement){
  const source=picture instanceof Blob?await createImageBitmap(picture):picture;
  try {
    const longest=Math.max(source.width,source.height);
    if(longest<300||longest>1450)return picture;
    const scale=Math.min(3,2200/longest);
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(source.width*scale);canvas.height=Math.round(source.height*scale);
    const g=canvas.getContext('2d',{willReadFrequently:true})!;
    g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);
    g.drawImage(source,0,0);
    const angle=textAngle(g,source.width,source.height);
    g.fillRect(0,0,canvas.width,canvas.height);
    g.save();g.translate(canvas.width/2,canvas.height/2);g.rotate(angle);
    g.drawImage(source,-canvas.width/2,-canvas.height/2,canvas.width,canvas.height);
    g.restore();
    const image=g.getImageData(0,0,canvas.width,canvas.height);
    g.filter='blur(12px)';g.drawImage(canvas,0,0);g.filter='none';
    const paper=g.getImageData(0,0,canvas.width,canvas.height).data;
    const d=image.data;
    for(let i=0;i<d.length;i+=4){
      const bg=paper[i]+2*paper[i+1]+paper[i+2];
      if(bg>300)d[i]=d[i+1]=d[i+2]=255+880*((d[i]+2*d[i+1]+d[i+2])/bg-1);
    }
    g.putImageData(image,0,0);return canvas;
  }finally{if(source instanceof ImageBitmap)source.close();}
}

/** The text in a picture, and how sure the recogniser is (0 to 100). Empty when there is none, or when it cannot be read. */
export async function readPictureSure(picture: Blob | HTMLCanvasElement): Promise<{ text: string; sure: number }> {
  try {
    const w = await recogniser();
    const original=await w.recognize(picture);
    const result={text:tidy(original.data.text),sure:original.data.confidence??0};
    if(result.sure>=82 && result.text.length>=40)return result;
    try {
      const print=await smallPrint(picture);
      if(print===picture)return result;
      const {data}=await w.recognize(print);
      const text=tidy(data.text),sure=data.confidence??0;
      const words=(s:string)=>s.match(/[a-z]{3,}/gi)?.length??0;
      return words(text)>0 && (sure>=result.sure && words(text)>=words(result.text)*.8 ||
        sure>=30 && words(text)>words(result.text)*1.5)?{text,sure}:result;
    }catch{return result;}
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
