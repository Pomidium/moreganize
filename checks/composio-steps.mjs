import assert from 'node:assert/strict';
export default async function(page,shot){
  const key='x'.repeat(43),host='moreganize-school.example.workers.dev';
  const requests=[];
  await page.setRequestInterception(true);
  page.on('request',req=>{
    const u=new URL(req.url());if(u.host!==host) return req.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET','access-control-allow-headers':'Authorization','content-type':'application/json'};
    if(req.method()==='OPTIONS')return req.respond({status:204,headers});
    assert.equal(req.headers().authorization,'Bearer '+key);
    const after=Number(u.searchParams.get('after')); requests.push(after);
    const items=after===0?[{node:{id:'gmail:first',kind:'email',title:'Lab moved',text:'Tuesday',meta:{}}}]:after===1?[{node:{id:'classroom:123:111',kind:'assignment',title:'Biology lab',text:'Lab',meta:{course:'Biology'}}}]:[];
    const poll={minutes:60,checked:Date.now(),pending:false};
    const classroom={...poll,minutes:30,...(requests.length>=3?{error:'Access denied by school'}:{})};
    return req.respond({status:200,headers,body:JSON.stringify({version:1,source:'fixture-cloud',after,next:after+items.length,items,more:after===0,gmail:poll,classroom})});
  });
  async function settings(){
    await page.click('.main-menu-trigger');await page.waitForSelector('.dropdown-menu-item');
    await page.evaluate(()=>[...document.querySelectorAll('.dropdown-menu-item')].find(b=>b.textContent.includes('Settings')).click());
    await page.waitForSelector('.connect .ways button.on');
  }
  await settings();
  await page.click('[data-line=google] .head');
  assert.match(await page.$eval('[data-part=google] h3',e=>e.textContent),/Automatically organize Gmail and Google Classroom/);
  assert.match(await page.$eval('.ways .on',el=>el.textContent),/Composio · Recommended/);
  const code='[aria-label="Composio pairing code"]';
  await page.type(code,`cp1.${host}.${key}`);
  await page.click('.connect .row .btn');
  await page.waitForFunction(()=>window.moreganize.now().state.nodes.has('classroom:123:111'),{timeout:12000});
  assert.deepEqual(requests,[0,1]);
  assert.match(await page.$eval('.connect',e=>e.innerText),/Classroom every 30 min · Gmail every 60 min/);
  await page.reload({waitUntil:'networkidle0'});await settings();
  await page.waitForSelector('.connect .problem');
  assert.match(await page.$eval('.connect .problem',e=>e.innerText),/Access denied by school/);
  assert.deepEqual(requests,[0,1,2]);
  assert.equal(await page.evaluate(()=>window.moreganize.now().state.nodes.size),2);
  await page.$eval('.connect .ways',el=>el.scrollIntoView());await shot('composio');
  await page.click('.connect .row button.plain');
  assert.equal(await page.evaluate(()=>window.moreganize.settings().googleWay),'off');
  console.log('PASS: default, pairing, two pages, persistent cursor, partial refusal, unpair');
}
