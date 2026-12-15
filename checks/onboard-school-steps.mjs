import assert from 'node:assert/strict';
export default async function(page,shot){
  page.setDefaultTimeout(6000);
  const host='school.example.workers.dev';let attempt=0;
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(new URL(req.url()).host!==host)return req.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET','access-control-allow-headers':'Authorization','content-type':'application/json'};
    if(req.method()==='OPTIONS')return req.respond({status:204,headers});
    attempt++;
    const after=Number(new URL(req.url()).searchParams.get('after'));
    const items=attempt===2?[{node:{kind:'email',id:'gmail:1',title:'Lab',text:'',meta:{}}},{node:{kind:'assignment',id:'classroom:123:321',title:'Read',text:'',meta:{}}}]:[];
    const poll={checked:Date.now(),pending:false,minutes:30};
    return req.respond({status:200,headers,body:JSON.stringify({version:1,collector:'mac',source:'school-test',after,next:after+items.length,more:false,items,classroom:poll,gmail:poll})});
  });
  const tap=async s=>{await page.waitForSelector(s,{visible:true});await page.tap(s);};
  await page.setViewport({width:820,height:1180,deviceScaleFactor:1,hasTouch:true});await shot('onboarding');
  await page.click('.guide .advance');
  await tap('[data-step=google]');await tap('.guide-body summary');await page.waitForSelector('.school-guide');await new Promise(r=>setTimeout(r,700));await shot('school-guide');
  assert.equal(await page.$eval('.school-guide a',e=>e.href),'http://localhost:4173/__moreganize/school');
  assert.equal(await page.$('.school-guide [download]'),null);
  await page.type('[aria-label="Composio pairing code"]',`cp1.${host}.${'x'.repeat(43)}`);
  await tap('.connect .row .btn');await page.waitForSelector('[data-service=gmail]');
  assert.match(await page.$eval('.school-status',e=>e.innerText),/no items received/);
  const mark=()=>page.$eval('[data-line=google]',e=>e.dataset.mark);
  assert.equal(await mark(),'todo');await tap('.connect .row .btn');await page.waitForSelector('[data-line=google][data-mark=done]');
  assert.equal(await page.$$eval('.school-status [data-service]',els=>els.filter(e=>e.innerText.includes('Items received')).length),2);
  await tap('.connect .row .btn');await page.waitForFunction(()=>document.querySelector('.school-status').innerText.includes('Items received'));
  assert.equal(await mark(),'done');assert.equal(attempt,3);
  console.log('PASS: Welcome → Mac setup → private pairing → empty checks → both services delivered → no repeats');
}
