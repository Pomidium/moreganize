import { useEffect, useState } from "react";
import type { Node } from "../kernel/log.ts";
import { handoff } from "./gate.ts";
import { prepare, connect, disconnect, syncNow, handIn, signedIn, useGoogle, way } from "./sources/google.ts";
import { scriptFor, MANIFEST, isScriptUrl } from "./sources/appsScript.ts";
import { parseCode } from "./sources/reader.ts";
import { firstMessage, codeIn, TOKEN, GET } from "./sources/grokbot.ts";
import type { Settings } from "./providers.ts";
declare const __PUBLISHED__: string; // where this copy of the app is on the web (vite.config.ts)

/** The small status in the top bar. */
export function GoogleStatus() {
  const g = useGoogle();
  if (g.state === "off") return null;
  if (g.state === "out") return <button className="btn" onClick={() => connect()}>Connect Google</button>;
  if (g.state === "syncing") return <span className="label sync"><span className="spin" /> Syncing</span>;
  return <button className="btn plain sync" title={g.problems.join("\n") || "Tap to sync now"} onClick={() => void syncNow()}>{g.text}{g.problems.length > 0 && <span className="count"> !</span>}</button>;
}

/** In Settings: the ways to reach Google, side by side. One is in use; the others stay ready. */
export function ConnectGoogle(props: { s: Settings; up(patch: Partial<Settings>): void }) {
  const g = useGoogle();
  const { s, up } = props;
  const chosen = way();
  const origin = location.origin;
  const [copied, setCopied] = useState("");
  useEffect(prepare, [s.googleClientId, chosen]);
  // the script's key is made up here, once, and written into the script that is copied
  useEffect(() => { if (chosen === "script" && !s.googleSecret) up({ googleSecret: Array.from(crypto.getRandomValues(new Uint8Array(18)), (n) => "abcdefghijklmnopqrstuvwxyz0123456789"[n % 36]).join("") }); }, [chosen, s.googleSecret]);
  const copy = (what: string, text: string) => { void navigator.clipboard.writeText(text).then(() => setCopied(what), () => setCopied("")); };
  const pick = (w: "script" | "cloud" | "reader" | "off", googleBot = false) => { up({ googleWay: w, googleBot }); window.setTimeout(() => void syncNow(), 50); };
  const byBot = chosen === "reader" && !!s.googleBot;
  // The Bot fetches its tool from where the app is on the web. Opened on this Mac, that is where the app is published.
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const tool = local ? (__PUBLISHED__ ? __PUBLISHED__ + "grokbot.mjs" : "") : new URL("grokbot.mjs", location.href.split(/[?#]/)[0]).href;
  // a whole code, however it was pasted, is kept clean and tried at once
  const code = (pasted: string) => { const c = codeIn(pasted); up({ googleReader: c }); if (parseCode(c) && c !== s.googleReader) window.setTimeout(() => void syncNow(), 50); };
  return (
    <section className="connect">
      <label><span className="label">Google: mail, Classroom, calendar</span></label>
      <div className="hint">Either way, moreganize only reads. It cannot send, reply, share or turn anything in.</div>
      <div className="ways">
        <button className={"btn" + (chosen === "script" ? " on" : "")} onClick={() => pick("script")}>Your own script</button>
        <button className={"btn" + (chosen === "cloud" ? " on" : "")} onClick={() => pick("cloud")}>Google Cloud ID</button>
        <button className={"btn" + (chosen === "reader" && !byBot ? " on" : "")} onClick={() => pick("reader")}>Reader on a Mac</button>
        <button className={"btn" + (byBot ? " on" : "")} onClick={() => pick("reader", true)}>Grok Bot</button>
        <button className={"btn" + (chosen === "off" ? " on" : "")} onClick={() => pick("off")}>Not connected</button>
      </div>

      {chosen === "script" && (
        <>
          <div className="hint">No Google Cloud and no payment details. You paste a small script into your own Google account; it reads your mail, Classroom and calendar and hands them to this app. (Drive backup and "put my file in my Drive" need the Google Cloud way.)</div>
          <ol>
            <li>Open <b>script.google.com</b> signed in with the account to connect. <b>New project</b>; name it <b>moreganize</b>.</li>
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
          <div className="hint">The fullest way: also keeps a backup in a "moreganize" folder in your Drive. It needs a Google Cloud project, which for some accounts asks for payment details; a parent or anyone else can make the client ID for you and add your address as a test user.</div>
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

      {byBot && (
        <>
          <div className="hint">A Bot named <b>moreganize</b> in Grok Bot. It has a computer of its own in the cloud: you sign it in to the school account once, and every day it reads Classroom (assignments, due dates) and your inbox list (sender, subject, first lines), and leaves that, sealed, for this app. It needs no Mac left on. It only brings things in: what you ask in this app is still answered by your AI key. You can talk to the Bot itself in Grok Bot. It reads; it is told never to send, turn in or open a mail.</div>
          <ol>
            <li>Open Grok Bot (<a href={GET} target="_blank" rel="noreferrer">get it here</a> if you do not have it), choose <b>New Bot</b>, and name it <b>moreganize</b>.</li>
            <li><button className="btn" disabled={!tool} onClick={() => copy("bot", firstMessage(tool, Intl.DateTimeFormat().resolvedOptions().timeZone))}>{copied === "bot" ? "Copied ✓" : "Copy its first message"}</button> {copied === "bot" ? <b>Now paste it into the Bot's chat and send it.</b> : "then paste it into the Bot's chat and send it."} {!tool && <span className="problem">This copy of the app has never been put online, and the Bot fetches its tool from there: double-click Publish moreganize first.</span>}</li>
            <li>The Bot asks you for two things, one at a time. A <b>GitHub token</b>: it gives you a link (<a href={TOKEN} target="_blank" rel="noreferrer">this one</a>) to a form already filled in; press <b>Generate token</b> at the bottom and give the Bot what it shows. Then <b>signing in</b> to your <b>school</b> account on the Bot's computer, when it hands it to you.</li>
            <li>It reads once (a few minutes) and gives you a <b>code</b>. Paste it below, here and on every device: it syncs as soon as it is whole.</li>
          </ol>
          <input className="field" value={s.googleReader ?? ""} onChange={(e) => code(e.target.value)} placeholder="mg1.…" autoCapitalize="none" autoCorrect="off" aria-label="bot code" />
          {!!s.googleReader && !parseCode(s.googleReader) && <div className="hint problem">That is not a whole code: it starts with mg1. and has two more parts.</div>}
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" disabled={!parseCode(s.googleReader ?? "")} onClick={() => void syncNow()}>Check and sync</button>
            <span className="hint" style={{ margin: 0 }}>{g.state === "ok" || g.state === "trouble" || g.state === "syncing" ? g.text : ""}</span>
          </div>
          <div className="hint">The code opens what the Bot left: keep it to yourself. This device gets what the Bot last read, once a day; ask the Bot in Grok Bot to check now when you want it sooner.</div>
        </>
      )}

      {chosen === "reader" && !byBot && (
        <>
          <div className="hint">For a school that allows neither of the other ways. A small reader on your own Mac looks at Classroom and your inbox in a browser signed in to the school account, every half hour while the Mac is awake, and leaves what it read, sealed, for this app. Your login stays on the Mac. It reads assignments and their due dates, and each mail's sender, subject and first lines; not the calendar.</div>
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
      {chosen !== "off" && chosen !== "reader" && <div className="hint">If Classroom or Gmail is refused on a school account, the school's admin has to allow it; nothing in moreganize can change that. The other way may still work.</div>}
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
