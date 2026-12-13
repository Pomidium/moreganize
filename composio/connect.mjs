// Interactive Mac setup. Nothing in this file is bundled with the web app.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { proxy } from './collect.ts';
const ask = (label, value='', hidden=false) => {
  try { return execFileSync('osascript',['-e',`text returned of (display dialog "${label}" default answer "${value}" ${hidden?'with hidden answer':''} with title "Moreganize · Composio")`],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); }
  catch {throw Error('Setup cancelled.');}
};
function choose(label, fallback, options) {
  const n=ask(`${label} (${options.join(', ')})`,String(fallback));
  if(!options.includes(Number(n))) throw Error('Use one of the listed choices.');
  return String(Number(n));
}
const wrangler = (...args) => execFileSync('npx',['--yes','wrangler@4.173.1',...args],{encoding:'utf8',stdio:['inherit','pipe','inherit'],env:{...process.env,NO_COLOR:'1'}});
async function main(){
  console.log(`Moreganize · Personal school sync\nUse your own Cloudflare account and a dedicated Composio project. Both services may charge for usage.\nChoose read-only Google permissions only. If your school blocks an app, ask the administrator.\nRead composio/README.md before continuing. Cancel at any prompt to stop.`);
  const env={OWNER:randomUUID(),DEVICE_KEY:randomBytes(32).toString('base64url')};
  env.CLASS_MINUTES=choose('Check Classroom every how many minutes?',30,[15,30,60,120,360]);
  env.MAIL_MINUTES=choose('Check Gmail every how many minutes?',60,[15,30,60,120,360]);
  env.DAYS=choose('Initial inbox history in days',30,[7,14,30,90,180,365]);
  const configs = {GMAIL:ask('Gmail read-only Composio auth config ID (ac_…)'),CLASSROOM:ask('Google Classroom read-only Composio auth config ID (ac_…)')};
  if(!Object.values(configs).every(id=>/^ac_[\w-]+$/.test(id))) throw Error('Expected an ac_ config ID from Composio for each service.');
  env.COMPOSIO_API_KEY=ask('Composio project API key. Kept in your Cloudflare Worker secrets, not in the app.','',true);
  if(!env.COMPOSIO_API_KEY) throw Error('No project key entered.');
  async function api(path,body) {
    const res=await fetch('https://backend.composio.dev/api/v3.1/'+path,{method:body?'POST':'GET',headers:{'x-api-key':env.COMPOSIO_API_KEY,'content-type':'application/json'},redirect:'error',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});
    if(!res.ok) throw Error(`Composio returned ${res.status}. Check your project permissions and config IDs.`);
    return res.json();
  }
  for (const [name,auth_config_id] of Object.entries(configs)) {
    console.log(`Connecting ${name}. Approve read access in the browser, then return here.`);
    const {connected_account_id:id,redirect_url}=await api('connected_accounts/link',{user_id:env.OWNER,auth_config_id});
    const url=new URL(redirect_url);
    if(url.protocol!=='https:' || !url.hostname.endsWith('.composio.dev') || !/^ca_[\w-]+$/.test(id)) throw Error('Unexpected Composio sign-in response.');
    execFileSync('open',[url.href]);
    for(let i=0;i<100;i++) {
      await wait(3000);
      const account=await api('connected_accounts/'+id);
      if(account.status==='ACTIVE') {env[name]=id; break;}
      if(['FAILED','EXPIRED','REVOKED'].includes(account.status)) break;
    }
    if(!env[name]) throw Error(`${name} was not approved. Check school permissions.`);
  }
  const get=proxy(env);
  await get('gmail','/messages',{maxResults:'1',fields:'resultSizeEstimate'});
  await get('classroom','/courses',{studentId:'me',courseStates:'ACTIVE',pageSize:'1',fields:'courses(id)'});
  if(ask('Deploy or replace your moreganize-school Worker on Cloudflare? This enables automatic collection. Type YES to confirm.')!=='YES') throw Error('Deployment cancelled.');
  console.log('Sign in to Cloudflare in the browser if asked.');
  execFileSync('npx',['--yes','wrangler@4.173.1','login'],{stdio:'inherit'});
  const dir=mkdtempSync(join(tmpdir(),'mg-worker-'));
  try {
    const path=join(dir,'secrets.json');
    writeFileSync(path,JSON.stringify(env),{mode:0o600});
    const output=wrangler('deploy','--config','composio/wrangler.jsonc','--secrets-file',path);
    const host=output.match(/https:\/\/(moreganize-school\.[a-z0-9-]+\.workers\.dev)/)?.[1];
    if(!host) throw Error('Cannot identify the deployment URL. Check your Workers dashboard and workers.dev subdomain.');
    const code=`cp1.${host}.${env.DEVICE_KEY}`;
    console.log('Worker deployed. The first scheduled check can take 15 minutes.');
    execFileSync('pbcopy',[],{input:code});
    console.log('Private pairing code copied. Paste in Settings → Google → Composio on each device. Save it privately.');
  } finally {rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
