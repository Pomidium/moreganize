// Disposable profile only. Faults disappear when the document reloads.
import assert from 'node:assert/strict';
export default async function(page){
  page.setDefaultTimeout(5500);
  const warnings=[];
  page.on('dialog',async d=>{warnings.push(d.message());await d.accept();});
  const fault=async both=>page.evaluate(both=>{
    const tx=IDBDatabase.prototype.transaction,put=Storage.prototype.setItem;
    const fail=()=>{throw new DOMException('Test: storage full','QuotaExceededError');};
    IDBDatabase.prototype.transaction=function(store,mode,...args){
      if(this.name==='moreganize-alabaster'&&mode==='readwrite')fail();
      return tx.call(this,store,mode,...args);
    };
    Storage.prototype.setItem=function(k,v){if(both&&k.startsWith('mg.wal.'))fail();return put.call(this,k,v);};
    window.restoreStorage=()=>{IDBDatabase.prototype.transaction=tx;Storage.prototype.setItem=put;};
  },both);
  const stroke=async x=>{
    await page.evaluate(()=>window.moreganize.canvas.setActiveTool({type:'freedraw'}));
    await page.mouse.move(x,300);await page.mouse.down();await page.mouse.move(x+80,410,{steps:10});await page.mouse.up();
    await new Promise(r=>setTimeout(r,850));
  };
  const ids=()=>page.evaluate(()=>window.moreganize.canvas.getSceneElements().filter(e=>e.type==='freedraw').map(e=>e.id).sort());
  const journal=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mg.wal.')).length);
  const reload=async()=>{await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('canvas.interactive');};
  await fault(false);await stroke(430);const first=await ids();assert.equal(first.length,1);
  assert.ok(warnings.length&&await journal());await reload();assert.deepEqual(await ids(),first);assert.equal(await journal(),0);
  console.log('PASS: failed database write recovered exactly once via journal');
  warnings.length=0;await fault(true);await stroke(550);assert.ok(warnings.length);assert.equal(await journal(),0);
  assert.deepEqual(await page.evaluate(()=>Promise.all([1,2].map(()=>window.moreganize.exportDatabase().then(()=>false,e=>e.message.includes('Backup paused'))))),[true,true]);
  assert.equal(warnings.length,1,'retry must not repeat the alert');
  await page.evaluate(()=>window.restoreStorage());await stroke(690);const all=await ids();assert.equal(all.length,3);
  await reload();assert.deepEqual(await ids(),all,'the next successful save must also persist previously failed changes');
  await fault(true);await stroke(780);const four=await ids();assert.equal(four.length,4);
  await page.evaluate(()=>window.restoreStorage());await new Promise(r=>setTimeout(r,3700));
  await reload();assert.deepEqual(await ids(),four,'a retry without a new edit should persist the last stroke');
  console.log('PASS: both writes refused, warning shown, space restored, all strokes survived next save and reload');
}
