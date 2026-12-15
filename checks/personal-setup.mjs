// Opt in: tests the existing Mac accounts; never clicks deploy or prints account details.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
  const url='http://localhost:4173/__moreganize/school';
  const p=await browser.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.name));
  await p.goto(url);
  assert.equal(await p.$('li'),null);
  await p.click('#refresh');
  await p.waitForFunction(()=>document.querySelector('li')&&!document.querySelector('main').inert,{timeout:90000});
  console.log(await p.$$eval('h2',hs=>hs.map(h=>h.textContent)));
  assert.deepEqual(errors,[]);
  assert.equal(await p.$$eval('.done',s=>s.length),4);
  if(await p.$('input[type=checkbox]')){
    assert.equal(await p.$eval('li:last-child button',b=>b.disabled),true);
    await p.click('input[type=checkbox]');assert.equal(await p.$eval('li:last-child button',b=>b.disabled),false);
  }
  await p.setViewport({width:375,height:720});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('PASS: saved accounts, readiness and narrow screen. No deployment.');
}finally{await browser.close()}
