// Verify the ordinary Mac bookmark in a disposable profile, never the user's session.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const rev=process.argv[2];
assert.match(rev,/^[a-f0-9]{40}$/);
const site='http://localhost:4173/';
const browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,timeout:10000});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(site);
  await page.waitForSelector('.start-school');
  const running=await page.evaluate(()=>document.documentElement.dataset.release);
  assert.equal(running,rev.slice(0,12));
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const worker=await page.evaluate(()=>new Promise(resolve=>{
    const {port1,port2}=new MessageChannel();
    port1.onmessage=e=>resolve(e.data);setTimeout(()=>resolve(null),3000);
    navigator.serviceWorker.controller.postMessage('moreganize-release',[port2]);
  }));
  assert.equal(worker,running);
  console.log(`Verified ${running}: the app opened and the offline worker matches.`);
}finally{await browser.close();}
