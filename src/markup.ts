import { getStroke } from 'perfect-freehand';

// One unit is 1/1000 of the unzoomed page width, in both axes. Page turns,
// device scale and zoom never change the stored coordinates or the pen size.
export type Sample = [number, number, number];
export type Mark = {color:string; size:number; points:Sample[]};
export const prefix = (page:number) => `markup:${page}:`;
export function readMark(value:string) {
  try {
    const m:Mark = JSON.parse(value);
    if (/^#[0-9a-f]{6}$/i.test(m.color) && m.size>0 && m.size<=50 && Array.isArray(m.points) && m.points.length &&
        m.points.every(p=>Array.isArray(p) && p.length===3 && p.every(Number.isFinite))) return m;
  } catch { /* One unreadable mark must not prevent the document from opening. */ }
}
export function outline(mark:Mark) {
  const pts = getStroke(mark.points,{size:mark.size, thinning:.42, simulatePressure:false,
    smoothing:.58, streamline:.24, last:true});
  if (!pts.length) return '';
  // Join the outline at midpoints instead of drawing a polygon through raw samples.
  const pair=(x:number,y:number)=>`${x.toFixed(2)} ${y.toFixed(2)}`;
  const mid=(a:number[],b:number[])=>pair((a[0]+b[0])/2,(a[1]+b[1])/2);
  return 'M'+mid(pts[pts.length-1],pts[0])+pts.map((p,i)=>
    'Q'+pair(p[0],p[1])+' '+mid(p,pts[(i+1)%pts.length])).join('')+'Z';
}

// Write a separate copy. The source remains intact for search, sync and erasing.
export async function markedPdf(bytes:ArrayBuffer, fields:Map<string,string>) {
  const { PDFDocument, degrees, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.load(bytes,{updateMetadata:false});
  for (const [key,value] of fields) {
    if (!value || !key.startsWith('markup:')) continue;
    const n = Number(key.split(':')[1]);
    const mark = readMark(value);
    if (!mark || !Number.isInteger(n) || n<1 || n>pdf.getPageCount()) continue;
    const page = pdf.getPage(n-1);
    const box = page.getCropBox(), rot = (page.getRotation().angle%360+360)%360;
    const x = box.x + (rot===180 || rot===270 ? box.width : 0);
    const y = box.y + (rot===0 || rot===270 ? box.height : 0);
    const scale = (rot===90 || rot===270 ? box.height : box.width)/1000;
    const c = parseInt(mark.color.slice(1),16);
    page.drawSvgPath(outline(mark),{x,y,scale,rotate:degrees(rot),color:rgb((c>>16)/255,((c>>8)&255)/255,(c&255)/255)});
  }
  return new Blob([new Uint8Array(await pdf.save())],{type:'application/pdf'});
}
