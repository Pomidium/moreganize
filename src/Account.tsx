import { backupState, saveDelay, syncDelay } from '../kernel/policy.generated.ts';
import { useEffect, useRef, useState } from "react";
import {checkDatabase} from "./alabaster.ts";
import { exportDatabase, now, restoreAccount, useStore } from "./store.ts";
import { deviceOnly, locationLabel, readAccount, writeAccount } from "./accountStorage.ts";
import { LauncherUnavailable, MissingBoard } from "./gate.ts";
import { fromCloud, register, syncBoard } from "./boardSync.ts";
import { makeVault, seal, syncToken, unlock, type Vault } from "./vault.ts";

const ownerKey = "mg.vault.owner", nameKey = "mg.vault.name";
type Session = { name: string; vault: Vault; revision: string; token: string };
const syncKey = "mg.vault.sync";
const problem = (e: unknown) => e instanceof Error && (e.name==='TimeoutError'||/failed to fetch|load failed|networkerror/i.test(e.message))
  ? 'Couldn’t reach Moreganize. Check your internet connection and try again. If signup already finished, choose Sign in.'
  : e instanceof Error ? e.message : String(e);
const identity = (v: Vault) => Array.from(v.salt).join("-");
function checkOwner(vault: Vault) {
  const owner = localStorage.getItem(ownerKey);
  if (owner && owner !== identity(vault)) throw Error("This browser is linked to another board. Use a different browser profile to keep them separate.");
}
async function save(account: Session, data: Blob) {
  checkOwner(account.vault);
  account.revision = await writeAccount(account.name, account.revision, account.vault.proof, data);
}

const setupField = <section className="setup-code">
  <label>Invitation code<input className="field" name="setup" type="password" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="invite-help" placeholder="Paste the code from your Mac" /></label>
  <p id="invite-help">This code lets you create an account on the owner’s private sync storage. It’s not your password or a school code. Keep it private.</p>
  <details><summary>Where do I get the code?</summary>
    <ol>
      <li>On the owner’s Mac, open the Desktop and double-click <b>Moreganize Sync Setup.command</b>. It copies the code.</li>
      <li>Paste it above. On iPad, use Universal Clipboard if available, or create the account on the Mac and sign in here.</li>
    </ol>
    <p>No access to that Mac? Ask the owner for an invitation, or close this panel to use the board on this device only.</p>
  </details>
</section>;

async function verifyCopy(file:File,password:string){
  const info=await checkDatabase((await unlock(file,password)).database);
  return `Verified ${file.name} · Notebooks: ${info.notebooks} · Pages: ${info.pages} · Attachments: ${info.files} · Records: ${info.events}. Nothing imported.`;
}

// Standalone read-only verification must not pause automatic account saves.
function CheckCopy(){
  const [checking,setChecking]=useState(false);
  const [result,setResult]=useState('');
  return <details><summary>Check a backup without importing</summary>
    <form onInput={()=>setResult('')} onSubmit={async e=>{
      e.preventDefault();if(checking)return;
      const form=new FormData(e.currentTarget);setChecking(true);setResult('');
      try{setResult(await verifyCopy(form.get('copy') as File,String(form.get('secret'))));}
      catch(error){setResult(problem(error));}finally{setChecking(false);}
    }}>
      <label>Backup file<input className="field" name="copy" type="file" required disabled={checking}/></label>
      <label>Backup password<input className="field" name="secret" type="password" required disabled={checking}/></label>
      <button className="btn" disabled={checking}>{checking?'Checking…':'Check only'}</button>
      {result&&<p className="registration-ok" aria-live="polite">{result}</p>}
    </form>
  </details>;
}

function downloadCopy(data:Blob,name='moreganize'){
  const a=document.createElement('a');
  a.download=(name||'moreganize')+'-'+new Date().toISOString().slice(0,10)+'.mgz';
  a.href=URL.createObjectURL(data);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60_000);
}

