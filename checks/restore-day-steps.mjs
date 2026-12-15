// Full portable recovery drill: actual downloaded file is the only bridge.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {PDFDocument} from 'pdf-lib';
export default async function(page,shot){
  const dir=mkdtempSync(join(tmpdir(),'mg-drill-'));
  const password='disposable trial '+Date.now();
  const ctx=await page.browser().createBrowserContext();
  const errors=[];
  const start=async p=>{
    p.setDefaultTimeout(12000);
    p.on('pageerror',err=>errors.push(err.message));
    await p.waitForSelector('canvas.interactive');
    await p.evaluate(async()=>{window.moreganize.enableSemantic(false);await navigator.serviceWorker.ready;});
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await p.setOfflineMode(true);
  };
  const account=async p=>{await p.click('.setup-dock [aria-label=Account]');await p.waitForSelector('.account-entry');};
  const snapshot=async p=>p.evaluate(async()=>{
    const m=window.moreganize,s=m.now().state;
    const hashes=[];
    for(const id of await m.blobKeys()){
      const file=await m.getBlob(id);hashes.push([id,file.name,file.type,file.size,Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())))]);
    }
    return {nodes:[...s.nodes].sort(),fields:[...s.fields].map(([id,f])=>[id,[...f].filter(([k])=>!['ask','board'].includes(k)).sort()]).sort(),hashes};
  });
  try{
    await start(page);
    const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
    const pdf=await PDFDocument.create();pdf.addPage().drawText('Portable copy fixture');
    await page.evaluate(async bytes=>{
      const m=window.moreganize;
      const id=await m.bringFile(new File([Uint8Array.from(bytes)],'Trip.pdf',{type:'application/pdf'}));
      m.commit('user',[
        {op:'set',node:id,field:'markup:1:test',value:JSON.stringify({color:'#000000',size:2,points:[[25,30,500],[51,62,450]]})},
        {op:'add',node:{id:'trip',kind:'note',title:'Collect maps',text:'',meta:{}}},
        {op:'set',node:'trip',field:'workflow',value:'Waiting'},
        {op:'set',node:'trip',field:'due',value:'1800000000000'},
        {op:'set',node:'trip',field:'project:travel',value:'Travel'},
        {op:'set',node:'app',field:'savedSearch:is:waiting',value:'is:waiting'},
        {op:'link',from:id,to:'trip',label:'about'},
      ]);
    },[...await pdf.save()]);
    await page.click('.tools-trigger');await page.click('.tools .tool-actions button:first-child');
    await page.type('.tools form input','Trip journal');await page.click('.tools form .go');
    await page.waitForSelector('.notebook canvas.interactive');await wait(400);
    await page.mouse.move(450,330);await page.mouse.down();await page.mouse.move(545,445,{steps:12});await page.mouse.up();
    await page.click('[aria-label="next page"]');await page.waitForFunction(()=>document.querySelector('.pager .n')?.textContent==='2 / 2');
    await page.click('.back-board');await page.waitForSelector('.cover-page');await wait(350);
    await account(page);await page.click('.local-copy');await page.type('[name=password]',password);await page.type('[name=repeat]',password);
    await page.click('.account-entry .go');await page.waitForSelector('.account [name=file]');
    let name;for(let i=0;i<100&&!name;i++){name=readdirSync(dir).find(f=>f.endsWith('.mgz'));if(!name)await wait(80);}
    assert.ok(name,'No download');const path=join(dir,name);const bytes=readFileSync(path);
    assert.equal(bytes.subarray(0,4).toString(),'MGZ1');assert.ok(!bytes.includes('Trip journal'));
    const original=await snapshot(page);assert.equal(original.hashes.length,1);
    assert.ok(original.fields.some(([,f])=>f.some(([k,v])=>k.startsWith('ink:')&&v.includes('freedraw'))));
    const fresh=await ctx.newPage();await fresh.evaluateOnNewDocument(()=>localStorage.setItem('mg.setup.seen','1'));
    await fresh.goto(page.url(),{waitUntil:'networkidle0'});await start(fresh);await account(fresh);
    await fresh.click('[data-mode=file]');
    const upload=async file=>{await fresh.waitForSelector('[name=file]');await (await fresh.$('[name=file]')).uploadFile(file);};
    const unchanged=async()=>assert.deepEqual(await fresh.evaluate(async()=>[window.moreganize.now().state.nodes.size,await window.moreganize.blobKeys(),localStorage.getItem('mg.vault.owner')]),[0,[],null]);
    bytes[bytes.length-1]^=1;const bad=join(dir,'damaged.mgz');writeFileSync(bad,bytes);
    await upload(bad);await fresh.type('[name=password]',password);await fresh.click('.account-entry .go');await fresh.waitForSelector('.account [role=alert]');await unchanged();
    await upload(path);await fresh.click('.verify-copy');await fresh.waitForFunction(()=>document.querySelector('.account [role=status]')?.textContent.startsWith('Verified'));
    await unchanged();assert.match(await fresh.$eval('.account [role=status]',e=>e.textContent),/Notebooks: 1 · Pages: 2 · Attachments: 1/);
    await fresh.click('.account-entry .go');await fresh.waitForSelector('.account h3');await wait(300);
    const verify=async()=>{
      const result=await snapshot(fresh);assert.deepEqual(result,original);
      assert.ok(await fresh.evaluate(()=>window.moreganize.now().state.edges.some(e=>e.to==='trip'&&e.label==='about')));
    };
    await verify();
    await fresh.click('.account details summary');
    await (await fresh.$('[name=copy]')).uploadFile(path);await fresh.type('[name=secret]',password);
    await fresh.click('.account details button');await fresh.waitForSelector('.account details .registration-ok');
    assert.match(await fresh.$eval('.account details .registration-ok',el=>el.textContent),/^Verified /);
    await verify();await fresh.reload({waitUntil:'domcontentloaded'});await fresh.waitForSelector('.cover-page');await verify();
    await fresh.click('.cover-page');await fresh.waitForSelector('.notebook canvas.interactive');await fresh.click('[aria-label="previous page"]');
    await fresh.waitForFunction(()=>window.moreganize.canvas.getSceneElements().some(e=>e.type==='freedraw'));
    assert.deepEqual(errors,[]);
    console.log('PASS: offline .mgz download, damaged copy rejected, check-only left empty profile unchanged, fresh offline import and reload recovered file SHA-256, markup, records, links, projects, deadline, saved view and rendered notebook ink');
  }finally{await ctx.close();rmSync(dir,{recursive:true,force:true});}
}
