import assert from 'node:assert/strict';
import { PDFDocument, degrees } from 'pdf-lib';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { swipe } from './flip.mjs';
export default async function(page,shot) {
  page.setDefaultTimeout(5000);
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const cdp=await page.createCDPSession();
  const doc=await PDFDocument.create();
  for (const r of [0,90,180,270]) {
    const p=doc.addPage([600,800]);p.setRotation(degrees(r));
    p.drawText('Write here. This is a test sheet for marking notes in a PDF.',{x:35,y:730,size:16});
  }
  const [a,b,c]=await page.evaluate(async bytes=>{
    const m=window.moreganize;
    const a=await m.bringFile(new File([Uint8Array.from(bytes)],'Worksheet.pdf',{type:'application/pdf'}));
    const b=await m.bringFile(new File(['Hello world.\nWrite a comment.'],'Draft.txt',{type:'text/plain'}));
    const canvas=document.createElement('canvas');canvas.width=600;canvas.height=600;
    const g=canvas.getContext('2d');g.fillStyle='#eee';g.fillRect(0,0,600,600);
    const c=await m.bring({id:'image1',title:'Photo',kind:'file',text:'',meta:{type:'image/png',name:'photo.png'}},await new Promise(r=>canvas.toBlob(r)));
    return [a,b,c];
  },[...await doc.save()]);
  const layer=n=>`.file-ink[data-page="${n}"]`;
  const see=async n=>{await page.waitForSelector(layer(n),{visible:true});await wait(300);};
  const open=async id=>{await page.evaluate(id=>window.moreganize.world.ui('detail',id),id); await page.click('.panel.right .go');};
  const count=n=>page.$$eval(layer(n)+' [data-field]',els=>els.length);
  const choose=async id=>{await page.select('[aria-label="Switch file"]',id);};
  const button=async text=>page.evaluate(t=>[...document.querySelectorAll('.ink-tools button')].find(b=>b.textContent.startsWith(t)).click(),text);
  const pen=(type,x,y)=>cdp.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,pointerType:'pen',force:0.65});
  const write=async(n,finish=true)=>{
    const {x,y,width}=await page.$eval(layer(n),e=>e.getBoundingClientRect().toJSON());
    const X=x+width*.15,Y=y+width*.30;
    await pen('mousePressed',X,Y);
    for(let i=1;i<=12;i++)await pen('mouseMoved',X+width*.025*i,Y+width*.035*Math.sin(i));
    if(finish)await pen('mouseReleased',X+width*.3,Y);
  };
  await open(a);await see(1);
  await page.evaluate(()=>{
    PointerEvent.prototype.getCoalescedEvents=function(){
      return this.type==='pointermove' ? [{clientX:this.clientX-1,clientY:this.clientY,pressure:.3},this] : [];
    };
  });
  await write(1);await choose(b);await see(1);assert.equal(await count(1),0);
  const samples=await page.evaluate(id=>{
    const fields=window.moreganize.now().state.fields.get(id);
    return JSON.parse([...fields].find(([k])=>k.startsWith('markup:'))[1]).points;
  },a);
  assert.ok(samples.length>=25 && new Set(samples.map(p=>p[2])).size>1,'missing coalesced samples or pressure');
  await write(1);await choose(c);await see(1);assert.equal(await count(1),0);
  await write(1);await choose(a);await see(1);assert.equal(await count(1),1);
  await swipe(page,layer(1),-100);await see(2);assert.equal(await count(2),0);
  await write(2);await wait(220);await write(3);await wait(220);
  assert.deepEqual([await count(2),await count(3)],[1,1]);await shot('marked-pair');
  await page.click('.previous-file'); await see(1);assert.equal(await count(1),1);
  await page.click('.previous-file'); await see(3);assert.equal(await count(3),1);
  assert.equal(await page.$eval('.book-reader input[name=page]',e=>e.value),'3');
  await button('Eraser'); await write(2);assert.equal(await count(2),0);assert.equal(await count(3),1);
  await button('Undo');assert.equal(await count(2),1);
  await button('Eraser');await swipe(page,layer(3),-100);await see(4);await write(4);
  await page.reload({waitUntil:'networkidle0'});await open(a);await see(4);assert.equal(await count(4),1);
  const folder=mkdtempSync(join(tmpdir(),'marked-'));
  try {
    await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder});
    await button('Marked PDF');
    for(let i=0;i<80 && !readdirSync(folder).some(f=>f.endsWith('.pdf'));i++)await wait(60);
    const file=readFileSync(join(folder,readdirSync(folder).find(f=>f.endsWith('.pdf'))));
    const pdf=await PDFDocument.load(file);assert.equal(pdf.getPageCount(),4);
    const copy=await page.evaluate(bytes=>window.moreganize.bringFile(new File([Uint8Array.from(bytes)],'Marked.pdf',{type:'application/pdf'})),[...file]);
    assert.notEqual(copy,a);
    await choose(copy);await see(1);
    for (const n of [1,2,3,4]) {
      if(n===2 || n===4){await page.keyboard.press('ArrowRight');await see(n);}
      const blue=await page.$eval(`canvas[aria-label="PDF page ${n}"]`,el=>{
        const buf=el.getContext('2d').getImageData(el.width*.13,el.width*.25,el.width*.35,el.width*.1).data;
        return buf.some((v,i)=>i%4===2&&v>buf[i-2]+50);
      });
      assert.ok(blue,'exported mark on rotation '+n);
    }
  } finally {rmSync(folder,{recursive:true,force:true});}
  await choose(b);await see(1);assert.equal(await count(1),1);
  await choose(c);await see(1);assert.equal(await count(1),1);
  await page.setViewport({width:375,height:820,deviceScaleFactor:1,hasTouch:true});await wait(500);await shot('marked-photo');
  assert.ok(await page.$eval('.book-reader',el=>el.scrollWidth<=el.clientWidth));
  console.log('PASS: pen, immediate file switch, PDF spreads, finger swipes, erase/undo, reload, image, text, marked PDF at all rotations');
}
