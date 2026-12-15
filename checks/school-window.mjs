// Exercise the real Mac window without opening or reading the user's mailbox.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const zen=process.argv.includes('--zen');
const browser=await puppeteer.launch(zen?{browser:'firefox',executablePath:'/Applications/Zen.app/Contents/MacOS/zen'}:{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
  const p=await browser.newPage();const errors=[],posts=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(r.method()==='POST')posts.push(r.url())});
  await p.goto('http://localhost:4173/');await p.waitForSelector('.guide .advance');await p.click('.guide .advance');
  await p.click('[data-step=google]');await p.click('.guide-body summary');
  await p.waitForSelector('.school-guide a',{visible:true});
  const href=await p.$eval('.school-guide a',a=>a.href);
  assert.equal(href,'http://localhost:4173/__moreganize/school');
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await p.goto(href);await p.waitForSelector('#refresh');
  assert.equal(await p.$eval('#refresh',b=>b.textContent),'Check my connections');
  assert.equal(await p.$('input,li'),null);
  assert.ok(!posts.includes(href));assert.deepEqual(errors,[]);
  if(process.argv.includes('--fixture')){
    await p.click('#refresh');await p.waitForSelector('li');
    assert.match(await p.$eval('li',e=>e.innerText),/Install Composio/);
  }
  console.log('PASS',await browser.version(),'Mac setup, no zip, no API field, consent before access');
}finally{await browser.close()}
