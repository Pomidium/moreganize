import { useEffect, useState } from "react";
import type { Node } from "../kernel/log.ts";
import { handoff } from "./gate.ts";
import { prepare, connect, disconnect, syncNow, handIn, signedIn, useGoogle } from "./sources/google.ts";

/** The small status in the top bar. */
export function GoogleStatus() {
  const g = useGoogle();
  if (g.state === "off") return null;
  if (g.state === "out") return <button className="btn" onClick={() => connect()}>Connect Google</button>;
  if (g.state === "syncing") return <span className="label sync"><span className="spin" /> Syncing</span>;
  return <button className="btn plain sync" title={g.problems.join("\n") || "Tap to sync now"} onClick={() => void syncNow()}>{g.text}{g.problems.length > 0 && <span className="count"> !</span>}</button>;
}

/** In Settings: what only the user can do (make the client ID), in order, and the state of the connection. */
export function ConnectGoogle(props: { clientId: string; onClientId(v: string): void }) {
  const g = useGoogle();
  const origin = location.origin;
  useEffect(prepare, [props.clientId]);
  return (
    <section className="connect">
      <label><span className="label">Google: mail, Classroom, Calendar, Drive</span></label>
      <div className="hint">moreganize only reads your mail, Classroom and calendar, and keeps its own files in a "moreganize" folder in your Drive. It cannot send, reply, share or turn anything in.</div>
      <details open={!props.clientId}>
        <summary className="label">How to get a client ID (once, about ten minutes)</summary>
        <ol>
          <li>Open <b>console.cloud.google.com</b>, signed in with the account you want to connect. Make a new project called <b>moreganize</b>.</li>
          <li>In <b>APIs &amp; Services → Library</b>, find and enable four: <b>Gmail API</b>, <b>Google Classroom API</b>, <b>Google Drive API</b>, <b>Google Calendar API</b>.</li>
          <li>In <b>Google Auth Platform</b> (also called the OAuth consent screen): app name <b>moreganize</b>, your own email for support and contact, audience <b>External</b>. Under <b>Audience → Test users</b>, add your own address.</li>
          <li>In <b>Clients → Create client</b>: type <b>Web application</b>. Under <b>Authorised JavaScript origins</b> add exactly: <code>{origin}</code></li>
          <li>Copy the <b>Client ID</b> it shows (it ends in <code>.apps.googleusercontent.com</code>) and paste it below. Then tap Connect.</li>
        </ol>
        <div className="hint">If Classroom or Gmail answers "refused" on a school account, the school's admin has to allow the app; nothing in moreganize can change that.</div>
      </details>
      <input className="field" value={props.clientId} onChange={(e) => props.onClientId(e.target.value.trim())} placeholder="client ID" autoCapitalize="none" autoCorrect="off" />
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn" disabled={!props.clientId} onClick={() => connect()}>{signedIn() ? "Connect again" : "Connect"}</button>
        {signedIn() && <button className="btn" onClick={() => void syncNow()}>Sync now</button>}
        {signedIn() && <button className="btn plain" onClick={disconnect}>Disconnect</button>}
        <span className="hint" style={{ margin: 0 }}>{g.state === "ok" || g.state === "trouble" || g.state === "syncing" ? g.text : ""}</span>
      </div>
      {g.problems.map((p, i) => <div className="hint problem" key={i}>{p}</div>)}
      <div className="hint">Google signs a browser app in for an hour at a time. moreganize renews it on your next tap: Google's window may flash open and close.</div>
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
      {!signedIn() && !saved && <div className="hint">Connect Google to save a file to your Drive first, or go straight to the assignment.</div>}
      {note && <div className="hint problem">{note}</div>}
      <div style={{ marginTop: 8 }}>
        <button className="btn go" onClick={(e) => { if (!handoff(e.isTrusted, props.node.meta.link)) setNote("This only opens from your own tap, and only to Classroom."); }}>{saved ? "2 · " : ""}Open in Classroom to turn in</button>
      </div>
      <div className="hint">moreganize never turns work in. You press Turn in.</div>
    </section>
  );
}
