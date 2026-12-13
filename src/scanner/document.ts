import { PDFDocument } from 'pdf-lib';

// Store each corrected JPEG exactly once, without re-rendering it or adding OCR
// guesses to the exported file. Keep the original aspect ratio at print size.
export async function documentPdf(pages:Blob[]) {
  if (!pages.length) throw Error('No pages to save.');
  const doc = await PDFDocument.create({updateMetadata:false});
  for (const blob of pages) {
    const image = await doc.embedJpg(await blob.arrayBuffer());
    const {width,height} = image.scaleToFit(842,842);
    const page = doc.addPage([width,height]);
    page.drawImage(image,{x:0,y:0,width,height});
  }
  return new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'});
}
