// Live smoke test. Use controlled synthetic data and an isolated trial, never a user's board.
// node checks/cloud-live.mjs [--stage | --mac]
import puppeteer from 'puppeteer-core';
import {existsSync,readFileSync,rmSync} from 'node:fs';
import {homedir} from 'node:os';
import {createHash,randomBytes} from 'node:crypto';
import {syncToken} from '../src/vault.ts';
import assert from 'node:assert/strict';
const stage=process.argv.includes('--stage');
const mac=process.argv.includes('--mac');
assert.ok(!(stage && mac),'Choose either staged clients or Mac + hosted');
const service='https://moreganize-board-sync-81b9.pomidium-apps-81b9.workers.dev';
const backend=service;
let erased=false;
const site='https://pomidium.github.io/moreganize/';
const setup=JSON.parse(readFileSync(homedir()+'/Library/Application Support/Moreganize/board-setup.json')).SETUP;
const name='check-'+randomBytes(12).toString('hex'), password=randomBytes(24).toString('hex');
const trialFile=homedir()+'/Library/Application Support/Moreganize/Accounts/'+name+'.vault';
if(mac)assert.ok(!existsSync(trialFile));
const token=await syncToken(name,password);
const browser = await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless:true});
const wait = ms => new Promise(r=>setTimeout(r,ms));
const launch = async first => {
 const context = await browser.createBrowserContext();const p=await context.newPage();
 p.on('pageerror',e=>console.log('Page error:',e.message.slice(0,120)));
 const tablet=mac?!first:first;
 await p.setViewport({width:tablet?820:1280,height:tablet?1180:820,hasTouch:tablet,deviceScaleFactor:1});
 await p.evaluateOnNewDocument(()=>localStorage.setItem('mg.setup.seen','1'));
 // A staged tab must never use the hosted release's cached assets.
 if(stage)await p.setBypassServiceWorker(true);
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
 await p.goto(mac && first?'http://localhost:4173/':site,{waitUntil:'networkidle0'});
 await p.waitForSelector('button[aria-label="Account"]');await p.click('button[aria-label="Account"]');
 // The previous hosted UI defaults to Create; the iPad-first UI defaults to Sign in.
 if(first && await p.$('[data-mode=create]'))await p.click('[data-mode=create]');
 if(!first && await p.$('.account [name=setup]'))await p.click('.account .row:nth-of-type(2) button:nth-child(2)');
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
 const a=await launch(true);await synced(a);
 console.log('App bundle:',await a.$eval('script[type=module]',e=>new URL(e.src).pathname.split('/').pop()));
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
 if(mac)assert.ok(existsSync(trialFile),'Launcher did not create an encrypted Mac copy');
 await Promise.all([a,b].map(p=>p.setOfflineMode(true)));
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>!navigator.onLine)));
 await Promise.all([a,b].map((p,i)=>p.evaluate(i=>window.moreganize.commit('user',[
  {op:'set',node:'app',field:i?'test-b':'test-c',value:i?'second':'third'},
  {op:'set',node:'app',field:'shared',value:String(i)}]),i)));
 await wait(4000);
 await Promise.all([a,b].map(p=>p.setOfflineMode(false)));
 await b.bringToFront();
 await b.waitForFunction(()=>document.querySelector('.account [role=status]')?.textContent.startsWith('Synced'),{timeout:45000});
 await a.bringToFront();
 await a.waitForFunction(()=>window.moreganize.now().state.fields.get('app')?.get('test-b')==='second',{timeout:35000});
 await synced(a);
 await b.bringToFront();
 await b.waitForFunction(()=>window.moreganize.now().state.fields.get('app')?.get('test-c')==='third',{timeout:35000});
 await synced(b);
 const shared=await Promise.all([a,b].map(p=>p.evaluate(()=>window.moreganize.now().state.fields.get('app').get('shared'))));
 assert.ok(['0','1'].includes(shared[0]));assert.equal(shared[0],shared[1]);
 console.log('PASS simultaneous edits, same-field convergence');
 // Compare the entire file and edits, then reload, sign in and repeat. A third
 // clean profile rules out the local caches masking a missing cloud change.
 const hash=createHash('sha256').update('A sample booklet.\n'+'x'.repeat(815000)).digest('hex');
 async function verify(p){
   const actual=await p.evaluate(async()=>{
     const m=window.moreganize,s=m.now().state,f=s.fields.get('app');
     const files=[...s.nodes.values()].filter(n=>n.meta.name==='sample.txt');
     const blob=await m.getBlob(files[0].id);
     const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
     return [files.length,Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join(''),...['test-a','test-b','test-c','shared'].map(k=>f.get(k))];
   });
   assert.deepEqual(actual,[1,hash,'first','second','third',shared[0]]);
 }
 for(const p of [a,b]){
   await p.bringToFront();await verify(p);await p.reload({waitUntil:'networkidle0'});
   await p.waitForSelector('button[aria-label="Sign in"]');await p.click('button[aria-label="Sign in"]');
   await p.type('.account [name=password]',password);await p.click('.account form .go');await synced(p);await verify(p);
 }
 const fresh=await launch(false);await synced(fresh);await verify(fresh);
 console.log('PASS offline edits, reload + sign-in on both clients, clean third restore, exact file SHA-256');
 console.log('PASS automatic two-way encrypted sync',mac?'Mac launcher + live Pages app':stage?'staged app':'live Pages app','live Worker');
 if(process.argv.includes('--reset-trial')){
   // Only the disposable account generated in this run, from an isolated context.
   await a.browserContext().close();await b.browserContext().close();
   await fresh.goto(site+'?reset=1',{waitUntil:'networkidle0'});
   await fresh.waitForSelector('[name=confirm]');
   assert.ok(await fresh.$eval('input[type=checkbox]',e=>e.checked));
   assert.ok(await fresh.$eval('[name=name]',(e,n)=>e.value===n,name));
   await fresh.type('[name=password]',password);await fresh.type('[name=confirm]','ERASE');
   await fresh.click('form .go');
   await fresh.waitForFunction(()=>document.querySelector('h2')?.innerText==='Reset complete');
   assert.match(await fresh.$eval('[role=status]',e=>e.innerText),/Cloud account deletion verified/);
   erased=true;
   console.log('PASS disposable cloud account deleted with verified absence');
 }

} finally {
 await browser.close();
 if(mac && existsSync(trialFile)){
   rmSync(trialFile);
   console.log('Temporary Mac copy removed:',!existsSync(trialFile));
 }
 const r=await fetch(backend+'/clear-test',{method:'POST',headers:{authorization:'Bearer '+token,'X-Setup':setup},body:randomBytes(32)});
 console.log('Temporary trial removed:',r.status===204||erased&&r.status===404?'yes':r.status);
 if(erased)assert.equal(r.status,404);
 if(![204,404].includes(r.status))process.exitCode=1;
}

// All assertions and cleanup finished; don't wait on idle browser transport sockets.
process.exit(process.exitCode??0);
