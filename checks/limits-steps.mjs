import assert from 'node:assert/strict';
export default async function(page){
 let calls=0;
 await page.setRequestInterception(true);
 page.on('request',req=>{
  if(!req.url().startsWith('https://ai.test/'))return req.continue();
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
  if(req.method()==='OPTIONS')return req.respond({status:204,headers});
  calls++;
  return req.respond({headers,body:JSON.stringify({choices:[{message:{content:'ready'}}]})});
 });
 await page.evaluate(async()=>{
  const m=window.moreganize;m.saveSettings({...m.settings(),provider:'openai',baseUrl:'https://ai.test/v1',key:'test',model:'example',dailyCalls:3});
  await m.bringFile(new File(['Please finish this school worksheet on Friday.'],'Reading.txt',{type:'text/plain'}));
 });
 assert.equal(calls,0);
 const go=()=>page.evaluate(async()=>{
  const m=window.moreganize;
  const result=await Promise.allSettled(Array.from({length:8},()=>m.world.complete({tools:[],system:'Read',messages:[{role:'user',text:'test'}]})));
  return result.filter(r=>r.status==='fulfilled').length;
 });
 assert.equal(await go(),3);assert.equal(calls,3);
 await page.reload({waitUntil:'networkidle0'});assert.equal(await go(),0);assert.equal(calls,3);
 await page.type('.ask input','Reading');await page.keyboard.press('Enter');
 await page.waitForSelector('.matches button',{timeout:5000});assert.equal(calls,3);
 await page.click('button[aria-label="Settings and setup"]');await page.waitForSelector('.safekeeping');
 await page.waitForFunction(()=>document.querySelector('.safekeeping').innerText.includes('3 of 3'));
 console.log('PASS: no automatic text upload by default, concurrent request cap, reload and usage display');
}
