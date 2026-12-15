// Simulate a cached older site with a pinned tab. No access to a real browser profile.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const template=readFileSync('scripts/sw.template.js','utf8');
let version='previous';
const server=createServer((req,res)=>{
  const path=req.url.split('?')[0];
  res.setHeader('Cache-Control','no-cache');
  const asset=`assets/index-${version}.js`;
  if(path==='/'){
    res.setHeader('Content-Type','text/html');
    return res.end(`<html data-release="${version}"><script src="./${asset}"></script><input id="draft">`);
  }
  res.setHeader('Content-Type','text/javascript');
  if(path==='/sw.js')return res.end(template.replace('__VERSION__',version).replace('__FILES__',JSON.stringify(['./','./'+asset])).replace('__LAZY__','[]'));
  if(path==='/'+asset && version!=='badbuild')return res.end(`window.release='${version}';navigator.serviceWorker.register('./sw.js')`);
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const site=`http://127.0.0.1:${server.address().port}/`;
const browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
  const old=await browser.newPage();await old.goto(site);
  await old.waitForFunction(()=>navigator.serviceWorker.controller);
  await old.type('#draft','unfinished');
  await old.evaluate(()=>localStorage.setItem('mg.setup.seen','1'));
  version='newest01';
  await old.evaluate(async()=>{
    const reg=await navigator.serviceWorker.ready;
    const changed=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',()=>resolve(true),{once:true}));
    await reg.update();return changed;
  });
  const page=await browser.newPage();await page.goto(site);
  assert.equal(await page.evaluate(()=>window.release),'newest01');
  assert.deepEqual(await old.evaluate(()=>[window.release,document.querySelector('#draft').value,localStorage.getItem('mg.setup.seen')]),['previous','unfinished','1']);
  assert.ok(await old.evaluate(async()=>(await fetch('./assets/index-previous.js')).ok));
  version='badbuild';
  await page.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;await reg.update();const sw=reg.installing;if(sw)await new Promise(resolve=>sw.addEventListener('statechange',()=>{if(sw.state==='redundant')resolve()}));});
  await page.setOfflineMode(true);await page.reload();assert.equal(await page.evaluate(()=>window.release),'newest01');
  console.log('PASS: new tab updated, draft and settings kept, prior imports available, failed update kept good offline release');
}finally{await browser.close();server.close();}
