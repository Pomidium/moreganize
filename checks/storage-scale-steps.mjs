import assert from 'node:assert/strict';
export default async function(page){
 const result=await page.evaluate(async()=>{
  const m=window.moreganize,bytes=new Uint8Array(8*1024*1024);
  for(let i=0;i<bytes.length;i+=65536)crypto.getRandomValues(bytes.subarray(i,i+65536));
  await m.putBlob('large',new Blob([bytes]));
  const put=IDBObjectStore.prototype.put;let full=0,writes=0,total=0;
  IDBObjectStore.prototype.put=function(data,key){
    if(this.transaction.db.name==='moreganize-alabaster'){
      if(key==='moreganize.db')full++;
      writes++;total+=data.byteLength??JSON.stringify(data).length;
    }
    return put.apply(this,arguments);
  };
  const start=performance.now();
  for(let i=0;i<20;i++)m.commit('user',[{op:'set',node:'board:bench',field:'ink:sample',value:'v'+i}]);
  while(Object.keys(localStorage).some(k=>k.startsWith('mg.wal.')))await new Promise(r=>setTimeout(r,10));
  const time=Math.round(performance.now()-start);
  IDBObjectStore.prototype.put=put;
  return {writes,full,total,time};
 });
 console.log('20 edits / 8 MiB attachment:',result);
 if(process.env.BASELINE)return;
 assert.equal(result.full,0);assert.ok(result.total<50000);
 await page.reload({waitUntil:'networkidle0'});
 assert.deepEqual(await page.evaluate(async()=>{
  const m=window.moreganize;
  return [m.now().state.fields.get('board:bench').get('ink:sample'),[...m.now().log.values()].filter(e=>e.field==='ink:sample').length,(await m.getBlob('large')).size];
 }),['v19',1,8388608]);
 console.log('PASS: no attachment rewrite, latest ink retained, history compacted after reload');
}
