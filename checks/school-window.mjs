// Exercise the real Mac window without opening or reading the user's mailbox.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const zen=process.argv.includes('--zen');
const browser=await puppeteer.launch(zen?{browser:'firefox',executablePath:'/Applications/Zen.app/Contents/MacOS/zen'}:{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
  const p=await browser.newPage();const errors=[],posts=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(r.method()==='POST')posts.push(r.url())});
  await p.goto('http://localhost:4173/?setup=school');
  const href='http://localhost:4173/__moreganize/school';
  await p.waitForSelector('.open-school',{visible:true});
  await p.evaluate(()=>{const original=window.open;window.open=()=>null;document.querySelector('.open-school').click();window.open=original});
  await p.waitForFunction(()=>document.querySelector('.school-guide').innerText.includes('Allow pop-ups'));
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  const target=browser.waitForTarget(t=>t.url()===href,{timeout:8000});
  await p.click('.open-school');
  const helper=await (await target).page();await helper.waitForSelector('#refresh');
  await p.waitForFunction(()=>document.querySelector('.open-school').innerText.includes('Return to school setup'));
  assert.equal(await p.$('[aria-label="Composio pairing code"]'),null);
  assert.equal(await helper.$eval('#refresh',b=>b.textContent),'Check my connections');
  assert.equal(await helper.$('input,li'),null);
  assert.ok(!posts.includes(href));assert.deepEqual(errors,[]);
  if(process.argv.includes('--fixture')){
    await helper.click('#refresh');await helper.waitForSelector('li');
    assert.match(await helper.$eval('li',e=>e.innerText),/Install Composio/);
    const host='test.school.workers.dev',code=`cp1.${host}.${'x'.repeat(43)}`;
    await helper.setRequestInterception(true);
    helper.on('request',r=>{
      if(r.url()!==href||r.method()!=='POST')return r.continue();
      const steps=[{title:'Pair',detail:'Ready',action:'copy',button:'Copy private pairing code'}];
      return r.respond({contentType:'application/json',body:JSON.stringify({steps,pairing:r.headers()['x-action']==='pair'?code:undefined})});
    });
    await p.setRequestInterception(true);let deliveries=0;
    p.on('request',r=>{
      if(new URL(r.url()).host!==host)return r.continue();
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'Authorization'};
      if(r.method()==='OPTIONS')return r.respond({headers,status:204});
      deliveries++;
      const poll={checked:Date.now(),minutes:30,pending:false};
      const items=[{node:{id:'gmail:sample',kind:'email',title:'Sample',text:'',meta:{}}}];
      return r.respond({headers,contentType:'application/json',body:JSON.stringify({version:1,collector:'mac',source:'fixture',after:0,next:1,items,more:false,gmail:poll,classroom:poll})});
    });
    await helper.click('#refresh');await helper.waitForFunction(()=>document.querySelector('li button')?.textContent==='Connect this Mac');
    assert.equal(deliveries,0);await helper.click('li button');
    await p.waitForSelector('.review-school',{timeout:6500});assert.equal(deliveries,1);
    assert.equal(await p.evaluate(()=>localStorage.getItem('mg.guide.v3')?.includes('cp1.')??false),false);
  }
  console.log('PASS',await browser.version(),'Mac setup, no zip, no API field, consent before access');
}finally{await browser.close()}
