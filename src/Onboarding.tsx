import { useLayoutEffect, useRef, useState } from 'react';
import {notebookId,workspaceOps} from './agent.ts';
import {commit,now} from './store.ts';
import { ModelStep, ProviderStep, WorkspaceStep } from "./SetupChoices.tsx";
import { ConnectGoogle } from './Google.tsx';
import { markSetupSeen } from './useSetupGuide.ts';
import { useConnections } from './useConnections.ts';
import type { useAccount } from './Account.tsx';
import type { Mark } from './setup.ts';
import './onboarding.css';

type Step = 'home' | 'account' | 'key' | 'models' | 'google' | 'first';
type Progress = { at: Step | 'review'; skipped: Step[]; school?: boolean; pair?: boolean };
const storage = 'mg.guide.v3';
const names = {home:'Welcome', account:'Your devices', key:'Ask AI', models:'Test AI', google:'School', first:'Notes & files'};
const headings = {home:'Welcome to Moreganize', account:'Want your notes on another device?', key:'Want help with your notes?', models:'Check that AI works', google:'Connect Gmail and Classroom', first:'What would you like to add?'};
const labels = {done:'Ready', skipped:'Skipped', todo:'Optional', trouble:'Needs attention'};
function readProgress(start:Step):Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? 'null');
    if (saved && Array.isArray(saved.skipped) && (saved.at==='review'||Object.hasOwn(names,saved.at))) return saved;
  } catch { /* Ignore unreadable navigation history. */ }
  return {at:start, skipped:[]};
}

