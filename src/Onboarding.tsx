import { useLayoutEffect, useRef, useState } from 'react';
import { setupNow } from './Panels.tsx';
import type { useAccount } from './Account.tsx';
import type { Mark } from './setup.ts';
import './onboarding.css';

type Step = 'home' | 'account' | 'first';
type Progress = { at: Step | 'review'; skipped: Step[] };
const storage = 'mg.guide.v2';
const names = {home:'Home Screen', account:'Sync your work', first:'First file'};
const headings = {home:'Welcome to Moreganize', account:'One board on all your devices', first:'Add your first file'};
const labels = {done:'Ready', skipped:'Skipped', todo:'Not set up', trouble:'Check connection'};
function readProgress(start:Step):Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? 'null');
    if (saved && Array.isArray(saved.skipped)) return saved;
  } catch { /* Ignore unreadable navigation history. */ }
  return {at:start, skipped:[]};
}

type Props = {
  account: ReturnType<typeof useAccount>; directSync:boolean;
  add():void; close():void; busy:boolean; message?:string;
};
export function Onboarding({account, directSync, add, close, busy, message}:Props) {
  const lines = setupNow();
  const steps:Step[] = ['account','first'];
  if (lines.some(l=>l.id==='home' && l.mark!=='done')) steps.unshift('home');
  const [progress,setProgress] = useState<Progress>(()=>{
    const saved=readProgress(steps[0]);
    return directSync ? {...saved,at:'account'} : saved;
  });
  const [forgetful,warn] = useState(false);
  const index = progress.at==='review' ? steps.length : Math.max(0,steps.indexOf(progress.at));
  const current:Step|undefined = steps[index];
  const working = current==='account' && account.busy;
  // Only navigation and deferrals are stored. Recheck real connections every visit.
  function mark(id:Step):Mark {
    const live = id==='account' ? account.syncProblem?'trouble':account.status==='Synced'?'done':'todo'
      : lines.find(l=>l.id===id)!.mark;
    return live==='todo' && progress.skipped.includes(id) ? 'skipped' : live;
  }
  const left = steps.filter(id=>mark(id)!=='done');
  function move(at:Progress['at'], skip=false) {
    const skipped = progress.skipped.filter(id=>steps.includes(id) && mark(id)!=='done' && (!skip || id!==current));
    if (skip && current) skipped.push(current);
    const next = {at,skipped};
    setProgress(next);
    try { localStorage.setItem(storage,JSON.stringify(next)); } catch { warn(true); }
  }
  function leave() {
    if (working) return;
    try { localStorage.setItem('mg.setup.seen','2'); } catch { /* Board still opens. */ }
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
    document.title=current==='account'?'Sync your work · Moreganize':'Setup · Moreganize';
    body.current!.scrollTop=0;
    body.current!.focus({preventScroll:true});
    return ()=>{document.title=previousTitle;};
  },[current]);
  const next = steps[index+1];
  const ready = current && mark(current)==='done';
  return <dialog className="sheet guide" ref={dialog} aria-labelledby="guide-title" onCancel={e=>{e.preventDefault();leave();}}>
    <div className="box guide-frame">
      <header><strong>Moreganize <span>/ Setup</span></strong><button className="btn plain" disabled={working} onClick={leave}>Finish later</button></header>
      <div className="guide-layout">
        <nav aria-label="Setup progress">
          <p>{steps.length-left.length} of {steps.length} ready</p>
          {steps.map((id,i)=><button key={id} disabled={working} data-step={id} data-mark={mark(id)} aria-current={current===id?'step':undefined} aria-label={`${i+1}. ${names[id]}: ${labels[mark(id)]}`} onClick={()=>move(id)}>
            <b>{mark(id)==='done'?'✓':i+1}</b><span>{names[id]}<small>{labels[mark(id)]}</small></span>
          </button>)}
        </nav>
        <section ref={body} tabIndex={-1} className="guide-body" key={current??'review'} data-line={current} data-mark={current?mark(current):undefined}>
          <div className="guide-kicker">{current?`Step ${index+1} of ${steps.length} · Optional`:'Setup review'}</div>
          <h2 id="guide-title">{current?headings[current]:'Your board is ready to use'}</h2>
          {current==='home' && <>
            <p>Want to open your board like an app?</p>
            <ol><li>In Safari, tap <b>Share</b>.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open the new Moreganize icon to continue.</li></ol>
            <p className="hint">Prefer Safari? Skip this step. Use the same place each time so your work stays together.</p>
          </>}
          {current==='account' && (account.guideForm ?? <>
            {ready ? <><p className="guide-success" role="status">✓ Synced as <b>{account.username}</b></p>
              <p>On another device, choose <b>Sign in</b> and use the same username and password. You don’t need a second account.</p>
              <p className="hint">If you see Sign in after reopening the app, sign in again to keep syncing.</p></> :
              <><p role="status">{working?'Saving your board…':account.connected?'Waiting for your work to sync.':'Open Account to finish connecting this board.'}</p>
                {!working && <button className="btn primary" onClick={account.open}>View account</button>}</>}
          </>)}
          {current==='first' && <>
            <p>Choose a PDF, photo or document. Add a description if you like, then tap Add. You can find it on the board and in Library.</p>
            <button className="btn primary" disabled={busy} onClick={add}>Choose a file</button>
            <p role="status">{busy || message?.includes('Could not add') ? message : ready ? 'File added. Tap Continue.' : null}</p>
          </>}
          {!current && <>
            <p>{left.length?`${left.length} optional ${left.length===1?'step remains':'steps remain'}. Tap one to return to it, or start using your board.`:'All steps are complete.'}</p>
            {left.map(id=><button key={id} className="guide-review" onClick={()=>move(id)}>{names[id]} <span>{labels[mark(id)]} ›</span></button>)}
            <p>Come back anytime with <b>Setup</b>. School imports and AI are optional in <b>Settings</b>.</p>
          </>}
          {forgetful && <p role="alert">This device couldn’t save your place. Free up storage before closing.</p>}
        </section>
      </div>
      <footer><button className="btn plain" disabled={!index || working} onClick={()=>move(steps[index-1])}>Back</button>
        <div>{current && <small>Next: {next?names[next]:'Review'}</small>}
          <button disabled={working || (current==='first' && busy)} className={'btn advance '+(current && !ready?'plain':'primary')} onClick={()=>current?move(next??'review',!ready):leave()}>{!current?'Open board':working?'Please wait…':ready?'Continue':current==='account' && !account.connected?'Use this device only':'Skip this step'}</button></div>
      </footer>
    </div>
  </dialog>;
}
