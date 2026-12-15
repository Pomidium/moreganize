import { useLayoutEffect, useRef, useState } from 'react';
import { checkTier, ModelStep, ProviderStep, WorkspaceStep } from "./SetupChoices.tsx";
import { ConnectGoogle } from './Google.tsx';
import { useConnections } from './Panels.tsx';
import type { useAccount } from './Account.tsx';
import type { Mark } from './setup.ts';
import './onboarding.css';

type Step = 'home' | 'account' | 'key' | 'models' | 'google' | 'first';
type Progress = { at: Step | 'review'; skipped: Step[] };
const storage = 'mg.guide.v3';
const names = {home:'Welcome', account:'Sync your work', key:'AI key', models:'AI models', google:'School', first:'Workspace'};
const headings = {home:'Welcome to Moreganize', account:'One board on all your devices', key:'Connect your AI service', models:'Choose your models', google:'Gmail and Google Classroom', first:'Make your first workspace'};
const labels = {done:'Ready', skipped:'Skipped', todo:'Not set up', trouble:'Needs attention'};
function readProgress(start:Step):Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? 'null');
    if (saved && Array.isArray(saved.skipped) && (saved.at==='review'||Object.hasOwn(names,saved.at))) return saved;
  } catch { /* Ignore unreadable navigation history. */ }
  return {at:start, skipped:[]};
}

