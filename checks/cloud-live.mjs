// Live smoke test. Use controlled synthetic data and an isolated trial, never a user's board.
// node checks/cloud-live.mjs [--stage]
import puppeteer from 'puppeteer-core';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {syncToken} from '../src/vault.ts';
import assert from 'node:assert/strict';
const stage=process.argv.includes('--stage');
const service='https://moreganize-board-sync-81b9.pomidium-apps-81b9.workers.dev';
const backend=service;
const site='https://pomidium.github.io/moreganize/';
const setup=JSON.parse(readFileSync(homedir()+'/Library/Application Support/Moreganize/board-setup.json')).SETUP;
const name='check-'+randomBytes(12).toString('hex'), password=randomBytes(24).toString('hex');
const token=await syncToken(name,password);
const browser = await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless:true});
const wait = ms => new Promise(r=>setTimeout(r,ms));
const launch = async first => {
 const context = await browser.createBrowserContext();const p=await context.newPage();
 p.on('pageerror',e=>console.log('Page error:',e.message.slice(0,120)));
 await p.setViewport({width:first?820:1280,height:first?1180:820,hasTouch:first,deviceScaleFactor:1});
 await p.evaluateOnNewDocument(()=>localStorage.setItem('mg.setup.seen','1'));
 await p.setRequestInterception(true);
 p.on('request',async r=>{
  const url=r.url();
  if(stage && url.startsWith(site)) {
   const res=await fetch('http://localhost:4173/'+url.slice(site.length));
   return r.respond({status:res.status,contentType:res.headers.get('content-type'),body:Buffer.from(await res.arrayBuffer())});
  }
  if(url.startsWith(service) && url.endsWith('/create')) {
   const headers={...r.headers()}; delete headers.host; delete headers['content-length'];
   // Trial flag lets the test clean up only its own account after verification.
   const path=url.slice(service.length)+(url.endsWith('/create')?'?trial=1':'');
   if(r.method()==='POST' && url.endsWith('/create')) headers['x-setup']=setup;
   return r.continue({url:backend+path,headers});
  }
  return r.continue();
 });
 p.on('response',r=>{if(r.url().startsWith(service) && r.status()>=400) console.log(r.status(),new URL(r.url()).pathname.split('/')[1]);});
 p.setDefaultTimeout(18000);
 await p.goto(site,{waitUntil:'networkidle0'});
 await p.waitForSelector('button[aria-label="Account"]');await p.click('button[aria-label="Account"]');
 if(!first)await p.click('.account .row:nth-of-type(2) button:nth-child(2)');
 await p.type('.account [name=name]',name);await p.type('.account [name=password]',password);
 if(first){await p.type('.account [name=repeat]',password);await p.type('[name=setup]','trial');}
 await p.click('.account form .go');
 await p.waitForSelector('.account h3,.account [role=alert]');
 await check(p);return p;
};
async function check(p) {
 const error=await p.evaluate(()=>document.querySelector('.account [role=alert]')?.textContent);
 if(error) throw Error(error);
}
async function synced(p) {
 await p.waitForFunction(()=>document.querySelector('.account [role=alert]') || document.querySelector('.account [role=status]')?.textContent.startsWith('Synced'));
 await check(p);
}
try {
 const a=await launch(true);
 await a.evaluate(async()=>{
   const m=window.moreganize;
   await m.bringFile(new File(['A sample booklet.\n'+ 'x'.repeat(815000)],'sample.txt',{type:'text/plain'}));
   m.commit('user',[{op:'set',node:'app',field:'test-a',value:'first'}]);
 });
 await wait(350);await synced(a);
 console.log('First device: registered and uploaded a multi-part file.');
 const b=await launch(false);await synced(b);
 const result=await b.evaluate(async()=>{
   const m=window.moreganize, s=m.now().state;
   const file=[...s.nodes.values()].find(n=>n.meta.name==='sample.txt');
   const blob=await m.getBlob(file.id);return [s.fields.get('app').get('test-a'),blob.size,(await blob.text()).slice(0,17)];
 });
 assert.deepEqual(result,['first',815018,'A sample booklet.']);
 console.log('Second device: signed in, restored file and event.');
 await Promise.all([a,b].map((p,i)=>p.evaluate(i=>window.moreganize.commit('user',[
  {op:'set',node:'app',field:i?'test-b':'test-c',value:i?'second':'third'},
  {op:'set',node:'app',field:'shared',value:String(i)}]),i)));
 await wait(350);await synced(b);
 await a.bringToFront();
 await a.waitForFunction(()=>window.moreganize.now().state.fields.get('app')?.get('test-b')==='second',{timeout:35000});
 await synced(a);
 await b.bringToFront();
 await b.waitForFunction(()=>window.moreganize.now().state.fields.get('app')?.get('test-c')==='third',{timeout:35000});
 await synced(b);
 const shared=await Promise.all([a,b].map(p=>p.evaluate(()=>window.moreganize.now().state.fields.get('app').get('shared'))));
 assert.ok(['0','1'].includes(shared[0]));assert.equal(shared[0],shared[1]);
 console.log('PASS simultaneous edits, same-field convergence');
 console.log('PASS automatic two-way encrypted sync',stage?'staged app':'live Pages app','live Worker');
} finally {
 await browser.close();
 const r=await fetch(backend+'/clear-test',{method:'POST',headers:{authorization:'Bearer '+token,'X-Setup':setup},body:randomBytes(32)});
 console.log('Temporary trial removed:',r.status===204?'yes':r.status);
}