type Props = {
  updates:ReturnType<typeof import('./updates.ts').useUpdates>;
  account: ReturnType<typeof useAccount>; start:string|null; consumed():void; opened(id:string):void;
  scan():void; organize(school:boolean):void; add():void; close():void; busy:boolean; message?:string;
};
export function Onboarding({updates,account, start, consumed, opened, add, close, busy, message, organize, scan}:Props) {
  const connections=useConnections();
  const {s,lines,catalog,tierStatus}=connections;
  const ios=lines.find(l=>l.id==='home');
  const steps:Step[]=['home','account','key','models','google','first'];
  const [progress,setProgress] = useState<Progress>(()=>{
    const saved=readProgress('home');
    if(start==='all')return {at:'home',skipped:[]};
    if(start==='models')return {at:s.key?'models':'key',skipped:saved.skipped};
    if(start==='school')return {at:'google',skipped:saved.skipped,school:true};
    if(start==='sync'||start==='ai')return {skipped:saved.skipped,at:start==='sync'?'account':'key'};
    return saved;
  });
  const [showAI,explainAI]=useState(start==='ai' || start==='models' || !!s.key);
  const [forgetful,warn] = useState(false);
  const index = progress.at==='review' ? steps.length : Math.max(0,steps.indexOf(progress.at));
  const current:Step|undefined = steps[index];
  const working = (current==='account' && account.busy) || connections.busy;
  // A saved key, an available list and a working model are different things.
  const main=tierStatus('strong'), fast=tierStatus('fast');
  function mark(id:Step):Mark {
    let live:Mark;
    if(id==='home')live=progress.at!=='home'?'done':'todo';
    else if(id==='account')live=account.syncProblem?'trouble':account.isSynced?'done':'todo';
    else if(id==='key')live=main==='done'?'done':catalog.status==='refused'?'trouble':main;
    else if(id==='models')live=main==='done' && s.fastModel ? fast : main;
    else live=lines.find(l=>l.id===id)!.mark;
    return live==='todo' && progress.skipped.includes(id) ? 'skipped' : live;
  }
  const welcome=current==='home';
  const hasWork=mark('first')==='done';
  const localOnly=!account.connected && !account.signedOut && !account.username;
  const options=steps.filter(id=>id!=='home' && (id!=='models'||s.key));
  const left=options.filter(id=>mark(id)!=='done');
  function startNotebook(){
    const title='My notes', id=notebookId(title);
    if(!now().state.nodes.has(id))commit('user',workspaceOps('notebook',id,title,'lined'));
    opened(id);leave();
  }
  const school=current==='google' && progress.school;
  function move(at:Progress['at'],skip=false,school=false,pair=false) {
    const skipped=progress.skipped.filter(id=>steps.includes(id)&&mark(id)!=='done'&&(!skip||id!==current));
    if(skip && current)skipped.push(current);
    if(skip && current==='key' && !s.key && !skipped.includes('models'))skipped.push('models');
    const next={at,skipped,school,pair};
    setProgress(next);consumed();
    try {localStorage.setItem(storage,JSON.stringify(next));}catch{warn(true);}
  }
  function leave() {
    if (working) return;
    try { localStorage.setItem(storage,JSON.stringify(progress)); markSetupSeen(); } catch { /* Board still opens. */ }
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
  const advance = !current?'Start using Moreganize':working?'Please wait…':welcome?'Set up sync, AI and other options':ready?'Continue':
    current==='key'?(s.key?'Check AI':'Skip AI'):current==='account'&&localOnly?'Use this device only':current==='google'?'Skip school':current==='first'?'Start empty':current==='models'?'Leave untested':'Continue for now';
  const skip=!!current && current!=='home' && !ready && !(current==='key' && s.key);
  return <dialog className="sheet guide" ref={dialog} aria-labelledby="guide-title" onCancel={e=>{e.preventDefault();leave();}}>
    <div className={'box guide-frame'+(welcome?' welcome':school?' school-path':'')}>
      <header><strong>Moreganize <span>/ Setup</span></strong><button className="btn plain" disabled={working} onClick={leave}>{welcome?'Open board':!current?'Close':'Finish later'}</button></header>
      {updates.ready && <div className="update-check guide-update">
        <span role="status">{updates.message} Finish any unsaved form before refreshing.</span>
        <button className="btn" disabled={working || busy || updates.saving} onClick={()=>{
          try{localStorage.setItem(storage,JSON.stringify(progress));}catch{warn(true);return;}
          void updates.refreshSetup();
        }}>Refresh to update</button>
      </div>}
      <div className="guide-layout">
        <nav aria-label="Setup progress" hidden={welcome||school}>
          <p>Setup guide</p>
          {steps.map((id,i)=><button key={id} disabled={working} data-step={id} data-mark={mark(id)} aria-current={current===id?'step':undefined} aria-label={`${i+1}. ${names[id]}: ${labels[mark(id)]}`} onClick={()=>move(id)}>
            <b>{mark(id)==='done'?'✓':i+1}</b><span>{names[id]}<small>{current===id&&mark(id)==='todo'?'Here now':id==='key' && s.key && mark(id)==='todo'?'Saved · test next':labels[mark(id)]}</small></span>
          </button>)}
          <button className="review-tab" disabled={working} aria-current={!current?'step':undefined} onClick={()=>move('review')}><b>7</b><span>Review</span></button>
        </nav>
        <section ref={body} tabIndex={-1} className="guide-body" aria-labelledby="guide-title" key={current??'review'} data-line={current} data-mark={current?mark(current):undefined}>
          <div className="guide-kicker">{school?'School setup':current?`Step ${index+1} of 7${index?' · Optional':''}`:'Step 7 of 7 · Review'}</div>
          <h2 id="guide-title">{current?(current==='account' && (account.connected||account.signedOut)?'Your devices':headings[current]):'You’re ready to start'}</h2>
          {current==='home' && <>
            <p>What do you want to do first?</p>
            <div className="account-modes">
              <button className="btn primary start-scan" onClick={()=>{leave();scan();}}>Scan school papers<small>Take photos, then find them by class or printed words.</small></button>
              <button className="btn start-school" onClick={()=>move('google',false,true)}>Organize my schoolwork<small>Connect Gmail and Classroom, then review what came in.</small></button>
              <button className="btn" onClick={()=>{leave();organize(false);}}>Organize tasks<small>Type a task and choose + Inbox. No account needed.</small></button>
              <button className="btn start-notebook" onClick={hasWork?()=>move('first'):startNotebook}>{hasWork?'Add notes or files':'Start a notebook'}<small>{hasWork?'Create a notebook, board or import a file.':'Open a lined page and start writing.'}</small></button>
            </div>
            {localOnly && <p className="hint">Notes stay in this browser. For other devices, set up sync below.</p>}
            {ios && ios.mark!=='done' && <details><summary>Add an icon to your iPad</summary><p>In Safari, tap Share → Add to Home Screen → Add. Open that icon before you start writing. Use it each time.</p></details>}
            <p className="hint">You can return here from <b>Setup → Welcome</b>.</p>
          </>}
          {current==='account' && localOnly && <p>With an account, changes appear on your other devices when you’re online.</p>}
          {current==='account' && (account.guideForm ?? <>
            {ready ? <><p className="guide-success" role="status">✓ Synced as <b>{account.username}</b></p>
              <p>On another device, choose <b>Sign in</b> and use the same username and password. You don’t need a second account.</p>
              <p className="hint">If you see Sign in after reopening the app, sign in again to keep syncing.</p></> :
              <><p role="status">{working?'Saving your board…':account.connected?'Waiting for your work to sync.':'Open Account to finish connecting this board.'}</p>
                {!working && <button className="btn primary" onClick={account.open}>View account</button>}</>}
          </>)}
          {current==='key' && (showAI ? <ProviderStep c={connections} choose={()=>move('models')}/> : <>
            <p>Ask questions about your files or turn handwriting into text. An outside AI service processes what you send and may charge you.</p>
            <p>Not sure? Choose <b>Skip AI</b>. You can still write, search and organize everything yourself.</p>
            <button className="btn primary connect-ai" onClick={()=>explainAI(true)}>Set up AI</button>
          </>)}
          {current==='models' && <ModelStep c={connections} back={()=>move('key')}/>}
          {current==='google' && <>
            <ConnectGoogle guided pair={progress.pair} changePair={pair=>move('google',false,!!school,pair)} review={()=>{leave();organize(true);}} s={s} up={connections.up}/>
          </>}
          {current==='first' && <>
            <WorkspaceStep opened={opened} add={add} busy={busy}/>
            <p role="status">{busy || message?.includes('Could not add') ? message : ready ? 'Workspace ready. Tap Continue.' : null}</p>
          </>}
          {!current && <>
            <p>{mark('account')==='done' ? `Synced as ${account.username}. Sign in with the same account on your other devices.` : account.connected?'Not synced yet. Keep this device open and check Account before switching devices.':account.signedOut?'You’re signed out. Choose Your devices to sign in again. New changes stay on this device until you do.':'Your notes stay in this browser on this device. Clearing browser data can erase them. To keep a copy elsewhere, choose Your devices.'}</p>
            {options.some(id=>mark(id)==='done') && <p className="guide-success">Ready: {options.filter(id=>mark(id)==='done').map(id=>names[id]).join(', ')}</p>}
            {left.length>0 && <p>These are optional. Choose one to change it, or tap <b>Start using Moreganize</b>.</p>}
            {left.map(id=><button key={id} className="guide-review" onClick={()=>move(id)}>{names[id]} <span>{labels[mark(id)]} ›</span></button>)}
            <p>You can come back anytime with <b>Setup</b>.</p>
          </>}
          {forgetful && <p role="alert">This device couldn’t save your place. Free up storage before closing.</p>}
        </section>
      </div>
      {school?<footer><button className="btn plain" onClick={()=>move('home')}>Back to Welcome</button><button className="btn plain" onClick={()=>move('first')}>Add files instead</button></footer>:<footer><button className="btn plain" disabled={!index || working} onClick={()=>move(previous)}>Back</button>
        <div>{current && !welcome && <small>{current==='key' && !s.key?'Skip both AI steps':`Next: ${next?names[next]:'Review'}`}</small>}
          <button disabled={working || (current==='first' && busy)} className={'btn advance '+(skip?'plain':'primary')} onClick={()=>current?move(next??'review',skip):leave()}>{advance}</button></div>
      </footer>}
    </div>
  </dialog>;
}
