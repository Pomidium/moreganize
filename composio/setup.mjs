// Local Mac wizard. The browser sees account labels and progress, never deployment keys.
import {randomBytes,randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync,rmSync,mkdtempSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {execFileSync,spawn} from 'node:child_process';
import {home,cli,run,load,save,accounts,check,relay} from './personal.mjs';

const secret=()=>randomBytes(32).toString('base64url');
const label='org.moreganize.personal',domain='gui/'+process.getuid?.(),plist=homedir()+'/Library/LaunchAgents/'+label+'.plist';
const wrangler=(...args)=>run('npx',['--yes','wrangler@4.173.1',...args],{timeout:240000,env:{...process.env,NO_COLOR:'1',WRANGLER_SEND_METRICS:'false'}});
// Mounted only by the local Mac preview. Nothing runs on a visit to this page.
export function schoolSetup(){
const state={steps:[],ids:{},choices:{}};
let config=load('connection.json');
function fail(message){throw Object.assign(Error(message),{friendly:true})}
async function stop(){
  if(await running())await run('launchctl',['bootout',domain+'/'+label]);
  rmSync(plist,{force:true});
  if(config){config.enabled=false;save('connection.json',config)}
}
const running=()=>run('launchctl',['print',domain+'/'+label]).then(()=>true,()=>false);
async function schedule(){
  await stop();
  for(const f of ['composio/personal.mjs','composio/collect.ts','src/sources/parse.ts']){
    mkdirSync(home+'/'+f.slice(0,f.lastIndexOf('/')),{recursive:true,mode:0o700});copyFileSync(f,home+'/'+f);
  }
  const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
  const args=[process.execPath,home+'/composio/personal.mjs','--scheduled'].map(x=>`<string>${xml(x)}</string>`).join('');
  mkdirSync(homedir()+'/Library/LaunchAgents',{recursive:true});
  writeFileSync(plist,`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Label</key><string>${label}</string><key>ProgramArguments</key><array>${args}</array><key>WorkingDirectory</key><string>${xml(home)}</string><key>StartInterval</key><integer>900</integer><key>RunAtLoad</key><true/></dict></plist>`,{mode:0o600});
  config.enabled=true;save('connection.json',config);
  await run('launchctl',['bootstrap',domain,plist]);
}
async function deploy(){
  const dir=mkdtempSync(tmpdir()+'/mg-personal-');
  try{
    const {OWNER,DEVICE_KEY,UPLOAD_KEY}=config;
    const name='moreganize-'+OWNER.slice(0,12),file=dir+'/keys.json';
    writeFileSync(file,JSON.stringify({OWNER,DEVICE_KEY,UPLOAD_KEY}),{mode:0o600});
    const out=await wrangler('deploy','--name',name,'--config','composio/relay.jsonc','--secrets-file',file);
    const host=out.match(new RegExp(`https://(${name}\\.[a-z0-9-]+\\.workers\\.dev)`))?.[1];
    if(!host)fail('Check Workers & Pages in Cloudflare. Finish creating your workers.dev address, then resume here.');
    config.host=host;save('connection.json',config);
  }finally{rmSync(dir,{recursive:true,force:true})}
}
const step=(title,detail,action,button,extra={})=>({title,detail,action,button,...extra});
async function inspect(){
  const steps=state.steps=[];state.ids={};state.ready=false;state.verified=false;
  if(!existsSync(cli))return steps.push(step('Install Composio','Follow the official Mac installation instructions, then return here and click Check again.','install','Open Composio instructions'));
  if(!await run(cli,['whoami']).then(()=>true,()=>false))return steps.push(step('Sign in to Composio','Use Composio For You, not an API key. Compare the browser code with the Mac app window before approving.','login','Sign in'));
  steps.push(step('Composio For You','Signed in on this Mac.'));
  await Promise.all(['gmail','classroom'].map(async(service,i)=>{
    const title=i?'Google Classroom':'Gmail';
    try{
      const list=await accounts(service);
      const pinned=config?.ids[service];
      const account=list.find(a=>a.id===(pinned||state.choices[service]))??(!pinned&&list.length===1?list[0]:null);
      if(pinned&&!account)steps[i+1]=step(title,'Saved account missing. Restore it in For You, or start a separate setup below. Never mix two people’s records.','manage','Open For You');
      else if(!list.length)steps[i+1]=step(title,'Choose your school account. Review Google’s permissions; For You may request more than this reader uses. If blocked, stop and check school policy.','link-'+service,'Connect '+title);
      else if(!account)steps[i+1]=step(title,'Choose the school connection. Check the result before continuing.','choose-'+service,'Use this account',{options:list.map(a=>a.display_name||a.word_id||a.id)});
      else{const result=await check(service,account.id);state.ids[service]=account.id;steps[i+1]=step(title,result);}
    }catch{steps[i+1]=step(title,'Could not verify access. Check your internet and this connection in For You. A blocked school account needs approval.','manage','Open For You')}
  }));
  if(!state.ids.gmail||!state.ids.classroom)return;
  if(!config?.host){
    let info;try{info=JSON.parse(await wrangler('whoami','--json'))}catch{}
    if(!info?.loggedIn)return steps.push(step('Cloudflare','Sign in or create a free account. Approve access to Workers, then come back. You won’t need to paste a key.','cloud','Sign in to Cloudflare'));
    if(info.accounts?.length!==1)return steps.push(step('Choose one Cloudflare account','Use a login with one Cloudflare account so we don’t put school data in the wrong place.','dashboard','Open Cloudflare'));
    state.cloud=info.accounts[0].id;
    steps.push(step('Cloudflare',info.accounts[0].name||info.email||'Account available.'));
    state.ready=true;return steps.push(step('Start personal sync','Confirm the Gmail address and class above belong to the same person.','start','Create private sync & start'));
  }
  steps.push(step('Cloudflare',config.host));
  return delivery();
}
async function delivery(){
  const steps=state.steps;steps.length=4;state.verified=false;
  if(!config.enabled||!await running())return steps.push(step('Sync is paused','Resume the saved school accounts and schedule. Your pairing code stays the same.','resume','Resume on this Mac'));
  let d;try{d=await relay(config)}catch{return steps.push(step('Waiting for Cloudflare','A new address can take a few minutes. Check again before changing anything. If it was deleted, start a separate setup.','dashboard','Open Cloudflare'))}
  if(!d.gmail.checked||!d.classroom.checked)return steps.push(step('First delivery','Leave your Mac awake for a few minutes. If nothing arrives after 15 minutes, check Background Items in Mac System Settings.','delivery','Check delivery'));
  if([d.gmail,d.classroom].some(p=>p.error||Date.now()-p.checked>(2*p.minutes+15)*60000))return steps.push(step('Delivery needs attention','Wake this Mac and check internet access. Restart checks to retry on the next scheduled interval.','resume','Restart checks'));
  state.verified=true;steps.push(step('Pair your device','Gmail and Classroom checks reached Cloudflare. '+(d.items.length?'Your first cards are available.':'No cards in this batch.')+' Return to the Moreganize tab on the device you want to pair. If needed, choose I have my code. Paste it and tap Check and sync.','copy','Copy private pairing code'));
}
const open=url=>run('/usr/bin/open',[url]);
async function action(name,index){
  if(name==='inspect'){config=load('connection.json');return inspect()}
  if(JSON.stringify(config)!==JSON.stringify(load('connection.json')))fail('Setup changed in another window. Click Check again.');
  if(name==='pause'&&config){await stop();return inspect()}
  if(name==='new'&&config){await stop();save('previous-'+config.OWNER+'.json',config);rmSync(home+'/connection.json');config=null;state.choices={};return inspect()}
  if(name==='pair' && state.verified && config?.enabled && state.steps.at(-1)?.action==='copy'){
    return {pairing:`cp1.${config.host}.${config.DEVICE_KEY}`};
  }
  const current=state.steps.find(s=>s.action===name);
  if(!current)fail('Check again to refresh this step.');
  if(name==='delivery')return delivery();
  if(name==='install'){
    await open('https://docs.composio.dev/');return 'Install the Composio CLI, then choose Check again.';
  }else if(name==='login'){try{await new Promise((resolve,reject)=>{
    const login=spawn(cli,['login','--no-skill-install'],{timeout:300000,stdio:'inherit'});
    login.once('error',reject);login.once('exit',code=>code===0?resolve():reject(Error()));
  })}catch{fail('Sign-in did not finish. Check the Composio window, then try again.')}}
  else if(name==='manage'||name==='dashboard'){await open(name==='manage'?'https://composio.dev/for-you':'https://dash.cloudflare.com/');return 'Return here and click Check again.'}
  else if(name.startsWith('link-')){
    const slug=name==='link-gmail'?'gmail':'google_classroom';
    try{await run(cli,['link',slug],{timeout:300000})}catch{fail('Connection did not finish. If Google blocked this app, stop and check your school policy. If you just approved it, click Check again.')}
  }else if(name.startsWith('choose-')){
    const service=name.slice(7),a=(await accounts(service))[index];if(!a||current.options[index]!== (a.display_name||a.word_id||a.id))fail('The list changed. Check again.');state.choices[service]=a.id;
  }else if(name==='cloud'){await wrangler('login')}
  else if(name==='start'&&state.ready){
    const info=JSON.parse(await wrangler('whoami','--json'));
    if(!state.cloud||info.accounts?.length!==1||info.accounts[0].id!==state.cloud)fail('Cloudflare account changed. Check again.');
    config??={OWNER:randomUUID().replaceAll('-',''),DEVICE_KEY:secret(),UPLOAD_KEY:secret(),ids:state.ids,MAIL_MINUTES:'60',CLASS_MINUTES:'30',DAYS:'30'};
    save('connection.json',config);await deploy();await schedule();
  }else if(name==='resume')await schedule();
  else if(name==='copy'&&state.verified){execFileSync('/usr/bin/pbcopy',[],{input:`cp1.${config.host}.${config.DEVICE_KEY}`});return 'Copied. Return to the Moreganize tab and paste in the pairing field. Choose I have my code if the field is hidden. Anyone with this code can read your imported school data.'}
  return inspect();
}
const nonce=secret(),html=readFileSync('composio/setup.html','utf8').replaceAll('__NONCE__',nonce);
let busy=false;
return async (req,res)=>{
  const origin='http://localhost:4173';
  if(req.headers.host!=='localhost:4173'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||req.url!=='/'){
    res.writeHead(404);return res.end();
  }
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'`);
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('X-Moreganize-School','1');
  if(req.method==='HEAD'){res.writeHead(204);return res.end()}
  if(req.method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html)}
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-setup']!==nonce||busy){res.writeHead(403);return res.end()}
  busy=true;let message,error;
  try{message=await action(req.headers['x-action'],Number(req.headers['x-index']))}
  catch(e){error=e.friendly?e.message:'Could not finish this step. Check your connection and browser approval. If setting up Cloudflare, open Workers & Pages and choose a workers.dev address. Your progress is saved.'}
  finally{busy=false}
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({pairing:message?.pairing,steps:state.steps,ready:state.ready,saved:!!config,enabled:config?.enabled,message:typeof message==='string'?message:'',error}));
};
}
