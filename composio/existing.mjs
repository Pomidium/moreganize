import {execFileSync} from 'node:child_process';
import {proxy} from './collect.ts';
export async function existing(){
  const key=execFileSync('/usr/bin/security',['find-generic-password','-s','Moreganize Composio','-a','project','-w'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  const url=new URL('https://backend.composio.dev/api/v3.1/connected_accounts');
  url.searchParams.set('limit','100');
  const r=await fetch(url,{headers:{'x-api-key':key},redirect:'error',signal:AbortSignal.timeout(18000)});
  if(!r.ok)throw Error('Composio account check returned '+r.status);
  const {items,next_cursor}=await r.json();
  if(next_cursor)throw Error('Multiple account pages: select a dedicated project.');
  function one(slug){
    const matches=items.filter(i=>i.toolkit?.slug?.toLowerCase()===slug);
    const active=matches.filter(i=>i.status==='ACTIVE'&&!i.auth_config?.is_disabled);
    console.log(slug,'active:',active.length,'of',matches.length);
    return active.length===1?active[0]:null;
  }
  const mail=one('gmail'),room=one('google_classroom');
  if(!mail||!room)throw Error('Expected one active account for each service.');
  if(mail.user_id!==room.user_id)throw Error('Different Composio owners.');
  const env={COMPOSIO_API_KEY:key,GMAIL:mail.id,CLASSROOM:room.id,OWNER:mail.user_id||''};
  const get=proxy(env);
  await Promise.all([get('gmail','/messages',{maxResults:'1',fields:'resultSizeEstimate'}).then(()=>console.log('Gmail read verified')),get('classroom','/courses',{studentId:'me',courseStates:'ACTIVE',pageSize:'1',fields:'courses(id)'}).then(async result=>{
    console.log('Classroom read verified');const id=result.courses?.[0]?.id;
    if(id && /^\d+$/.test(id)) await Promise.all(['courseWork','announcements','courseWork/-/studentSubmissions'].map(async path=>{
      await get('classroom',`/courses/${id}/${path}`,{pageSize:'1',fields:'nextPageToken',...(path.includes('Submissions')?{userId:'me'}:{})});console.log(path,'read verified');
    }));
  })]);
  console.log('Owner ID available:',!!env.OWNER);return env;
}
