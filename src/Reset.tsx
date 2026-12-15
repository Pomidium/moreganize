import { useState } from 'react';
import { delMany, keys } from 'idb-keyval';
import { boardRequest, MissingBoard } from './gate.ts';
import { syncToken, unlock } from './vault.ts';

// Run before the board starts: no open writers, imports, autosave or sync.
async function eraseLocal(blocked:()=>void) {
  const databases=['moreganize-alabaster','moreganize-events','moreganize-blobs','moreganize-minilm-v1','moreganize-accounts-v1'];
  await Promise.all(databases.map(name=>new Promise<void>((resolve,reject)=>{
    const req=indexedDB.deleteDatabase(name);
    req.onblocked=blocked;
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve();
  })));
  // GitHub Pages shares an origin with other projects. Never clear the origin.
  await delMany((await keys()).filter(k=>typeof k==='string' && /^mg\.(changes\.v1\.|pdf\.pages\.1:|visual\.1:|ai\.calls:)/.test(k)));
  for(const k of Object.keys(localStorage)) if(/^mg\.(device$|semantic$|wal($|\.)|settings$|google($|\.)|guide\.v[123]$|setup\.seen$|vault\.|(key|fast)\.check$|indexWriting\.|(text|pdf)\.last:)/.test(k)) localStorage.removeItem(k);
}

async function eraseCloud(name:string,password:string){
  const token=await syncToken(name.toLowerCase(),password);
  const header=await (await boardRequest(token,'/header')).blob();
  await unlock(header,password);
  await boardRequest(token,'/delete-account',header);
  try { await boardRequest(token,'/header'); }
  catch(e){ if(e instanceof MissingBoard)return; throw e; }
  throw Error('Could not verify deletion.');
}

export function Reset(){
  const [cloud,include]=useState(!!localStorage.getItem('mg.vault.sync'));
  const [busy,wait]=useState(false);
  const [message,tell]=useState('');
  const [done,finish]=useState(false);
  return <div className="sheet account"><div className="box" style={{fontSize:17}}>
    <h2>{done?'Reset complete':'Reset Moreganize'}</h2>
    {!done && <form className="account-entry" onSubmit={async e=>{
      e.preventDefault();if(busy)return;
      const form=e.currentTarget, data=new FormData(form);
      if(data.get('confirm')!=='ERASE')return;
      wait(true);let removed=false;
      try{
        if(cloud){
          tell('Checking your account…');
          await eraseCloud(String(data.get('name')).trim(),String(data.get('password')));
          removed=true;form.reset();include(false);
        }
        tell('Clearing this device…');
        await eraseLocal(()=>tell('Close other Moreganize tabs to finish. Keep this page open.'));
        finish(true);tell(removed?'Cloud account deletion verified. This local board has also been erased.':'This local board has been erased. No cloud account was deleted.');
      }catch(err){
        tell((removed?'Cloud account removed. Finish clearing this device. ':cloud?'Cloud deletion not confirmed. Local board unchanged. ':'Local reset incomplete. ')+(err instanceof Error?err.message:'Try again.'));
      }finally{wait(false);}
    }}>
      <p>This permanently erases all Moreganize work, settings and stored account copies in this browser or Home Screen app. Close all other Moreganize tabs first.</p>
      <p>Repeat the local reset on other devices. Downloaded files and Mac launcher backups are separate.</p>
      <label className="row"><input type="checkbox" disabled={busy} checked={cloud} onChange={e=>include(e.target.checked)}/>Also delete my cloud account and synced files</label>
      {cloud && <><label>Account to delete<input className="field" required name="name" autoCapitalize="none" autoComplete="username" defaultValue={localStorage.getItem('mg.vault.name')||''}/></label>
        <label>Password<input className="field" required type="password" name="password" autoComplete="current-password"/></label></>}
      <label>Type ERASE to confirm. This cannot be undone.<input className="field" name="confirm" required pattern="ERASE" autoComplete="off" autoCorrect="off" autoCapitalize="characters"/></label>
      <button className="btn go" style={{background:'#ffb8b1'}} disabled={busy}>{cloud?'Delete account and erase local data':'Erase local data only'}</button>
    </form>}
    <p role="status">{message}</p>
    {!busy && <a className="btn" href="./">{done?'Start fresh':'Cancel'}</a>}
  </div></div>;
}
