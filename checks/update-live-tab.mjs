// Serve two builds behind the same bookmark in a disposable browser profile.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const root=resolve('dist');
const html=readFileSync('dist/index.html','utf8');
const current=html.match(/data-release="(\w+)"/)[1];
let version='111111111111';
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve(root,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(root+'/'))return res.writeHead(404).end();
  try{
    let body=readFileSync(file);
    if(path==='/'||path==='/index.html'||path==='/sw.js')body=body.toString().replace(current,version);
    res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json'})[extname(file)]??'application/octet-stream');
    res.setHeader('Cache-Control','public,max-age=86400');res.end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const site=`http://127.0.0.1:${server.address().port}/`;
const zen=process.argv.includes('--zen');
const browser=await puppeteer.launch(zen?{browser:'firefox',executablePath:'/Applications/Zen.app/Contents/MacOS/zen',headless:true}:{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
 const p=await browser.newPage();p.setDefaultTimeout(20000);p.on('pageerror',e=>console.error(e.message));
 await p.goto(site);await p.waitForSelector('.start-notebook');await p.click('.start-notebook');
 await p.waitForFunction(()=>navigator.serviceWorker.controller && window.moreganize.canvas?.getAppState().activeTool.type==='freedraw');
 await p.mouse.move(210,300);await p.mouse.down();await p.mouse.move(350,355,{steps:14});await p.mouse.up();
 const strokes=()=>p.evaluate(()=>window.moreganize.canvas.getSceneElements().map(e=>e.id));
 const ids=await strokes();assert.equal(ids.length,1);
 version=current;
 if(process.argv.includes('--startup')){
   const next=await browser.newPage();await next.goto(site);
   await next.waitForSelector('canvas.interactive');
   assert.equal(await next.evaluate(()=>document.documentElement.dataset.release),current);
   await next.close();
 } // No manual update trigger: an open tab must notice the deployment itself.
 await p.waitForSelector('.update-bar');assert.equal(await p.evaluate(()=>document.documentElement.dataset.release),'111111111111');
 await p.click('.update-bar .plain');await p.click('[aria-label=Settings]');await p.waitForSelector('.update-check button');
 assert.match(await p.$eval('.update-check button',e=>e.innerText),/refresh to update/i);
 await Promise.all([p.waitForNavigation(),p.click('.update-check button')]);
 await p.waitForFunction(()=>window.moreganize?.canvas?.getSceneElements().length===1);
 assert.deepEqual(await strokes(),ids);assert.equal(await p.evaluate(()=>document.documentElement.dataset.release),current);
 assert.equal(await p.$('.guide'),null);assert.equal(await p.$('.update-bar'),null);
 await p.click('[aria-label=Settings]');await p.waitForSelector('.update-check button');await p.click('.update-check button');
 await p.waitForFunction(()=>document.querySelector('.update-check span')?.textContent.includes('up to date'));
 await p.evaluate(()=>localStorage.setItem('mg.settings',JSON.stringify({model:'gpt-6.3-astra',key:'fixture-only'})));
 await p.goto(site+'?setup=models');await p.waitForSelector('.test-astra');
 version='222222222222';
 await p.waitForSelector('.guide-update button');
 assert.equal(await p.evaluate(()=>document.documentElement.dataset.release),current);
 await Promise.all([p.waitForNavigation(),p.click('.guide-update button')]);
 await p.waitForSelector('.test-astra');
 assert.equal(await p.evaluate(()=>document.documentElement.dataset.release),version);
 assert.equal(await p.$('.guide-update'),null);
 console.log('PASS',await browser.version(),'same bookmark, automatic detection, Later, consented refresh, ink kept, manual check, setup refresh resumes model test');
} finally {await browser.close();server.close();}
