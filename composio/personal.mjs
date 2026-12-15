import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import {readFileSync,writeFileSync,renameSync,existsSync,mkdirSync} from 'node:fs';
import {collect,initial} from './collect.ts';
import {gmailMessage} from '../src/sources/parse.ts';
export const home=homedir()+'/Library/Application Support/Moreganize/Personal';
export const cli=homedir()+'/.local/bin/composio';
export const run=async (cmd,args,options={})=>(await promisify(execFile)(cmd,args,{timeout:45000,maxBuffer:16*1024*1024,...options})).stdout;
export const load=name=>existsSync(home+'/'+name)?JSON.parse(readFileSync(home+'/'+name,'utf8')):null;
export function save(name,value){
  mkdirSync(home,{recursive:true,mode:0o700});const path=home+'/'+name;
  writeFileSync(path+'.tmp',JSON.stringify(value),{mode:0o600});renameSync(path+'.tmp',path);
}
const toolkit={gmail:'gmail',classroom:'google_classroom'};
export async function accounts(service){
  const slug=toolkit[service];
  const list=JSON.parse(await run(cli,['connections','list','--toolkit',slug]));
  return (list[slug]??[]).filter(a=>a.status==='ACTIVE');
}
export function reader(ids){
  return async (service,path,params)=>{
    const base=service==='gmail'?'https://gmail.googleapis.com/gmail/v1/users/me':'https://classroom.googleapis.com/v1';
    if(!ids[service]||!/^\/[\w/-]+$/.test(path))throw Error('Missing account or invalid path');
    const reply=JSON.parse(await run(cli,['proxy',base+path+'?'+new URLSearchParams(params),'--toolkit',toolkit[service],'--account',ids[service],'-X','GET']));
    if(!reply||typeof reply!=='object'||reply.error||reply.successful===false)throw Error('Google read failed');
    return reply;
  };
}
export async function check(service,id){
  const get=(path,q)=>reader({[service]:id})(service,path,q);
  if(service==='gmail'){
    const {emailAddress}=await get('/profile',{fields:'emailAddress'});
    if(!emailAddress?.includes('@'))throw Error('No Gmail address');
    const m=(await get('/messages',{q:'in:inbox',maxResults:'1',fields:'messages(id)'})).messages?.[0];
    if(!m)return emailAddress+' · Inbox empty. No message to test.';
    const msg=await get('/messages/'+m.id,{format:'full',fields:'id,payload(mimeType,body,parts)'});
    if(msg.id!==m.id||!msg.payload)throw Error('No message access');
    return emailAddress+(gmailMessage(msg).text?' · Message text verified.':' · Message opened, no text found.');
  }
  const c=(await get('/courses',{studentId:'me',courseStates:'ACTIVE',pageSize:'1',fields:'courses(id,name)'})).courses?.[0];
  if(!c)return 'No active classes. Only the class list could be checked.';
  await Promise.all(['courseWork','announcements','courseWork/-/studentSubmissions'].map(path=>get('/courses/'+c.id+'/'+path,{pageSize:'1',fields:'nextPageToken',...(path.includes('Submissions')?{userId:'me'}:{})})));
  return 'Sample class: '+c.name+' · Assignments, posts and submissions verified.';
}
export async function relay(c,body){
  if(!/^moreganize-[a-f0-9]{12}\.[a-z0-9-]+\.workers\.dev$/.test(c.host))throw Error('Missing private address');
  const r=await fetch('https://'+c.host+(body?'/deliver':'/sync?after=0'),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+(body?c.UPLOAD_KEY:c.DEVICE_KEY),'content-type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(30000)});
  if(body&&r.status===204)return;
  if(!body&&r.ok){const d=await r.json();if(d.source===c.OWNER&&d.version===1&&d.collector==='mac')return d;}
  throw Error('Private store did not answer');
}
const summary=({checked,minutes,pending,error})=>({checked,minutes,pending,error:error?'Open Moreganize school setup on your Mac to check your school sign-in.':undefined});
export async function cycle(c,old,get,send,now){
  const p=old?.progress??initial(c,now),seen=new Set(old?.seen??[]),items=[],done=[];
  const before=[p.gmail.checked,p.classroom.checked];
  await collect(get,p,{has:id=>seen.has(id),put:item=>{items.push(item);if(item.node.kind==='email')seen.add(item.node.id)},done:id=>done.push(id)},now);
  if(before[0]===p.gmail.checked&&before[1]===p.classroom.checked)return old;
  const status={gmail:summary(p.gmail),classroom:summary(p.classroom)};
  // Publish the checkpoint only after every page has landed. Retries replace identical cards.
  do{
    const page={items:items.splice(0,40),done:done.splice(0,40)};
    if(!items.length&&!done.length)page.status=status;
    await send(page);
  }while(items.length||done.length);
  return {progress:p,seen:[...seen].slice(-5000)};
}
export async function tick(){
  const c=load('connection.json');if(!c?.host||!c.enabled)return;
  const file=c.OWNER+'.json';
  const p=await cycle(c,load(file),reader(c.ids),page=>relay(c,page),Date.now());save(file,p);
}
if(process.argv[2]==='--scheduled')tick().catch(()=>{process.exitCode=1});