type Mode = 'create'|'login'|'file'|'backup';
function AccountForm({mode,busy,error,begin}:{mode:Mode;busy:boolean;error:string;begin:(form:FormData)=>Promise<void>}){
  const creating=mode==='create',backup=mode==='backup',newPassword=creating||backup;
  const [showPassword,reveal]=useState(false);
  const [invalid,mark]=useState<{name:string;message:string}>();
  const form=useRef<HTMLFormElement>(null);
  const codeError=creating && error.includes('setup code');
  useEffect(()=>{
    if(error)form.current?.querySelector('[role=alert]')?.scrollIntoView({block:'nearest'});
  },[error]);
  const hint=(name:string)=>invalid?.name===name ? <p role="alert" className="hint problem">{invalid.message}</p> : null;
  return <form ref={form} className="account-entry" noValidate onSubmit={e=>{
    e.preventDefault();if(busy)return;
    const el=e.currentTarget,data=new FormData(el);
    const fail=(name:string,message:string)=>{
      mark({name,message});(el.elements.namedItem(name) as HTMLInputElement)?.focus();
    };
    if(mode==='file'){
      if(!(data.get('file') as File)?.size)return fail('file','Choose your encrypted .mgz backup.');
    }else if(!backup){
      const name=String(data.get('name')).trim();
      if(!/^[a-zA-Z0-9_-]{3,40}$/.test(name))return fail('name','Use 3–40 letters A–Z, numbers, hyphens or underscores. No spaces or email addresses.');
      data.set('name',name);
    }
    const password=String(data.get('password'));
    if(password.length<10)return fail('password','Enter at least 10 characters.');
    if(newPassword&&password!==data.get('repeat'))return fail('repeat','Passwords don’t match. Check both entries.');
    if(creating) {
      const code=String(data.get('setup')).trim();
      if(!code)return fail('setup','Paste the invitation code from the owner’s Mac. Already registered? Choose Sign in.');
      if(code.startsWith('cp1.'))return fail('setup','That code is for school imports. Use the invitation from Moreganize Sync Setup instead.');
    }
    if((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='check')data.set('check','yes');
    mark(undefined);void begin(data);
  }} onInput={e=>{if((e.target as HTMLInputElement).name===invalid?.name)mark(undefined);}}>
    {backup?<p>Download an encrypted copy of this browser’s board and files. No account or internet needed. Save it somewhere separate from this device.</p>:creating ?
      <p>New here? Choose a username and password. You’ll need an invitation from the owner’s Mac to start syncing. Other devices only need your username and password.</p>
      : <p>{mode==='login'?'Use the same username and password on every device. Signing in merges this board with your saved work.':'Choose a .mgz file. Check only leaves this board unchanged. Import & merge adds the saved work to this board.'}</p>}
    {backup?null:mode==='file'? <><input type="file" name="file" aria-label="Account file" required/>{hint('file')}</> : <>
      <label>Username<input className="field" name="name" required defaultValue={localStorage.getItem(nameKey)||''} placeholder={creating?'Choose a username, e.g. study_notes':'Your Moreganize username'} autoCorrect="off" spellCheck={false} autoCapitalize="none" autoComplete="username"/></label>{hint('name')}
    </>}
    <label>Password<input className="field" name="password" type={showPassword?'text':'password'} required minLength={10} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete={newPassword?'new-password':'current-password'} placeholder={newPassword?'At least 10 characters':'Your password'}/></label>{hint('password')}
    {newPassword&&<><label>Confirm password<input className="field" name="repeat" type={showPassword?'text':'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="new-password" required/></label>{hint('repeat')}</>}
    <label className="row"><input type="checkbox" checked={showPassword} onChange={e=>reveal(e.target.checked)}/>Show password</label>
    {newPassword&&<p className="hint">Save your password somewhere safe. It encrypts your board and can’t be reset.</p>}
    {creating && <>{setupField}{hint('setup')}
      {codeError&&<p role="alert" className="hint problem">Invitation not accepted. Copy the code again from Moreganize Sync Setup on the owner’s Mac. If you already have an account, choose Sign in.</p>}
    </>}
    {error&&!codeError&&<p role="alert" className="hint problem">{error}</p>}
    {mode==='file'&&<button className="btn verify-copy" type="submit" disabled={busy} value="check">Check only</button>}
    <button className="btn go" disabled={busy}>{busy?'Please wait…':backup?'Download .mgz':creating?'Create account & sync':mode==='login'?'Sign in':'Import & merge'}</button>
  </form>;
}

const initialMode = ():Mode => localStorage.getItem(ownerKey) && !localStorage.getItem(nameKey) ? 'file' : 'login';
export function useAccount(inGuide = false) {
  const { version } = useStore();
  const [visible, show] = useState(false);
  const [created,setCreated]=useState('');
  const box=useRef<HTMLDivElement>(null);
  const [account, setAccount] = useState<Session>();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retrySave, setRetrySave] = useState(false);
  const [saved, setSaved] = useState(-1);
  const [linked, setLinked] = useState(false);
  const [synced, setSynced] = useState(-1);
  const [syncError, setSyncError] = useState("");
  const [syncTime,setSyncTime] = useState("");
  const [report,setReport]=useState('');
  const [last, setLast] = useState("");
  const running = useRef(false);
  const close = () => {
    if (busy) return;
    setReport('');show(false);
    if (account) setCreated('');
    else {setError('');setMode(initialMode());}
  };
  const choose = (next:Mode) => { setMode(next); setError(''); setReport(''); };
  useEffect(()=>{if(box.current)box.current.scrollTop=0;},[account,mode]);
  const perform = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true; setBusy(true); setError(""); setRetrySave(false);
    try { await work(); }
    catch (e) {
      if (e instanceof LauncherUnavailable && account?.revision) {
        setRetrySave(true);
        setError(e.message + ' Saving will retry automatically.');
      } else setError(e instanceof DOMException && e.name === "QuotaExceededError" ? "Not enough device storage for a backup. Keep this tab open and free space outside Moreganize." : problem(e));
    }
    finally { running.current = false; setBusy(false); }
  };
  const write = async (session: Session) => {
    const start = now().version;
    await save(session,await seal(session.vault,await exportDatabase()));
    setSaved(start); setLast(new Date().toLocaleTimeString());
  };
  useEffect(() => {
    const delay = saveDelay(!!account?.revision, saved!==version, busy, !!error);
    if (!account || !delay) return;
    const timer = setTimeout(() => void perform(() => write(account)),delay);
    return () => clearTimeout(timer);
  },[account,version,saved,busy,error]);
  // Cloud failures must not disable local autosave. Retry on reconnect, resume and idle.
  const exchange = async (session: Session) => {
    checkOwner(session.vault);
    const start = now().version;
    setSyncError("");
    try {
      const pulled = await syncBoard(session);
      if (pulled) await write(session);
      setSynced(start); setSyncTime(new Date().toLocaleTimeString()); setSyncError("");
    } catch (e) { setSyncError(navigator.onLine ? problem(e) : "Offline. Sync will retry when you reconnect."); }
  };
  useEffect(() => {
    // Only a lost launcher connection is retryable here. In particular, never
    // retry a revision conflict, quota error or failed registration automatically.
    const retry = retrySave && !!account?.revision && !busy && !!error;
    const delay = retry ? 15000 : syncDelay(linked,busy,!!error,!!syncError,version!==synced);
    if (!account || !delay) return;
    const run = () => {
      if (!document.hidden) {
        if (navigator.onLine) void perform(async () => {
          if (retry) await write(account);
          if (linked) await exchange(account);
        });
        else setSyncError("Offline. Sync will retry when you reconnect.");
      }
    };
    const timer = window.setTimeout(run,delay);
    window.addEventListener('online',run);
    document.addEventListener('visibilitychange',run);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online',run);
      document.removeEventListener('visibilitychange',run);
    };
  },[account,linked,busy,error,synced,version,syncError,retrySave]);
  const connect = (session: Session, form: FormData) => perform(async () => {
    checkOwner(session.vault);
    const code = String(form.get('setup')).trim();
    await register(session,code);
    localStorage.setItem(syncKey,identity(session.vault));
    setLinked(true); await exchange(session);
  });
  const begin = (form: FormData) => perform(async () => {
    const name = String(form.get("name") || "").trim().toLowerCase();
    const password = String(form.get("password"));
    const file = form.get("file");
    setReport('');
    if(mode==='backup'){
      const data=await seal(await makeVault(password),await exportDatabase());
      downloadCopy(data);
      setReport('Download requested. Choose Import file → Check only to verify the saved copy.');
      setMode('file');return;
    }
    if(mode==='file'&&form.get('check')&&file instanceof File){
      setReport(await verifyCopy(file,password));
      return;
    }
    const token = name ? await syncToken(name,password) : "";
    let vault: Vault, revision = "", remote = false;
    if (mode === "create") {
      if (password !== form.get("repeat")) throw Error("Passwords don’t match.");
      if (await readAccount(name)) throw Error("A backup with this name already exists here. Sign in instead.");
      vault = await makeVault(password);
      checkOwner(vault);
      await register({token,vault},String(form.get("setup")));
      // Registration has succeeded even if this device subsequently fails to save.
      setCreated(name);setMode('login');
      localStorage.setItem(nameKey,name);
      remote = true;
      revision = "new";
    } else {
      if (mode === "file" && (!(file instanceof File) || !file.size)) throw Error("Choose an encrypted .mgz file.");
      const copy = mode === "file" ? { data: file as File, revision:"" } : await readAccount(name);
      if (!copy) {
        if (localStorage.getItem(nameKey) && localStorage.getItem(nameKey) !== name) throw Error("Use the account already linked to this browser.");
        vault = await fromCloud(token,password);
        checkOwner(vault);
        revision = "new"; remote = true;
      } else {
        const opened = await unlock(copy.data,password);
        vault = opened.vault;
        checkOwner(vault);
        if (mode === "login") {
          try {
            const cloud = await fromCloud(token,password);
            if (identity(cloud) !== identity(vault)) throw Error("Cloud account and backup do not match.");
            remote = true;
          } catch (e) {
            // Only an explicit not-found can identify a pre-cloud backup.
            if (!(e instanceof MissingBoard) || localStorage.getItem(syncKey) === identity(vault)) throw e;
          }
        }
        await restoreAccount(opened.database);
        revision = copy.revision;
      }
    }
    const session = { name, revision, vault, token };
    if (revision === "new") await write(session);
    localStorage.setItem(ownerKey,identity(vault));
    if (revision) localStorage.setItem(nameKey,name);
    if (remote) localStorage.setItem(syncKey,identity(vault));
    const active = !!token && localStorage.getItem(syncKey) === identity(vault);
    setAccount(session); setLinked(active);
    if (active) await exchange(session);
  });
  const download = (session: Session) => perform(async () => {
    const data = await seal(session.vault,await exportDatabase());
    downloadCopy(data,session.name);
  });
  const attach = (session: Session, data: FormData) => perform(async () => {
    const name = String(data.get("name")).trim().toLowerCase();
    const password = String(data.get("password"));
    await unlock(await seal(session.vault,new Blob()),password);
    const linked = { ...session, name, token:await syncToken(name,password), revision:"new" };
    if (await readAccount(name)) throw Error("A backup with this name already exists here. Sign in instead.");
    await register(linked,String(data.get("setup")));
    setCreated(name);
    await write(linked);
    localStorage.setItem(syncKey,identity(linked.vault));
    localStorage.setItem(nameKey,name);
    setAccount(linked); setLinked(true); await exchange(linked);
  });
  const status = {
    Working:"Working…", Failure:"Needs attention", Browser:"This browser", Portable:"Portable copy",
    Pending:"Save pending", Local:"Saved on "+locationLabel, Paused:"Sync paused", Synced:"Synced", Sending:"Sync pending",
  }[backupState(busy,!!error,!!account,!!account?.revision,version!==saved,linked,!!syncError,version===synced)];
  const panel = visible && <div className="sheet account" onClick={close} onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <div ref={box} className="box" onInput={()=>setReport('')} role="dialog" aria-label="Account" onClick={e => e.stopPropagation()}>
      <div className="row spread"><h2>Moreganize account</h2><button className="btn plain" disabled={busy} onClick={close}>{inGuide ? "Back to setup" : "Close"}</button></div>
      {created&&<p className="registration-ok" aria-live="polite"><strong>✓ Account created</strong><br/>Username: <b>{created}</b>{!account&&<><br/>{busy?'Finishing setup…':'Sign in below to finish syncing this board.'}</>}</p>}
      {!account&&!created&&localStorage.getItem(nameKey)&&mode==='login'&&<p className="registration-ok">Signed out · <b>{localStorage.getItem(nameKey)}</b><br/>Your local board is still here. Sign in to resume sync.</p>}
      {account && <p className="label" role="status">{status}{last && account?.revision ? " · Last saved " + last : ""}</p>}
      {account && error && <p role="alert" className="hint problem">{error}</p>}
      {account ? <>
        <h3>{account.name ? `Signed in as ${account.name}` : "Portable board"}</h3>
        {linked&&<section className="next-device">
          <strong>{status==='Synced'?'Your board is synced.':'Wait for “Synced” before switching devices.'}</strong>
          <p>On your other device, open Moreganize and tap <b>Account → Sign in</b>. Enter <b>{account.name}</b> and your password. No invitation is needed to sign in.</p>
          <p className="hint">After a full reload, sign in again to resume automatic sync.</p>
        </section>}
        <p>{linked ? null : account.revision ? `Your encrypted backup updates automatically on this ${locationLabel} while signed in. Wait for Saved on ${locationLabel} before closing.` : "Work saves in this browser. Export a new encrypted file to keep your changes or move them to another device."}</p>
        {syncError && <p role="alert" className="hint problem">{syncError}</p>}
        {linked && syncTime && <p className="hint">Last sync: {syncTime}</p>}
        {account.revision && !linked && <form className="sync-start" onSubmit={e => { e.preventDefault(); void connect(account,new FormData(e.currentTarget)); }}>
          <b>Sync across devices</b>
          <p>Send an encrypted copy of your board, files and imported school data to your private Cloudflare storage. On your other device choose Sign in with this username and password.</p>
          {setupField}
          <button className="btn go" disabled={busy}>Enable sync</button>
        </form>}
        <div className="row">
          {account.revision && <button className="btn go" disabled={busy} onClick={() => void perform(async () => { await write(account); if (linked) await exchange(account); })}>{linked ? "Sync now" : "Save now"}</button>}
          <button className="btn" disabled={busy} onClick={() => void download(account)}>Export .mgz</button>
          <button className="btn plain" disabled={busy} onClick={() => {
            if (account.revision && (saved !== version || (linked && synced !== version)) && !confirm("Some changes may only be on this device. Sign out anyway?")) return;
            setLinked(false); setSynced(-1); setSyncError(""); setSyncTime("");
            setCreated('');setAccount(undefined); setLast(""); setSaved(-1); setError(""); setMode(localStorage.getItem(nameKey) ? "login" : "file");
          }}>Sign out</button>
        </div>
        <CheckCopy/>
        {!account.revision && !localStorage.getItem(nameKey) && <form onSubmit={e => { e.preventDefault(); void attach(account,new FormData(e.currentTarget)); }}>
          <label>Sync this portable board as<input className="field" name="name" required pattern="[a-zA-Z0-9_\-]{3,40}" placeholder="Choose a username" /></label>
          <label>Confirm backup password<input className="field" name="password" type="password" required /></label>
          {setupField}
          <button className="btn" disabled={busy}>Create account & sync</button>
        </form>}
        {!account.revision && localStorage.getItem(nameKey) && <p>Sign out and sign back into your {locationLabel} account to save these merged changes there.</p>}
      </> : <>
        <div className="account-modes" role="group" aria-label="Account access">
          <button className="btn" data-mode="login" aria-pressed={mode==='login'} disabled={busy} onClick={()=>choose('login')}>Sign in</button>
          {!localStorage.getItem(ownerKey) && <button className="btn" data-mode="create" aria-pressed={mode==='create'} disabled={busy} onClick={()=>choose('create')}>Create account</button>}
        </div>
        {mode==='file' && <h3>Import a backup</h3>}
        {mode==='backup' && <h3>Back up without an account</h3>}
        {report&&<p role="status" className="registration-ok">{report}</p>}
        <AccountForm key={mode} mode={mode} busy={busy} error={error} begin={begin}/>
        <div className="account-copies">
          {mode!=='file' && <button className="btn plain" data-mode="file" disabled={busy} onClick={()=>choose('file')}>Import file</button>}
          {!localStorage.getItem(ownerKey) && mode!=='backup' && <button className="btn plain local-copy" disabled={busy} onClick={()=>choose('backup')}>Back up without account</button>}
        </div>
      </>}
      {deviceOnly && account && <p className="hint">On iPad, use the same Home Screen app each time. Wait for Synced before switching devices.</p>}
      <details className="account-info"><summary>What happens to my data?</summary><p>Backups include work and files, not settings or API keys. Signing out stops sync and automatic backups but leaves your local board visible. Use a separate browser profile for each account.</p></details>
    </div>
  </div>;
  return { panel, status, connected:!!account && linked, syncProblem:!!syncError, signedOut:!account&&!!localStorage.getItem(nameKey), open: () => show(true) };
}
