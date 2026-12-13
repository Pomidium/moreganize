import { backupState, saveDelay, syncDelay } from '../kernel/policy.generated.ts';
import { useEffect, useRef, useState } from "react";
import { exportDatabase, now, restoreAccount, useStore } from "./store.ts";
import { deviceOnly, locationLabel, readAccount, writeAccount } from "./accountStorage.ts";
import { MissingBoard } from "./gate.ts";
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

const setupField = <div className="setup-code">
  <strong>Get your account code on the Mac</strong>
  <p>On the Desktop, double-click <b>Moreganize Sync Setup.command</b> to copy the code. Paste it below. This is not the Gmail & Classroom pairing code.</p>
  <label>Private setup code<input className="field" name="setup" type="password" required pattern=".*\S.*" autoComplete="off" placeholder="Paste the copied code" /></label>
</div>;

type Mode = 'create'|'login'|'file';
function AccountForm({mode,busy,error,begin}:{mode:Mode;busy:boolean;error:string;begin:(form:FormData)=>Promise<void>}){
  const creating=mode==='create';
  const [showPassword,reveal]=useState(false);
  const [invalid,mark]=useState<{name:string;message:string}>();
  const form=useRef<HTMLFormElement>(null);
  const codeError=error.includes('setup code');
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
    if(creating&&!String(data.get('setup')).trim())return fail('setup','Paste the code from Moreganize Sync Setup on your Mac.');
    if(mode==='file'){
      if(!(data.get('file') as File)?.size)return fail('file','Choose your encrypted .mgz backup.');
    }else{
      const name=String(data.get('name')).trim();
      if(!/^[a-zA-Z0-9_-]{3,40}$/.test(name))return fail('name','Use 3–40 letters A–Z, numbers, hyphens or underscores. No spaces or email addresses.');
      data.set('name',name);
    }
    const password=String(data.get('password'));
    if(password.length<10)return fail('password','Enter at least 10 characters.');
    if(creating&&password!==data.get('repeat'))return fail('repeat','Passwords don’t match. Check both entries.');
    mark(undefined);void begin(data);
  }} onInput={e=>{if((e.target as HTMLInputElement).name===invalid?.name)mark(undefined);}}>
    {creating ? <>
      <p>Create your account once to sync this board and its files. On iPad? It’s easiest to create it on your Mac, then choose <b>Sign in</b> here.</p>
      {setupField}{hint('setup')}
      {codeError&&<p role="alert" className="hint problem">That code wasn’t accepted. Run Moreganize Sync Setup again and paste the new copy.</p>}
    </> : <p>{mode==='login'?'Use the username and password you chose when creating your account. No setup code needed. This device’s work will merge with your saved board.':'Choose an encrypted .mgz backup. It merges into this board without changing the original file.'}</p>}
    {mode==='file'? <><input type="file" name="file" aria-label="Account file" required/>{hint('file')}</> : <>
      <label>Username<input className="field" name="name" required defaultValue={localStorage.getItem(nameKey)||''} placeholder={creating?'Choose a username, e.g. study_notes':'Your Moreganize username'} autoCorrect="off" spellCheck={false} autoCapitalize="none" autoComplete="username"/></label>{hint('name')}
    </>}
    <label>Password<input className="field" name="password" type={showPassword?'text':'password'} required minLength={10} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete={creating?'new-password':'current-password'} placeholder={creating?'At least 10 characters':'Your password'}/></label>{hint('password')}
    {creating&&<><label>Confirm password<input className="field" name="repeat" type={showPassword?'text':'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="new-password" required/></label>{hint('repeat')}</>}
    <label className="row"><input type="checkbox" checked={showPassword} onChange={e=>reveal(e.target.checked)}/>Show password</label>
    {creating&&<p className="hint">Save your password somewhere safe. It encrypts your board and can’t be reset.</p>}
    {error&&!codeError&&<p role="alert" className="hint problem">{error}</p>}
    <button className="btn go" disabled={busy}>{busy?'Please wait…':creating?'Create account & sync':mode==='login'?'Sign in':'Import & merge'}</button>
  </form>;
}

export function useAccount() {
  const { version } = useStore();
  const [visible, show] = useState(false);
  const [created,setCreated]=useState('');
  const box=useRef<HTMLDivElement>(null);
  const [account, setAccount] = useState<Session>();
  const [mode, setMode] = useState<Mode>(() => localStorage.getItem(ownerKey) ? localStorage.getItem(nameKey) ? "login" : "file" : "create");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(-1);
  const [linked, setLinked] = useState(false);
  const [synced, setSynced] = useState(-1);
  const [syncError, setSyncError] = useState("");
  const [syncTime,setSyncTime] = useState("");
  const [last, setLast] = useState("");
  const running = useRef(false);
  const close = () => { if (!busy) {show(false);if(account)setCreated('');} };
  useEffect(()=>{if(box.current)box.current.scrollTop=0;},[account,mode]);
  const perform = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true; setBusy(true); setError("");
    try { await work(); }
    catch (e) { setError(e instanceof DOMException && e.name === "QuotaExceededError" ? "Not enough device storage for a backup. Keep this tab open and free space outside Moreganize." : problem(e)); }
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
    try {
      const pulled = await syncBoard(session);
      if (pulled) await write(session);
      setSynced(start); setSyncTime(new Date().toLocaleTimeString()); setSyncError("");
    } catch (e) { setSyncError(navigator.onLine ? problem(e) : "Offline. Sync will retry when you reconnect."); }
  };
  useEffect(() => {
    const delay = syncDelay(linked,busy,!!error,!!syncError,version!==synced);
    if (!account || !delay) return;
    const run = () => {
      if (!document.hidden) {
        if (navigator.onLine) void perform(async () => { await exchange(account); });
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
  },[account,linked,busy,error,synced,version,syncError]);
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
    const a = document.createElement("a");
    a.download = (session.name || "moreganize") + "-" + new Date().toISOString().slice(0,10) + ".mgz";
    a.href = URL.createObjectURL(data); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),60_000);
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
    <div ref={box} className="box" role="dialog" aria-label="Account" onClick={e => e.stopPropagation()}>
      <div className="row spread"><h2>Moreganize account</h2><button className="btn plain" disabled={busy} onClick={close}>Close</button></div>
      {created&&<p className="registration-ok" aria-live="polite"><strong>✓ Account created</strong><br/>Username: <b>{created}</b>{!account&&<><br/>{busy?'Finishing setup…':'Sign in below to finish syncing this board.'}</>}</p>}
      {!account&&!created&&localStorage.getItem(nameKey)&&mode==='login'&&<p className="registration-ok">Signed out · <b>{localStorage.getItem(nameKey)}</b><br/>Your local board is still here. Sign in to resume sync.</p>}
      {account && <p className="label" role="status">{status}{last && account?.revision ? " · Last saved " + last : ""}</p>}
      {account && error && <p role="alert" className="hint problem">{error}</p>}
      {account ? <>
        <h3>{account.name ? `Signed in as ${account.name}` : "Portable board"}</h3>
        {linked&&<section className="next-device">
          <strong>{status==='Synced'?'Your board is synced.':'Wait for “Synced” before switching devices.'}</strong>
          <p>On your other device, open Moreganize and tap <b>Account → Sign in</b>. Enter <b>{account.name}</b> and your password. You won’t need the setup code again.</p>
          <p className="hint">After a full reload, sign in again to resume automatic sync.</p>
        </section>}
        <p>{linked ? null : account.revision ? `Your encrypted backup updates automatically on this ${locationLabel} while signed in. Wait for Saved on ${locationLabel} before closing.` : "Work saves in this browser. Export a new encrypted file to keep your changes or move them to another device."}</p>
        {syncError && <p role="alert" className="hint problem">Saved locally. {syncError}</p>}
        {linked && syncTime && <p className="hint">Last sync: {syncTime}</p>}
        {account.revision && !linked && <form className="sync-start" onSubmit={e => { e.preventDefault(); void connect(account,new FormData(e.currentTarget)); }}>
          <b>Sync across devices</b>
          <p>Send an encrypted copy of your board, files and imported school data to your private Cloudflare storage. On your other device choose Sign in with this username and password.</p>
          <p className="hint">First device only: use Moreganize Sync Setup on the owner’s Mac. Use Sign in, not Create account, on every other device.</p>
          <label>Private setup code<input className="field" name="setup" type="password" required autoComplete="off" placeholder="Paste setup code" /></label>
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
        {!account.revision && !localStorage.getItem(nameKey) && <form onSubmit={e => { e.preventDefault(); void attach(account,new FormData(e.currentTarget)); }}>
          <label>Sync this portable board as<input className="field" name="name" required pattern="[a-zA-Z0-9_\-]{3,40}" placeholder="Choose a username" /></label>
          <label>Confirm backup password<input className="field" name="password" type="password" required /></label>
          {setupField}
          <button className="btn" disabled={busy}>Create account & sync</button>
        </form>}
        {!account.revision && localStorage.getItem(nameKey) && <p>Sign out and sign back into your {locationLabel} account to save these merged changes there.</p>}
      </> : <>
        <div className="row">{(["create","login","file"] as const).map(m => {
          if ((m === "create" && localStorage.getItem(ownerKey))) return null;
          return <button key={m} disabled={busy} className={"btn" + (m === mode ? " on" : "")} onClick={() => { setMode(m); setError(""); }}>
            {m === "create" ? "Create account" : m === "login" ? "Sign in" : "Import file"}
          </button>;
        })}</div>
        <AccountForm key={mode} mode={mode} busy={busy} error={error} begin={begin}/>
      </>}
      {deviceOnly && <p className="hint">On iPad, use the same Home Screen app each time. Wait for Synced before switching devices.</p>}
      <p className="hint">The backup includes your work and files, not settings or API keys. Signing out stops backups but leaves your local board visible. Use a separate browser profile for each account.</p>
    </div>
  </div>;
  return { panel, status, signedOut:!account&&!!localStorage.getItem(nameKey), open: () => show(true) };
}
