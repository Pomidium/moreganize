// FIRST=1 node checks/shot.mjs checks/reset-steps.mjs
import assert from 'node:assert/strict';
export default async function(page){
  page.setDefaultTimeout(8000);
  await page.waitForSelector('.guide header button');await page.click('.guide header button');
  await page.evaluate(async()=>{
    const m=window.moreganize;
    await m.bringFile(new File(['sample'],'test.txt',{type:'text/plain'}));
    localStorage.setItem('unrelated','keep');localStorage.setItem('mg.google.who','test');
    const req=indexedDB.open('keyval-store');
    req.onupgradeneeded=()=>req.result.createObjectStore('keyval');
    await new Promise(resolve=>{req.onsuccess=()=>{
      const tx=req.result.transaction('keyval','readwrite');
      for(const k of ['mg.visual.1:sample','other'])tx.objectStore('keyval').put(true,k);
      tx.oncomplete=()=>{req.result.close();resolve()};
    }});
  });
  await page.click('[aria-label=Settings]');await page.click('a[href="?reset=1"]');
  await page.waitForSelector('[name=confirm]');
  assert.equal(await page.evaluate(()=>localStorage.getItem('mg.google.who')),'test');
  await page.type('[name=confirm]','ERASE');await page.click('.go');
  await page.waitForFunction(()=>document.querySelector('h2')?.innerText==='Reset complete');
  assert.deepEqual(await page.evaluate(async()=>{
    const req=indexedDB.open('keyval-store');
    const keys=await new Promise(resolve=>{req.onsuccess=()=>{const r=req.result.transaction('keyval').objectStore('keyval').getAllKeys();r.onsuccess=()=>resolve(r.result)}});
    return [localStorage.getItem('unrelated'),localStorage.getItem('mg.google.who'),keys,(await indexedDB.databases()).filter(x=>x.name.startsWith('moreganize-'))];
  }),['keep',null,['other'],[]]);
  await page.click('a.btn');await page.waitForSelector('.guide[open]');
  assert.equal(await page.evaluate(()=>window.moreganize.now().state.nodes.size),0);
  console.log('PASS reset: file removed, unrelated storage kept, onboarding returned');
}
