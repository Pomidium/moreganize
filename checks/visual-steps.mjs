import assert from 'node:assert/strict';
import {PDFDocument,rgb} from 'pdf-lib';
async function make(name,type){
  const pdf=await PDFDocument.create();
  for(let i=1;i<=3;i++){
    const p=pdf.addPage([612,792]);p.drawText('Class notes and exercises for Thursday',{x:50,y:700,size:16});
    const line=(x,y,u,v,color=rgb(0,0,0))=>p.drawLine({start:{x,y},end:{x:u,y:v},thickness:3,color});
    if(i===2&&type==='axes'){
      line(100,220,490,220);line(100,220,100,580);line(110,245,280,380,rgb(0,0,1));line(280,380,460,430,rgb(0,0,1));
    }
    if(i===1&&type==='grid')for(let j=0;j<5;j++){
      line(100,200+j*80,500,200+j*80);line(100+j*100,200,100+j*100,520);
    }
  }
  return {name,bytes:[...await pdf.save()]};
}
export default async function(page,shot){
  page.setDefaultTimeout(10000);
  const files=await Promise.all([make('Lesson A.pdf','axes'),make('Lesson B.pdf','grid'),make('Lesson C.pdf','plain')]);
  await page.evaluate(async files=>{
    for(const {name,bytes} of files)await window.moreganize.bringFile(new File([Uint8Array.from(bytes)],name,{type:'application/pdf'}));
    const canvas=document.createElement('canvas');canvas.width=800;canvas.height=500;
    const c=canvas.getContext('2d');c.fillStyle='white';c.fillRect(0,0,800,500);c.fillStyle='red';c.fillRect(100,100,150,150);
    const photo=await new Promise(resolve=>canvas.toBlob(resolve));
    await window.moreganize.bringFile(new File([photo],'Lesson D.png',{type:'image/png'}));
    window.moreganize.saveSettings({...window.moreganize.settings(),key:'simulated'});
    window.requests=0;window.moreganize.world.complete=async()=>{window.requests++;throw Error('Unexpected provider request');};
  },files);
  const search=async query=>{
    await page.click('.ask input');await page.type('.ask input',query);await page.keyboard.press('Enter');
    await page.waitForFunction(()=>/pages checked/.test(document.querySelector('.ask .status')?.innerText||''));
    return page.$$eval('.page-hits button strong',els=>els.map(e=>e.innerText));
  };
  assert.deepEqual(await search('Find the worksheet with a graph on page two'),['Lesson A · PDF p. 2']);
  await shot('visual-axes');await page.tap('.visual-thumb');await page.waitForSelector('.book-paper canvas[aria-label="PDF page 2"]');
  await page.keyboard.press('Escape');await page.waitForSelector('.book-reader',{hidden:true});
  assert.deepEqual(await search('Which sheet had a table?'),['Lesson B · PDF p. 1']);
  assert.deepEqual(await search('Show my red landscape image'),['Lesson D · Image']);
  await page.tap('.visual-thumb');await page.waitForSelector('.book-reader .file-ink');
  assert.equal(await page.evaluate(()=>window.requests),0);
  await page.reload({waitUntil:'networkidle0'});await page.setOfflineMode(true);
  assert.deepEqual(await search('the worksheet with a blue graph on the second page'),['Lesson A · PDF p. 2']);
  assert.deepEqual(await search('red graph on page 2 of a PDF'),[]);
  console.log('PASS: exact page without text clues, table vs prose, colors, image open, local cache, offline, no AI requests');
}
