import { swipe } from './flip.mjs';
import assert from 'node:assert/strict';
// Real PDF with a unique search phrase after both the old page and character cutoffs.
function textbook(count) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Kids [${Array.from({length:count},(_,i)=>`${4+i*2} 0 R`).join(' ')}] /Count ${count} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let i=1;i<=count;i++) {
    const heading = i===502 ? 'Annual precipitation and aquifers' : `Earth Science chapter reading ${i}`;
    const stream=`BT /F1 18 Tf 60 720 Td (${heading}) Tj /F1 12 Tf ${'0 -24 Td (Repeated words on each page to exercise long document navigation.) Tj '.repeat(9)} ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${objs.length+2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  let pdf='%PDF-1.4\n'; const offs=[];
  objs.forEach((o,i)=>{offs.push(pdf.length);pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});
  return pdf+`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offs.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF`;
}
export default async function(page,shot) {
  const id = await page.evaluate(pdf=>window.moreganize.bringFile(new File([pdf],'Earth Science.pdf',{type:'application/pdf'})),textbook(520));
  const ask = async q => {await page.type('.ask input',q); await page.click('.ask .go'); await page.waitForSelector('.ask .page-hits button');};
  await ask('Which page covers aquifers?');
  const hit = await page.$eval('.page-hits button',b=>b.innerText);
  console.log(hit); assert.match(hit,/502/);
  await page.click('.page-hits button');
  const see = number => page.waitForSelector(`.book-paper canvas[aria-label="PDF page ${number}"]`,{timeout:6000});
  await see(502); await see(503); await shot('book-502');
  await swipe(page,'.book-paper',-120); await see(504); await see(505);
  await page.keyboard.press('ArrowLeft'); await see(502);
  await page.setViewport({width:520,height:820,hasTouch:true});
  await page.waitForFunction(()=>document.querySelectorAll('.book-paper canvas').length===1);
  await swipe(page,'.book-paper',120); await see(501);
  await swipe(page,'.book-paper',-120); await see(502);
  await page.setViewport({width:1180,height:820,hasTouch:true}); await see(503);
  await page.click('.book-reader form button:last-child'); await see(502);
  const jump = async n => {await page.$eval('.book-reader input[type=number]',(e,n)=>e.value=n,n); await page.click('.book-reader button[type=submit]'); await see(n);};
  await jump(12); await page.type('[aria-label="Find in PDF"]','precipitation');
  await page.click('.book-reader .page-hits button');await see(502);
  await jump(519);await page.click('.book-reader form button:nth-of-type(3)');await see(520);
  await page.reload({waitUntil:'networkidle0'});
  await page.evaluate(id=>window.moreganize.world.ui('detail',id),id);
  await page.waitForSelector('.panel.right .go'); await page.click('.panel.right .go'); await see(520);
  await page.click('.book-reader header button');
  assert.equal(await page.$$eval('.panel.right', panels => panels.length), 1);
  await page.click('.panel.right button.plain');
  await ask('Open page 501 of Earth Science');await page.click('.page-hits button');await see(501);
  await page.click('.book-reader header button');
  await page.evaluate(async()=>{
    const m=window.moreganize;
    const file=new File(['Intro\fSecond\fThird\fConclusion'],'Notes.txt',{type:'text/plain'});
    m.world.ui('detail',await m.bringFile(file));
  });
  await page.waitForFunction(()=>document.querySelector('.panel.right .go')?.textContent==='Read as book');
  await page.click('.panel.right .go');await page.waitForSelector('.book-paper article');
  await swipe(page,'.book-paper',-100);
  await page.waitForSelector('.book-paper article[aria-label="Text page 3"]');
  assert.deepEqual(await page.$$eval('.book-paper article',els=>els.map(e=>e.textContent)),['Second','Third']);
  console.log('PASS: PDF jumps, search, resume, swipe, arrow keys, portrait and facing pages, plain text leaves');
}
