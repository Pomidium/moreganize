import type {State} from '../kernel/log.ts';
import {markedPdf} from './markup.ts';

// One export of the current packet, not a new stored document. Re-map the
// original image annotations to PDF page coordinates without rewriting them.
export async function packetPDF(state:State,ids:string[],read:(id:string)=>Promise<Blob|string|undefined>){
  const {PDFDocument}=await import('pdf-lib');
  const pdf=await PDFDocument.create({updateMetadata:false});
  const marks=new Map<string,string>();
  for(const [i,id] of ids.entries()){
    const blob=await read(id);
    if(!(blob instanceof Blob))throw Error('Missing packet page');
    // Decode in display orientation, including phone photos with EXIF rotation.
    const image=await createImageBitmap(blob,{imageOrientation:'from-image'});
    const canvas=document.createElement('canvas');
    try{
      const k=Math.min(1,3000/Math.max(image.width,image.height));
      canvas.width=Math.max(1,Math.round(image.width*k));canvas.height=Math.max(1,Math.round(image.height*k));
      const g=canvas.getContext('2d')!;g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);
      g.drawImage(image,0,0,canvas.width,canvas.height);
      const jpeg=await new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('Image export failed')),'image/jpeg',.95));
      const photo=await pdf.embedJpg(await jpeg.arrayBuffer());
      const {width,height}=photo.scaleToFit(842,842);
      pdf.addPage([width,height]).drawImage(photo,{x:0,y:0,width,height});
    }finally{image.close();canvas.width=0;}
    for(const [key,value] of state.fields.get(id)??[]){
      if(value&&key.startsWith('markup:1:'))marks.set(`markup:${i+1}:${key.slice(9)}`,value);
    }
  }
  const bytes=new Uint8Array(await pdf.save());
  return marks.size?markedPdf(bytes.buffer,marks):new Blob([bytes],{type:'application/pdf'});
}
