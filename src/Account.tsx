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
const problem = (e: unknown) => e instanceof Error ? e.message : String(e);
const identity = (v: Vault) => Array.from(v.salt).join("-");
function checkOwner(vault: Vault) {
  const owner = localStorage.getItem(ownerKey);
  if (owner && owner !== identity(vault)) throw Error("This browser is linked to another board. Use a different browser profile to keep them separate.");
}
async function save(account: Session, data: Blob) {
  checkOwner(account.vault);
  account.revision = await writeAccount(account.name, account.revision, account.vault.proof, data);
}

const setupField = <label>Private setup code<input className="field" name="setup" type="password" required pattern=".*\S.*" autoComplete="off" placeholder="From Moreganize Sync Setup on your Mac" /></label>;

export function useAccount() {
  const { version } = useStore();
  const [visible, show] = useState(false);
  const [account, setAccount] = useState<Session>();
  const [mode, setMode] = useState<"create" | "login" | "file">(() => localStorage.getItem(ownerKey) ? localStorage.getItem(nameKey) ? "login" : "file" : "create");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(-1);
  const [linked, setLinked] = useState(false);
  const [synced, setSynced] = useState(-1);
  const [syncError, setSyncError] = useState("");
  const [syncTime,setSyncTime] = useState("");
  const [last, setLast] = useState("");
  const running = useRef(false);
  const close = () => { if (!busy) show(false); };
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
    <div className="box" role="dialog" aria-label="Account" onClick={e => e.stopPropagation()}>
      <div className="row spread"><h2>Moreganize account</h2><button className="btn plain" disabled={busy} onClick={close}>Close</button></div>
      <p className="label" role="status">{status}{last && account?.revision ? " · Last saved " + last : ""}</p>
      {error && <p role="alert" className="hint problem">{error}</p>}
      {account ? <>
        <h3>{account.name || "Portable board"}</h3>
        <p>{linked ? "Changes sync automatically while signed in. Keep the app open until it says Synced." : account.revision ? `Your encrypted backup updates automatically on this ${locationLabel} while signed in. Wait for Saved on ${locationLabel} before closing.` : "Work saves in this browser. Export a new encrypted file to keep your changes or move them to another device."}</p>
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
            setAccount(undefined); setLast(""); setSaved(-1); setError(""); setMode(localStorage.getItem(nameKey) ? "login" : "file");
          }}>Sign out</button>
        </div>
        {!account.revision && !localStorage.getItem(nameKey) && <form onSubmit={e => { e.preventDefault(); void attach(account,new FormData(e.currentTarget)); }}>
          <label>Sync this portable board as<input className="field" name="name" required pattern="[a-zA-Z0-9_\-]{3,40}" placeholder="Choose a username" /></label>
          <label>Confirm backup password<input className="field" name="password" type="password" required /></label>
          {setupField}
          <button className="btn" disabled={busy}>Create cloud account</button>
        </form>}
        {!account.revision && localStorage.getItem(nameKey) && <p>Sign out and sign back into your {locationLabel} account to save these merged changes there.</p>}
      </> : <>
        <div className="row">{(["create","login","file"] as const).map(m => {
          if ((m === "create" && localStorage.getItem(ownerKey))) return null;
          return <button key={m} disabled={busy} className={"btn" + (m === mode ? " on" : "")} onClick={() => { setMode(m); setError(""); }}>
            {m === "create" ? "Create account" : m === "login" ? "Sign in" : "Import file"}
          </button>;
        })}</div>
        <form key={mode} onSubmit={e => { e.preventDefault(); void begin(new FormData(e.currentTarget)); }}>
          <p>{mode === "create" ? "Create an encrypted cloud account. This board and its files will sync across devices. Already registered? Choose Sign in." : mode === "login" ? "Sign in to your cloud account or open a legacy backup. With sync enabled, this browser’s work merges with your encrypted board on all devices. Use a fresh browser profile for a separate board." : "Import an encrypted .mgz copy. It merges into this browser’s board; the original file won’t change."}</p>
          {mode === "file" ? <input type="file" name="file" aria-label="Account file" required /> : <label>Username<input className="field" name="name" required defaultValue={localStorage.getItem(nameKey) || ""} pattern="[a-zA-Z0-9_\-]{3,40}" title="3–40 letters, numbers, underscores or hyphens" autoCapitalize="none" autoComplete="username" /></label>}
          <label>Password<input className="field" name="password" type="password" required minLength={10} autoComplete={mode === "create" ? "new-password" : "current-password"} placeholder="At least 10 characters" /></label>
          {mode === "create" && <><label>Confirm password<input className="field" name="repeat" type="password" autoComplete="new-password" required /></label>{setupField}
          <p>Keep your password safe. Lost passwords cannot be recovered.</p></>}
          <button className="btn go" disabled={busy}>{mode === "create" ? "Create cloud account" : mode === "login" ? "Sign in & merge" : "Import & merge"}</button>
        </form>
      </>}
      {deviceOnly && <p className="hint">On iPad, use the same Home Screen app each time. Wait for Synced before switching devices.</p>}
      <p className="hint">The backup includes your work and files, not settings or API keys. Signing out stops backups but leaves your local board visible. Use a separate browser profile for each account.</p>
    </div>
  </div>;
  return { panel, status, open: () => show(true) };
}
