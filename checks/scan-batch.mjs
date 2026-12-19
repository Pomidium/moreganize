import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PDFDocument} from 'pdf-lib';
export default async function(page,shot) {
  const dir=mkdtempSync(join(tmpdir(),'batch-'));
  page.setDefaultTimeout(20000);
  const button=(selector,starts)=>page.evaluate((sel,t)=>[...document.querySelectorAll(sel+' button')].find(b=>b.textContent.startsWith(t)).click(),selector,starts);
  const upload=async (...files)=> (await page.$('.scanner input[multiple]')).uploadFile(...files);
  const scan=t=>button('.scanner',t);
  try {
    const cdp=await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
    const files=[];
    for(const [word,w,h] of [['Biology',800,1100],['Geometry',1100,800],['Remove',820,1050]]) {
      const b=await page.evaluate((word,w,h)=>{
        const c=document.createElement('canvas'); c.width=w;c.height=h;
        const g=c.getContext('2d'),bg=g.createLinearGradient(0,0,w,0);
        bg.addColorStop(0,'#999');bg.addColorStop(1,'#fff');g.fillStyle=bg;g.fillRect(0,0,w,h);
        g.fillStyle='#111';g.font='bold 55px Arial';g.fillText(word+' Worksheet',65,130);
        g.font='36px Arial';g.fillText('Review your notes for the exam.',65,235);
        return c.toDataURL().split(',')[1];
      },word,w,h);
      const f=join(dir,word+'.png'); writeFileSync(f,Buffer.from(b,'base64'));files.push(f);
    }
    const bad=join(dir,'bad.jpg');writeFileSync(bad,'not a photo');
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await page.reload({waitUntil:'networkidle0'});
    await page.setOfflineMode(true);
    await button('.app','Scan');await page.waitForSelector('.scanner');
    await upload(bad); await page.waitForFunction(()=>document.querySelector('.scanner header').textContent.includes('could not be opened'));
    await upload(files[0]);await page.waitForSelector('.scanner img.flat');
    await scan('+ Another');await upload(files[1],files[2]);
    await page.waitForSelector('[aria-label="Page 3"]');
    await page.click('[aria-label="Page 3"]');await scan('Remove');
    await page.click('[aria-label="Page 2"]');await page.click('[aria-label="Move earlier"]');
    await scan('Full page');await scan('Rotate');await page.waitForFunction(()=>{const i=document.querySelector('.scanner img.flat');return i?.naturalHeight>i?.naturalWidth});
    for(let i=0;i<3;i++) await scan('Rotate');
    await page.waitForFunction(()=>{const i=document.querySelector('.scanner img.flat');return i?.naturalWidth>i?.naturalHeight});
    assert.equal(await page.$('.scanner input.field'),null,'PDF name input should be hidden behind More by default');
    await scan('More');
    await page.waitForSelector('.scanner input.field');
    await page.type('.scanner input.field','Test packet');
    for(const width of [375,820,1180]) {
      await page.setViewport({width,height:820,hasTouch:true});
      await new Promise(r=>setTimeout(r,250));
      assert.ok(await page.$eval('.scanner',el=>el.scrollWidth<=el.clientWidth && el.querySelector('main').clientHeight>100));
    }
    await scan('Preview');await page.waitForSelector('.scan-zoom img');await page.click('.scan-zoom');
    await shot('batch-review');await scan('Save PDF');
    await page.waitForSelector('.panel a[download]');
    const info=await page.evaluate(()=>[...window.moreganize.now().state.nodes.values()].filter(n=>n.kind==='scan'));
    assert.equal(info.length,1);assert.equal(info[0].meta.pages,'2');assert.match(info[0].text,/geometry[\s\S]*biology/i);
    await page.click('.panel a[download]');
    const file=join(dir,'Test packet.pdf');
    for(let i=0;i<100&&(!existsSync(file)||statSync(file).size===0);i++) await new Promise(r=>setTimeout(r,50));
    const doc=await PDFDocument.load(readFileSync(file));
    assert.equal(doc.getPageCount(),2);
    assert.deepEqual(doc.getPages().map(p=>p.getWidth()>p.getHeight()),[true,false]);
    await button('.panel','Open PDF');await page.waitForSelector('.book-reader input[name=page]');
    await button('.book-reader','Next');await page.waitForFunction(()=>document.querySelector('.book-reader input[name=page]').value==='2');
    await page.reload({waitUntil:'networkidle0'});
    await page.type('.ask input','which page biology');await page.keyboard.press('Enter');
    await page.waitForSelector('.page-hits button');assert.match(await page.$eval('.page-hits button',el=>el.textContent),/PDF p. 2/);
    console.log('PASS offline, preview, bad photo retry, sequential + batch capture, remove, reorder, rotate, single card, real two-page PDF download in order, navigation, page search after reload');
  } finally {rmSync(dir,{recursive:true,force:true});}
}
