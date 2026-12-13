import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
const file=homedir()+'/Library/Application Support/Moreganize/platform-connections.json';
const state=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{owner:randomUUID()};
const save=()=>writeFileSync(file,JSON.stringify(state),{mode:0o600});
const key=execFileSync('/usr/bin/security',['find-generic-password','-s','Moreganize Composio','-a','project','-w'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function api(path,body){
 const r=await fetch('https://backend.composio.dev/api/v3.1/'+path,{method:body?'POST':'GET',headers:{'x-api-key':key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(18000)});
 const data=await r.json();if(!r.ok)throw Error(`${path.split('/')[0]}: ${r.status} ${String(data.error?.slug||'').replace(/[^a-zA-Z_ -]/g,'').slice(0,75)}`);return data;
}
const scopes={gmail:['gmail.readonly'],google_classroom:['classroom.courses.readonly','classroom.coursework.me.readonly','classroom.announcements.readonly']};
for(const [slug,parts] of Object.entries(scopes))try{
 const replacement=process.argv.includes('--replace-gmail');
 if(replacement && slug!=='gmail')continue;
 let config=state[slug]??={};
 if(config.account){const a=await api('connected_accounts/'+config.account);console.log(slug,a.status);if(a.status==='ACTIVE')continue;}
 if(process.argv.includes('--status'))continue;
 if(replacement){
  const id=process.argv[process.argv.indexOf('--replace-gmail')+1];
  if(!/^ac_[\w-]+$/.test(id)||id===config.id)throw Error('Provide a different Gmail auth config ID. No sign-in opened.');
  const a=await api('auth_configs/'+id);
  const s=a.credentials?.scopes;
  if(a.toolkit?.slug!=='gmail'||a.status!=='ENABLED'||a.is_composio_managed!==false||!Array.isArray(s)||s.length!==1||s[0]!=='https://www.googleapis.com/auth/gmail.readonly'||a.credentials.user_scopes?.length)throw Error('Expected an enabled custom Gmail config with only gmail.readonly.');
  config={id};
 }else if(slug==='gmail'&&config.account){
  console.log('Gmail already attempted. Not reopening the same sign-in. See composio/README.md.');continue;
 }
 if(!config.id){
  const r=await api('auth_configs',{toolkit:{slug},auth_config:{name:'Moreganize read only '+slug,type:'use_composio_managed_auth',credentials:{scopes:parts.map(x=>'https://www.googleapis.com/auth/'+x).join(',')}}});
  if(r.toolkit?.slug!==slug||!/^ac_[\w-]+$/.test(r.auth_config?.id))throw Error('Unexpected config reply');
  config.id=r.auth_config.id;save();console.log(slug,'read-only config created');
 }
 const link=await api('connected_accounts/link',{auth_config_id:config.id,user_id:state.owner});
 const url=new URL(link.redirect_url);
 if(url.protocol!=='https:'||!url.hostname.endsWith('.composio.dev')||!/^ca_[\w-]+$/.test(link.connected_account_id))throw Error('Unexpected sign-in response');
 config.account=link.connected_account_id;state[slug]=config;save();
 execFileSync('/usr/bin/open',[url.href],{stdio:'ignore'}); console.log(slug,'opened sign-in');
}catch(e){console.log(slug,e.message.startsWith('Command failed')?'Could not open browser':e.message);process.exitCode=1;}
