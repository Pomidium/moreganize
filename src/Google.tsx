import { useEffect, useRef, useState } from "react";
import type { Node } from "../kernel/log.ts";
import { handoff } from "./gate.ts";
import { resetStatus, prepare, connect, disconnect, syncNow, handIn, signedIn, useGoogle, way } from "./sources/google.ts";
import { scriptFor, MANIFEST, isScriptUrl } from "./sources/appsScript.ts";
import { parseCode } from "./sources/reader.ts";
import { pairing, type Way } from "./sources/composio.ts";
import type { Settings } from "./providers.ts";
/** The small status in the top bar. */
export function GoogleStatus() {
  const g = useGoogle();
  if (g.state === "off") return null;
  if (g.state === "out") return <button className="btn" onClick={() => connect()}>Connect Google</button>;
  if (g.state === "syncing") return <span className="label sync"><span className="spin" /> Syncing</span>;
  return <button className="btn plain sync" title={g.problems.join("\n") || "Tap to sync now"} onClick={() => void syncNow()}>{g.text}{g.problems.length > 0 && <span className="count"> !</span>}</button>;
}

/** In Settings: the ways to reach Google, side by side. One is in use; the others stay ready. */
export function ConnectGoogle(props: { guided?: boolean; pair?:boolean; changePair?(pair:boolean):void; review?():void; s: Settings; up(patch: Partial<Settings>): void }) {
  const g = useGoogle();
  const { s, up } = props;
  const chosen = way();
  const origin = location.origin;
  const [draft, setDraft] = useState<string | null>(null);
  const setupURL='http://localhost:4173/__moreganize/school';
  const tablet=/iPad|iPhone|Android/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  const [copied, setCopied] = useState("");
  useEffect(prepare, [s.googleClientId, chosen]);
  // the script's key is made up here, once, and written into the script that is copied
  useEffect(() => { if (chosen === "script" && !s.googleSecret) up({ googleSecret: Array.from(crypto.getRandomValues(new Uint8Array(18)), (n) => "abcdefghijklmnopqrstuvwxyz0123456789"[n % 36]).join("") }); }, [chosen, s.googleSecret]);
  const copy = (what: string, text: string) => { void navigator.clipboard.writeText(text).then(() => setCopied(what), () => setCopied("")); };
  const pick = (w: Way) => { resetStatus(); up({googleWay:w}); window.setTimeout(() => void syncNow(),50); };
  const paired=!!pairing(s.composioCode);
  const local=origin==='http://localhost:4173';
  const helper=useRef<Window|null>(null);
  const [launch,setLaunch]=useState<'idle'|'opening'|'ready'|'failed'|'blocked'>('idle');
  const direct=local && !paired && chosen==='composio' && !props.pair && draft===null;
  const macStep=props.guided && !paired && !props.pair;
  // Only the exact local window launched by this form can finish pairing.
  useEffect(()=>{
    if(!direct){helper.current=null;setLaunch('idle');return;}
    function receive(e:MessageEvent){
      const win=helper.current;
      if(!win || e.origin!==origin || e.source!==win)return;
      if(e.data?.type==='school-ready'){
        setLaunch('ready');win.postMessage({type:'school-listening'},origin);
      }else if(e.data?.type==='school-pair' && typeof e.data.code==='string' && pairing(e.data.code)){
        helper.current=null;resetStatus();up({composioCode:e.data.code});
        win.postMessage({type:'school-saved'},origin);
        void syncNow();
      }
    }
    window.addEventListener('message',receive);
    return ()=>window.removeEventListener('message',receive);
  },[direct,origin,up]);
  useEffect(()=>{
    if(launch!=='opening' && launch!=='ready')return;
    const started=Date.now();
    const timer=setInterval(()=>{
      if(helper.current?.closed || (launch==='opening' && Date.now()-started>6000))setLaunch('failed');
    },500);
    return ()=>clearInterval(timer);
  },[launch]);
  const openHelper=direct ? <>
    <button className="btn primary open-school" disabled={launch==='opening'} onClick={()=>{
      if(launch==='ready' && helper.current && !helper.current.closed){helper.current.focus();return;}
      helper.current=window.open(setupURL,'_blank');
      setLaunch(helper.current?'opening':'blocked');
    }}>{launch==='opening'?'Opening…':launch==='ready'?'Return to school setup ↗':launch==='failed'?'Try opening again':'Open school setup ↗'}</button>
    <div role="status">{launch==='blocked'?'Allow pop-ups for localhost and try again, or use a code below.':launch==='failed'?'School setup closed or didn’t respond. Double-click Open moreganize.command in the moreganize folder, leave it running and try again.':launch==='ready'?'In the other tab, choose Check my connections. When verified, choose Connect this Mac.':''}</div>
  </> : <a className="btn primary" href={setupURL} target="_blank" rel="noreferrer">Open school setup ↗</a>;
  const received=g.report?.gmail.received || g.report?.classroom.received;
  const ways = (
      <div className="ways">
        <button className={"btn" + (chosen === "composio" ? " on" : "")} onClick={() => pick("composio")}>{props.guided?'Automatic checks with a Mac':'Composio · Recommended'}</button>
        <button className={"btn" + (chosen === "script" ? " on" : "")} onClick={() => pick("script")}>Your own script</button>
        <button className={"btn" + (chosen === "cloud" ? " on" : "")} onClick={() => pick("cloud")}>Google Cloud ID</button>
        <button className={"btn" + (chosen === "reader" ? " on" : "")} onClick={() => pick("reader")}>Reader on a Mac</button>
        <button className={"btn" + (chosen === "off" ? " on" : "")} onClick={() => pick("off")}>Not connected</button>
      </div>
  );
  return (
    <section className="connect">
      {!props.guided && <label><span className="label">Google: mail, Classroom, calendar</span></label>}
      <div className="hint">Moreganize reads your school account. It cannot send, reply, share or turn anything in.</div>
      {!props.guided && ways}
      {props.guided && chosen==='off' && <button className="btn primary" onClick={()=>pick('composio')}>Use Composio</button>}

      {chosen === "composio" && (
        <>
          <div className="school-guide">
            {props.guided ? macStep ? <>
              <b>{direct?'Connect this Mac with Composio':'1 of 3 · Set up Composio on a Mac'}</b>
              <p>Only continue if your school allows Composio to read your account and Cloudflare to store message text and classwork. No AI key or Moreganize login is needed.</p>
              <ol>
                {origin!=='http://localhost:4173' && <li>On your Mac, double-click <b>Open moreganize.command</b> in the moreganize folder. Leave it running.</li>}
                <li>{tablet ? <>In the Mac browser, go to <b>localhost:4173/__moreganize/school</b>.</> : <>Open school setup below.</>} Choose <b>Check my connections</b> and follow the prompts.</li>
                <li>Confirm the email and class are yours before choosing <b>Create private sync &amp; start</b>.</li>
                <li>{direct?<>Choose <b>Connect this Mac</b>. Moreganize will check delivery automatically. No code needed.</>:'Copy the private pairing code and return to this tab.'}</li>
              </ol>
              {!tablet && openHelper}
              <button className="btn have-code" onClick={()=>props.changePair?.(true)}>I have my code →</button>
            </> : <>
              <b>{paired?'3 of 3 · Check delivery':'2 of 3 · Pair this device'}</b>
              {!paired && <p>Choose <b>Copy private pairing code</b> in the Mac helper. Paste the cp1. code below, then choose <b>Check and sync</b>. Never paste your password or API key.</p>}
            </> : <>
            <details open={!paired}>
              <summary>1 · Start automatic checks on a Mac</summary>
              <p>Already have a pairing code? Go straight to step 2.</p>
              <p>No Composio API key needed. This uses your Mac’s existing Composio sign-in.</p>
              {tablet ? <p>On your Mac, open Moreganize and choose <b>Settings → Google → Open school setup</b>. Then come back here.</p> :
                openHelper}
              <p className="hint">If the page won’t open, open the Moreganize folder on your Mac and double-click <b>Open moreganize.command</b>. Keep that window open and try again. The website alone can’t run school checks.</p>
              <ol>
                <li>Choose <b>Check my connections</b>. This checks one inbox message and one class.</li>
                <li>Sign in to <b>Composio For You</b> if asked. Verify the school address and sample class. Sign in to Cloudflare only if your school allows storing school data there.</li>
                <li>Choose <b>Create private sync & start</b>. After the first delivery, {direct?'choose Connect this Mac to sync without a code.':'copy the private pairing code.'}</li>
              </ol>
              <p className="hint">Keep your Mac signed in and awake for new checks. Reopen the same helper to resume checks or copy a lost code. Your iPad can still read the last delivery while the Mac sleeps.</p>
            </details>
            <b>{direct?'Or use an existing code':'2 · Pair this device'}</b>
            <p className="hint">Paste the private cp1. code from your Mac here, not your password or API key. Don’t share it.</p>
            </>}
          </div>
          {!macStep && <>
          {(!props.guided || !paired || draft!==null || g.state==='trouble' || g.state==='off') && <input className="field" type="password" autoComplete="off" aria-label="Composio pairing code" placeholder="cp1.…" value={draft??s.composioCode??""} onChange={e=>{const v=e.target.value.trim(); if(pairing(v)){setDraft(null); resetStatus(); up({composioCode:v});}else setDraft(v);}}/>}
          {draft!==null && (!!draft||!!s.composioCode) && <div className="hint problem">Paste the entire cp1. code from your Mac, not an API key. {s.composioCode && <button className="btn plain" onClick={()=>setDraft(null)}>Keep saved code</button>}</div>}
          <div className="row" style={{marginTop:8}}>
            <button className={props.guided&&!received?'btn primary':'btn'} disabled={draft!==null||!paired||g.state==='syncing'} onClick={()=>void syncNow()}>Check and sync</button>
            {props.guided && !paired && <button className="btn plain" onClick={()=>{setDraft(null);props.changePair?.(false);}}>Back to Mac instructions</button>}
            {s.composioCode && !props.guided && <button className="btn plain" onClick={()=>{setDraft(null);resetStatus();up({composioCode:"",googleWay:"off"});}}>Unpair device</button>}
            <span className="hint">{g.text}</span>
          </div>
          {(!props.guided || paired) && <section className="school-status" aria-live="polite">
            {!props.guided && <b>3 · Verify delivery</b>}
            {g.report?<>
              <div>{g.report.collector==='mac'?'Mac helper':'Cloud connector'} · Paired</div>
              {(['gmail','classroom'] as const).map(service=>{
                const item=g.report![service],bad=g.problems.some(p=>p.toLowerCase().startsWith(service+':'));
                return <div key={service} data-service={service}><strong>{service==='gmail'?'Gmail':'Classroom'}</strong> · {bad?'Needs attention':!item.checked?'Waiting for first check':item.received?'Items received':'Checked · no items received yet'}
                  {!!item.checked&&<div className="hint">Last check: {new Date(item.checked).toLocaleString()}</div>}</div>;
              })}
            </>:<p className="hint">{g.state==='syncing'?'Checking…':pairing(s.composioCode)?'Code saved. Delivery not verified.':'Waiting for pairing.'}</p>}
            {g.schedule && <div className="hint">{g.schedule}</div>}
            {props.guided && g.report && !received && <p>No items to review yet. Leave the Mac awake. Moreganize checks again every five minutes while open.</p>}
            {props.guided && g.state==='trouble' && <p>Check the message below. If access is blocked, ask your school before retrying. For a refused code, copy it again from the Mac.</p>}
          </section>}
          {props.guided && paired && <>
            {received && draft===null && <><p>Open a title to set its next step. Find these items later in <b>Organize → School</b>.</p><button className="btn primary review-school" onClick={props.review}>Review schoolwork →</button></>}
            <details><summary>Manage this connection</summary>
              {!tablet && <a className="btn" href={setupURL} target="_blank" rel="noreferrer">Open school setup ↗</a>}
              <button className="btn plain" onClick={()=>{setDraft(null);resetStatus();up({composioCode:'',googleWay:'off'});}}>Unpair device</button>
              <p>Unpairing stops imports here, not on the Mac. To pause checks, use the Mac helper → Stuck or setting up again? → Pause checks.</p>
            </details>
          </>}
          </>}
          {!props.guided && <div className="hint">Cloudflare stores message text and schoolwork. History arrives in batches. Unpairing only stops this device. To pause personal sync, reopen the Mac helper → Stuck or setting up again? → Pause checks. No Calendar or Drive backup.</div>}
        </>
      )}

      {chosen === "script" && (
        <>
          <div className="hint">No Google Cloud and no payment details. You paste a small script into your own Google account; it reads your mail, Classroom and calendar and hands them to this app. ("Put my file in my Drive" needs the Google Cloud way.)</div>
          <ol>
            <li>Open <a href="https://script.google.com/" rel="noreferrer" target="_blank">Google Apps Script</a> signed in with the account to connect. <b>New project</b>; name it <b>moreganize</b>.</li>
            <li>Select everything in the editor and replace it with the script: <button className="btn" onClick={() => copy("script", scriptFor(s.googleSecret ?? ""))}>{copied === "script" ? "Copied" : "Copy the script"}</button></li>
            <li>Gear icon (<b>Project Settings</b>) → tick <b>Show "appsscript.json" manifest file</b>. Back in the <b>Editor</b>, open <b>appsscript.json</b> and replace everything in it: <button className="btn" onClick={() => copy("manifest", MANIFEST)}>{copied === "manifest" ? "Copied" : "Copy the settings file"}</button></li>
            <li><b>Deploy → New deployment</b> → type <b>Web app</b> → Execute as <b>Me</b>, Who has access <b>Anyone</b> → <b>Deploy</b>.</li>
            <li><b>Authorize access</b>: choose your account. Google warns that it has not checked the app (it is your own script): <b>Advanced → Go to moreganize</b> → <b>Allow</b>. The list it shows should say "View" or "See" on every line.</li>
            <li>Copy the <b>Web app URL</b> it shows and paste it below.</li>
          </ol>
          <input className="field" value={s.googleScript ?? ""} onChange={(e) => up({ googleScript: e.target.value.trim() })} placeholder="https://script.google.com/macros/s/…/exec" autoCapitalize="none" autoCorrect="off" aria-label="script address" />
          <input className="field" value={s.googleSecret ?? ""} onChange={(e) => up({ googleSecret: e.target.value.replace(/[^A-Za-z0-9]/g, "") })} autoCapitalize="none" autoCorrect="off" aria-label="script key" title="The script's key" />
          <div className="hint">Above: the address, then the script's key. On another device (your iPad), paste the same two here instead of making a second script.</div>
          {!!s.googleScript && !isScriptUrl(s.googleScript) && <div className="hint problem">That is not a web app address: it starts with https://script.google.com/macros/s/ and ends with /exec.</div>}
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" disabled={!isScriptUrl(s.googleScript ?? "")} onClick={() => void syncNow()}>Check and sync</button>
            <span className="hint" style={{ margin: 0 }}>{g.state === "ok" || g.state === "trouble" || g.state === "syncing" ? g.text : ""}</span>
          </div>
          <div className="hint">The address and its key are what let this app ask your script: keep them to yourself. To cut the connection, delete the deployment at script.google.com.</div>
        </>
      )}

      {chosen === "cloud" && (
        <>
          <div className="hint">School imports only. Your board is not backed up to Drive. This connector needs a Google Cloud project, which for some accounts asks for payment details; a parent or anyone else can make the client ID for you and add your address as a test user.</div>
          <details open={!s.googleClientId}>
            <summary className="label">How to get a client ID (once, about ten minutes)</summary>
            <ol>
              <li>Open <b>console.cloud.google.com</b>. Make a new project called <b>moreganize</b>.</li>
              <li>In <b>APIs &amp; Services → Library</b>, find and enable four: <b>Gmail API</b>, <b>Google Classroom API</b>, <b>Google Drive API</b>, <b>Google Calendar API</b>.</li>
              <li>In <b>Google Auth Platform</b> (also called the OAuth consent screen): app name <b>moreganize</b>, an email for support and contact, audience <b>External</b>. Under <b>Audience → Test users</b>, add the address that will connect.</li>
              <li>In <b>Clients → Create client</b>: type <b>Web application</b>. Under <b>Authorised JavaScript origins</b> add exactly: <code>{origin}</code></li>
              <li>Copy the <b>Client ID</b> it shows (it ends in <code>.apps.googleusercontent.com</code>) and paste it below. Then tap Connect.</li>
            </ol>
          </details>
          <input className="field" value={s.googleClientId} onChange={(e) => up({ googleClientId: e.target.value.trim() })} placeholder="client ID" autoCapitalize="none" autoCorrect="off" aria-label="client ID" />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" disabled={!s.googleClientId} onClick={() => connect()}>{signedIn() ? "Connect again" : "Connect"}</button>
            {signedIn() && <button className="btn" onClick={() => void syncNow()}>Sync now</button>}
            {signedIn() && <button className="btn plain" onClick={disconnect}>Disconnect</button>}
            <span className="hint" style={{ margin: 0 }}>{g.state === "ok" || g.state === "trouble" || g.state === "syncing" ? g.text : ""}</span>
          </div>
          <div className="hint">Google signs a browser app in for an hour at a time. moreganize renews it on your next tap: Google's window may flash open and close.</div>
        </>
      )}

      {chosen === "reader" && (
        <>
          <div className="hint">For an account where your school allows a local reader. A small reader on your own Mac looks at Classroom and your inbox in a browser signed in to the school account, every half hour while the Mac is awake, and leaves what it read, sealed, for this app. Your login stays on the Mac. It reads assignments and their due dates, and each mail's sender, subject and first lines; not the calendar.</div>
          <ol>
            <li>On the Mac, in the <b>moreganize</b> folder, double-click <b>Connect school account.command</b>. A browser window opens: sign in to the school account, then quit that browser.</li>
            <li>It reads once and shows a <b>code</b> (also copied). Paste it below, here and on every device that should get it.</li>
          </ol>
          <input className="field" value={s.googleReader ?? ""} onChange={(e) => up({ googleReader: e.target.value.trim() })} placeholder="mg1.…" autoCapitalize="none" autoCorrect="off" aria-label="reader code" />
          {!!s.googleReader && !parseCode(s.googleReader) && <div className="hint problem">That is not a whole code: it starts with mg1. and has two more parts.</div>}
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" disabled={!parseCode(s.googleReader ?? "")} onClick={() => void syncNow()}>Check and sync</button>
            <span className="hint" style={{ margin: 0 }}>{g.state === "ok" || g.state === "trouble" || g.state === "syncing" ? g.text : ""}</span>
          </div>
          <div className="hint">The code opens what the reader left: keep it to yourself. This device gets what the Mac last read, so it works with the Mac asleep, a little behind.</div>
        </>
      )}

      {chosen === "off" && <div className="hint">Nothing arrives by itself. Add things with Scan and + Add: a download from Classroom, a screenshot of a mail, a photo of a sheet.</div>}
      {chosen !== "off" && g.problems.map((p, i) => <div className="hint problem" key={i}>{p}</div>)}
      {props.guided && chosen!=='composio' && g.state==='ok' && <button className="btn primary" onClick={props.review}>Review schoolwork →</button>}
      {props.guided && <details><summary>Other ways to connect</summary>{ways}</details>}
      {!props.guided && chosen !== "off" && chosen !== "reader" && <div className="hint">If Classroom or Gmail is refused on a school account, the school's admin has to allow it; nothing in moreganize can change that. The other way may still work.</div>}
    </section>
  );
}

/** On an assignment: put your file in your Drive, then open the assignment. Turning it in is yours to press. */
export function HandIn(props: { node: Node }) {
  const [saved, setSaved] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true); setNote("");
    try { setSaved(await handIn(props.node.title, file)); } catch (e) { setNote(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  return (
    <section className="handin">
      <div className="label">Hand in</div>
      {saved ? <div className="hint">Saved to your Drive, in the moreganize folder, as “{saved}”. Attach it in Classroom.</div>
        : <label className={"btn" + (busy || !signedIn() ? " off" : "")} style={{ marginTop: 6 }}>{busy ? "Saving…" : "1 · Put my file in my Drive"}<input type="file" hidden disabled={busy || !signedIn()} onChange={(e) => void pick(e.target.files?.[0])} /></label>}
      {!signedIn() && !saved && <div className="hint">Putting a file in your Drive needs the Google Cloud way of connecting. Without it, go straight to the assignment and attach your file there.</div>}
      {note && <div className="hint problem">{note}</div>}
      <div style={{ marginTop: 8 }}>
        <button className="btn go" onClick={(e) => { if (!handoff(e.isTrusted, props.node.meta.link)) setNote("This only opens from your own tap, and only to Classroom."); }}>{saved ? "2 · " : ""}Open in Classroom to turn in</button>
      </div>
      <div className="hint">moreganize never turns work in. You press Turn in.</div>
    </section>
  );
}