type Props = {
  account: ReturnType<typeof useAccount>; start:string|null; consumed():void; opened(id:string):void;
  add():void; close():void; busy:boolean; message?:string;
};
export function Onboarding({account, start, consumed, opened, add, close, busy, message}:Props) {
  const connections=useConnections();
  const {s,lines,notes,catalogNote}=connections;
  const ios=lines.find(l=>l.id==='home');
  const steps:Step[]=['home','account','key','models','google','first'];
  const [progress,setProgress] = useState<Progress>(()=>{
    const saved=readProgress('home');
    if(start==='all')return {at:'home',skipped:[]};
    if(start==='sync'||start==='ai')return {...saved,at:start==='sync'?'account':'key'};
    return saved;
  });
  const [forgetful,warn] = useState(false);
  const index = progress.at==='review' ? steps.length : Math.max(0,steps.indexOf(progress.at));
  const current:Step|undefined = steps[index];
  const working = (current==='account' && account.busy) || catalogNote==='Loading…' || Object.values(notes).includes('Asking…');
  // A saved key, an available list and a working model are different things.
  const result=(tier:'strong'|'fast')=>notes[tier] && notes[tier]!=='Asking…' && !notes[tier]?.startsWith('Reply:') ? 'trouble' : checkTier(s,tier);
  const main=result('strong'), fast=result('fast');
  function mark(id:Step):Mark {
    let live:Mark;
    if(id==='home')live=progress.at!=='home'?'done':'todo';
    else if(id==='account')live=account.syncProblem?'trouble':account.status==='Synced'?'done':'todo';
    else if(id==='key')live=main==='done'?'done':catalogNote.startsWith('Key not accepted')?'trouble':main;
    else if(id==='models')live=main==='done' && s.fastModel ? fast : main;
    else live=lines.find(l=>l.id===id)!.mark;
    return live==='todo' && progress.skipped.includes(id) ? 'skipped' : live;
  }
  const left=steps.filter(id=>mark(id)!=='done');
  function move(at:Progress['at'],skip=false) {
    const skipped=progress.skipped.filter(id=>steps.includes(id)&&mark(id)!=='done'&&(!skip||id!==current));
    if(skip && current)skipped.push(current);
    if(skip && current==='key' && !s.key && !skipped.includes('models'))skipped.push('models');
    const next={at,skipped};
    setProgress(next);consumed();
    try {localStorage.setItem(storage,JSON.stringify(next));}catch{warn(true);}
  }
  function leave() {
    if (working) return;
    try { localStorage.setItem(storage,JSON.stringify(progress)); localStorage.setItem('mg.setup.seen','2'); } catch { /* Board still opens. */ }
    close();
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useLayoutEffect(()=>{
    const previousTitle=document.title;
    document.title=current==='account'?'Sync your work · Moreganize':current==='key'?'AI setup · Moreganize':'Setup · Moreganize';
    body.current!.scrollTop=0;
    body.current!.focus({preventScroll:true});
    return ()=>{document.title=previousTitle;};
  },[current]);
  const next = current==='key'&&!s.key?'google':steps[index+1];
  const ready = current && mark(current)==='done';
  const previous = current==='google' && !s.key && progress.skipped.includes('models') ? 'key' : steps[index-1];
  const advance = !current?'Open board':working?'Please wait…':current==='home'?'Get started':ready?'Continue':
    current==='key'?(s.key?'Choose models':'Skip AI'):current==='account'&&!account.connected?'Use this device only':'Skip this step';
  const skip=!!current && current!=='home' && !ready && !(current==='key' && s.key);
  return <dialog className="sheet guide" ref={dialog} aria-labelledby="guide-title" onCancel={e=>{e.preventDefault();leave();}}>
    <div className="box guide-frame">
      <header><strong>Moreganize <span>/ Setup</span></strong><button className="btn plain" disabled={working} onClick={leave}>Finish later</button></header>
      <div className="guide-layout">
        <nav aria-label="Setup progress">
          <p>{left.length ? `${left.length} ${left.length===1?'step':'steps'} left` : 'All set'}</p>
          {steps.map((id,i)=><button key={id} disabled={working} data-step={id} data-mark={mark(id)} aria-current={current===id?'step':undefined} aria-label={`${i+1}. ${names[id]}: ${labels[mark(id)]}`} onClick={()=>move(id)}>
            <b>{mark(id)==='done'?'✓':i+1}</b><span>{names[id]}<small>{current===id&&mark(id)==='todo'?'Here now':id==='key' && s.key && mark(id)==='todo'?'Saved · test next':labels[mark(id)]}</small></span>
          </button>)}
          <button className="review-tab" disabled={working} aria-current={!current?'step':undefined} onClick={()=>move('review')}><b>7</b><span>Review</span></button>
        </nav>
        <section ref={body} tabIndex={-1} className="guide-body" key={current??'review'} data-line={current} data-mark={current?mark(current):undefined}>
          <div className="guide-kicker">{current?`Step ${index+1} of 7${index?' · Optional':''}`:'Step 7 of 7 · Review'}</div>
          <h2 id="guide-title">{current?headings[current]:'Your board is ready to use'}</h2>
          {current==='home' && <>
            <p>Keep notes, files and deadlines together. Write in notebooks, arrange things on a board and find them later.</p>
            <p>First, choose whether to sync your work. Then set up AI, school imports and your first workspace. Skip anything you don’t need.</p>
            {ios && ios.mark!=='done' && <aside className="guide-tip"><b>Want an icon on your Home Screen?</b><p>In Safari, tap Share → Add to Home Screen → Add. Open the new icon before you start adding work.</p></aside>}
            <p className="hint">Finish later opens the board. Tap Setup to pick up where you left off.</p>
          </>}
          {current==='account' && (account.guideForm ?? <>
            {ready ? <><p className="guide-success" role="status">✓ Synced as <b>{account.username}</b></p>
              <p>On another device, choose <b>Sign in</b> and use the same username and password. You don’t need a second account.</p>
              <p className="hint">If you see Sign in after reopening the app, sign in again to keep syncing.</p></> :
              <><p role="status">{working?'Saving your board…':account.connected?'Waiting for your work to sync.':'Open Account to finish connecting this board.'}</p>
                {!working && <button className="btn primary" onClick={account.open}>View account</button>}</>}
          </>)}
          {current==='key' && <ProviderStep c={connections} choose={()=>move('models')}/>}
          {current==='models' && <ModelStep c={connections} back={()=>move('key')}/>}
          {current==='google' && <>
            <p>Bring in messages and assignments automatically. Skip this to add schoolwork yourself. Your board will still sync if you signed in.</p>
            <p className="hint">The recommended option needs a Mac. Its pairing code is only for school imports, not for signing in. Check your school’s rules before connecting.</p>
            <details><summary>Connect school account</summary><ConnectGoogle guided s={s} up={connections.up}/></details>
            <p role="status">{lines.find(l=>l.id==='google')?.say}</p>
          </>}
          {current==='first' && <>
            <WorkspaceStep opened={opened} add={add} busy={busy}/>
            <p role="status">{busy || message?.includes('Could not add') ? message : ready ? 'Workspace ready. Tap Continue.' : null}</p>
          </>}
          {!current && <>
            <p>{left.length?`${left.length} optional ${left.length===1?'step remains':'steps remain'}. Tap one to return to it, or start using your board.`:'All steps are complete.'}</p>
            {steps.some(id=>id!=='home' && mark(id)==='done') && <p className="guide-success">Ready: {steps.filter(id=>id!=='home'&&mark(id)==='done').map(id=>names[id]).join(', ')}</p>}
            {left.map(id=><button key={id} className="guide-review" onClick={()=>move(id)}>{names[id]} <span>{labels[mark(id)]} ›</span></button>)}
            <p>Tap <b>Setup</b> anytime to finish these steps. Use <b>Settings</b> to change your choices.</p>
          </>}
          {forgetful && <p role="alert">This device couldn’t save your place. Free up storage before closing.</p>}
        </section>
      </div>
      <footer><button className="btn plain" disabled={!index || working} onClick={()=>move(previous)}>Back</button>
        <div>{current && <small>Next: {next?names[next]:'Review'}</small>}
          <button disabled={working || (current==='first' && busy)} className={'btn advance '+(skip?'plain':'primary')} onClick={()=>current?move(next??'review',skip):leave()}>{advance}</button></div>
      </footer>
    </div>
  </dialog>;
}
