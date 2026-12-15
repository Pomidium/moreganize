import { useLayoutEffect, useRef, useState } from 'react';
import { useConnections } from './Panels.tsx';
import type { Line, Mark } from './setup.ts';
import './onboarding.css';

type Step = 'account' | Line['id'];
type Progress = { at: Step | 'review'; skipped: Step[] };
const storage = 'mg.guide.v1';
const names = {account:'Board sync', first:'First file', google:'School imports', key:'AI assistant', home:'Home Screen'};
const headings = {account:'Use your board on other devices', first:'Add a file to your board', google:'Bring in mail and assignments', key:'Ask questions about your work', home:'Start from your Home Screen'};
const labels = {done:'Ready', skipped:'Skipped', todo:'Not set up', trouble:'Check connection'};
function readProgress(start:Step):Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? 'null');
    if (saved && Array.isArray(saved.skipped)) return saved;
  } catch { /* Ignore unreadable navigation history. */ }
  return {at:start, skipped:[]};
}

type Props = {
  account: {connected:boolean; syncProblem:boolean; status:string; open():void};
  add():void; close():void; busy:boolean; message?:string;
};
export function Onboarding({account, add, close, busy, message}:Props) {
  const {lines, providerFields, googleFields, modelRow} = useConnections();
  const steps:Step[] = ['account','first','google','key'];
  if (lines.some(l=>l.id==='home')) steps.unshift('home');
  const [progress,setProgress] = useState(()=>readProgress(steps[0]));
  const [forgetful,warn] = useState(false);
  const index = progress.at==='review' ? steps.length : Math.max(0,steps.indexOf(progress.at));
  const current:Step|undefined = steps[index];
  const line = lines.find(l=>l.id===current);
  // Only navigation and deferrals are stored. Recheck real connections every visit.
  function mark(id:Step):Mark {
    const live = id==='account' ? account.syncProblem?'trouble':account.connected?'done':'todo'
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
    try { localStorage.setItem('mg.setup.seen','1'); } catch { /* Board still opens. */ }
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
    body.current!.scrollTop=0;
    body.current!.focus({preventScroll:true});
  },[current]);
  const next = steps[index+1];
  const ready = current && mark(current)==='done';
  return <dialog className="sheet guide" ref={dialog} aria-labelledby="guide-title" onCancel={e=>{e.preventDefault();leave();}}>
    <div className="box guide-frame">
      <header><strong>Moreganize <span>/ Setup</span></strong><button className="btn plain" onClick={leave}>Finish later</button></header>
      <div className="guide-layout">
        <nav aria-label="Setup progress">
          <p>{steps.length-left.length} of {steps.length} ready</p>
          {steps.map((id,i)=><button key={id} data-step={id} data-mark={mark(id)} aria-current={current===id?'step':undefined} aria-label={`${i+1}. ${names[id]}: ${labels[mark(id)]}`} onClick={()=>move(id)}>
            <b>{mark(id)==='done'?'✓':i+1}</b><span>{names[id]}<small>{labels[mark(id)]}</small></span>
          </button>)}
        </nav>
        <section ref={body} tabIndex={-1} className="guide-body" key={current??'review'} data-line={current} data-mark={current?mark(current):undefined}>
          <div className="guide-kicker">{current?`Step ${index+1} of ${steps.length} · Optional`:'Setup review'}</div>
          <h2 id="guide-title">{current?headings[current]:'Your board is ready to use'}</h2>
          {index===0 && <p>Welcome to Moreganize. You can write, search and organize offline without an account. Skip anything you don’t need.</p>}
          {current==='home' && <p>{ready?'You opened the installed app.':'In Safari, tap Share → Add to Home Screen → Add. Open Moreganize from that icon before adding work. Safari and the installed app can have separate local boards.'}</p>}
          {current==='account' && <>
            <p>Sync keeps your board and files together on your iPad and Mac. Without sync, work stays in this browser.</p>
            <button className="btn primary" onClick={account.open}>{account.connected?'View account':'Sign in or create account'}</button>
            <p className="hint">Already have a board? Sign in with the same account. Tap Back to setup when finished.</p>
            {(account.connected || account.syncProblem) && <p role="status">{account.status}</p>}
          </>}
          {current==='first' && <>
            <p>Choose a PDF, photo or document. Add a description if you like, then tap Add. You can find it on the board and in Library.</p>
            <button className="btn primary" disabled={busy} onClick={add}>Choose a file</button>
            <p role="status">{busy || message?.includes('Could not add') ? message : ready ? 'File added. Tap Continue.' : null}</p>
          </>}
          {current==='google' && <>
            <p>Import Gmail and Classroom into your board. This is separate from board sync. The recommended option needs a Mac for automatic checks.</p>
            <details><summary>Connect school account</summary>{googleFields}</details>
          </>}
          {current==='key' && <>
            <p>For AI answers and handwriting recognition, choose a provider, enter its key and tap Test Strong. The key stays on this device. Provider fees may apply.</p>
            {providerFields}{modelRow('strong')}
          </>}
          {(current==='key'||current==='google') && <p role="status">{line?.say}</p>}
          {!current && <>
            <p>{left.length?`${left.length} optional ${left.length===1?'step remains':'steps remain'}. Tap one to return to it, or start using your board.`:'All steps are complete.'}</p>
            {left.map(id=><button key={id} className="guide-review" onClick={()=>move(id)}>{names[id]} <span>{labels[mark(id)]} ›</span></button>)}
            <p>Tap <b>Setup</b> on the left of your board to come back anytime.</p>
          </>}
          {forgetful && <p role="alert">This device couldn’t save your place. Free up storage before closing.</p>}
        </section>
      </div>
      <footer><button className="btn plain" disabled={!index} onClick={()=>move(steps[index-1])}>Back</button>
        <div>{current && <small>Next: {next?names[next]:'Review'}</small>}
          <button className="btn primary advance" onClick={()=>current?move(next??'review',!ready):leave()}>{!current?'Open board':ready?'Continue':'Skip this step'}</button></div>
      </footer>
    </div>
  </dialog>;
}
