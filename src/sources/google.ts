// The app's side of Google: signing in (in the browser, no server), and syncing on open and every few minutes.
import { useSyncExternalStore } from "react";
import type { Node } from "../../kernel/log.ts";
import { take } from "../agent.ts";
import { world } from "../world.ts";
import { commit, settings, request, now, whenFiled } from "../store.ts";
import { SCOPES } from "./parse.ts";
import { syncSources, saveForHandIn, type Api } from "./sync.ts";
import { bundleApi, isScriptUrl, type Bundle } from "./appsScript.ts";
import { selectedWay, pairing, reconcile, validate, deliveryReport, type DeliveryReport, type Delivery } from "./composio.ts";
import { parseCode, address, unseal, sealedIn, ago, STALE } from "./reader.ts";

export const way = () => selectedWay(settings());

export type Status = { state: "off" | "out" | "syncing" | "ok" | "trouble"; text: string; problems: string[]; schedule?: string; report?: DeliveryReport };
let status: Status = { state: "off", text: "", problems: [] };
const listeners = new Set<() => void>();
const set = (s: Status) => { status = s; for (const l of listeners) l(); };
export const useGoogle = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => status);

type TokenClient = { requestAccessToken(o?: { prompt?: string }): void };
type Gis = { accounts: { oauth2: { initTokenClient(o: object): TokenClient } } };
declare global { interface Window { google?: Gis } }

// Google's sign-in script comes from Google: it is the one thing the page loads from elsewhere, and only once a client ID is set.
let gis: Promise<void> | null = null;
function loadGis(): Promise<void> {
  gis ??= new Promise((ok, fail) => {
    if (window.google?.accounts) return ok();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = () => ok(); s.onerror = () => { gis = null; fail(new Error("Google's sign-in could not be loaded.")); };
    document.head.appendChild(s);
  });
  return gis;
}

/** Fetch the sign-in script ahead of the tap, so the tap itself can open Google's window. */
export const prepare = () => { if (way() === "cloud" && settings().googleClientId) void loadGis().catch(() => {}); };

// Google gives a browser-only app a pass that lasts about an hour. It is kept on this device until then.
type Pass = { token: string; until: number; scope: string };
const pass = (): Pass | null => {
  try { const p = JSON.parse(localStorage.getItem("mg.google") ?? "null") as Pass | null; return p && p.until > Date.now() + 30_000 ? p : null; } catch { return null; }
};
export const signedIn = () => !!pass();

const api: Api = (url, init = {}) => {
  const p = pass();
  if (!p) return Promise.reject(new Error("Connect Google first."));
  return request(url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: "Bearer " + p.token } });
};

/** Must be called straight from a tap: Google opens its own window to ask the user. `quiet` is a renewal: no questions if already allowed. */
export function connect(quiet = false): void {
  const id = settings().googleClientId;
  if (!id) return set({ state: "off", text: "", problems: [] });
  if (!window.google?.accounts) { void loadGis().then(() => set({ state: "out", text: "Connect Google", problems: [] })).catch((e) => set({ state: "trouble", text: "Google", problems: [String(e.message ?? e)] })); return; }
  if (quiet) lastQuiet = Date.now();
  const hint = localStorage.getItem("mg.google.who") ?? "";
  const client = window.google.accounts.oauth2.initTokenClient({
    client_id: id, scope: SCOPES.join(" "), ...(quiet && hint ? { login_hint: hint } : {}),
    callback: (r: { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }) => {
      if (!r.access_token) return set({ state: quiet ? "out" : "trouble", text: quiet ? "Connect Google" : "Google", problems: quiet ? [] : [r.error_description || r.error || "Google did not sign you in."] });
      localStorage.setItem("mg.google", JSON.stringify({ token: r.access_token, until: Date.now() + (Number(r.expires_in) || 3600) * 1000, scope: r.scope ?? "" }));
      localStorage.setItem("mg.google.was", "1");
      void remember();
      void syncNow();
    },
    error_callback: (e: { message?: string; type?: string }) => set(quiet ? { state: "out", text: "Connect Google", problems: [] }
      : { state: "trouble", text: "Google", problems: [e.type === "popup_failed_to_open" ? "The sign-in window was blocked. Allow pop-ups for this page and tap again." : e.message || "The sign-in was closed."] }),
  });
  client.requestAccessToken({ prompt: "" });
}

// Which account, so a renewal can go straight to it. (Reading the Gmail profile is a read.)
async function remember() {
  try { const r = await api("https://gmail.googleapis.com/gmail/v1/users/me/profile"); if (r.ok) { const who = (await r.json()).emailAddress; if (who) localStorage.setItem("mg.google.who", who); } } catch { /* not known: the renewal asks which account */ }
}

// Google gives an app with no server a pass for an hour and no way to renew it unseen: a renewal has to start from a
// tap. So the first tap anywhere after the pass has run out (or is about to) renews it; Google's window opens and,
// having been allowed before, closes by itself. If that fails it is not tried again for ten minutes.
let lastQuiet = 0;
function renewOnTap() {
  if (way() !== "cloud" || !settings().googleClientId || localStorage.getItem("mg.google.was") !== "1" || !window.google?.accounts) return;
  let left = 0;
  try { left = (JSON.parse(localStorage.getItem("mg.google") ?? "null")?.until ?? 0) - Date.now(); } catch { /* treated as run out */ }
  if (left > 5 * 60_000 || Date.now() - lastQuiet < 10 * 60_000) return;
  connect(true);
}
export function disconnect(): void { localStorage.removeItem("mg.google"); localStorage.removeItem("mg.google.was"); localStorage.removeItem("mg.google.who"); set({ state: settings().googleClientId ? "out" : "off", text: "Connect Google", problems: [] }); }


let running = false;
// The background review sees the whole import. Avoid a full local pass per item.
async function intake(n: Node, useAI: boolean) {
  if (useAI&&settings().autoFileAI) return take(world,n,true);
  world.commit("source", [{op:"add",node:n}, {op:"tag",node:n.id,tag:"kind/"+n.kind},
    {op:"set",node:n.id,field:"added",value:String(world.clock())}]);
}
/** Through the user's own Apps Script: one question, one answer with everything, then the same sync as the other way. */
async function syncByScript(): Promise<void> {
  const s = settings(), url = (s.googleScript ?? "").split("?")[0];
  if (!isScriptUrl(url)) return set({ state: "off", text: "", problems: [] });
  running = true;
  set({ ...status, state: "syncing", text: "Syncing…" });
  const problems: string[] = [];
  try {
    const have = [...now().state.nodes.keys()].filter((id) => id.startsWith("gmail:")).slice(-60).map((id) => id.slice(6)).join(",");
    const r = await request(`${url}?key=${encodeURIComponent(s.googleSecret ?? "")}&have=${encodeURIComponent(have)}`);
    const text = await r.text();
    let b: Bundle;
    try { b = JSON.parse(text); } catch { throw new Error(r.ok ? "The script did not answer as expected. Check that it was deployed as a web app with access set to Anyone, and that you allowed it." : `The script answered ${r.status}.`); }
    if (b.error) throw new Error(b.error === "wrong key" ? "The script has a different key. Copy the script from here again, paste it over the old one, and deploy a new version." : b.error);
    for (const [part, why] of Object.entries(b.errors ?? {})) problems.push(`${part}: ${/not enabled|disabled|permission|denied|403/i.test(why) ? "Google refused. On a school account this usually means the school's admin has not allowed it. " : ""}${why.slice(0, 200)}`);
    let budget = 12;
    const got = await syncSources(bundleApi(b), world, { now: Date.now(), take: (n) => intake(n, !!settings().key && budget-- > 0) });
    problems.push(...got.errors);
    await whenFiled();
  } catch (e) { problems.push(e instanceof Error ? (/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? "The script could not be reached. Check the address, and that access is set to Anyone (some schools do not allow that)." : e.message) : String(e)); }
  running = false;
  const at = new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  set({ state: problems.length ? "trouble" : "ok", text: "Synced " + at, problems });
}

/** Through the reader on the user's Mac: fetch what it last left, open it with the key in the code, then the same sync. */
async function syncByReader(): Promise<void> {
  const code = parseCode(settings().googleReader ?? "");
  if (!code) return set({ state: "off", text: "", problems: [] });
  running = true;
  set({ ...status, state: "syncing", text: "Syncing…" });
  const problems: string[] = [];
  let read = 0;
  try {
    const r = await request(address(settings().googleReader ?? ""));
    if (!r.ok) throw new Error(r.status === 404 ? "The reader: nothing is at that code's address. Run Connect school account on the Mac again and paste the new code." : `The reader: its address answered ${r.status}.`);
    let b;
    try { b = await unseal(code.key, sealedIn(await r.json())); } catch (e) { throw new Error("The reader: " + (e instanceof Error && /reader/.test(e.message) ? e.message : "what it left does not open with this code. Paste the code again, whole.")); }
    read = b.read ?? 0;
    if (b.error) throw new Error("The reader: " + b.error);
    for (const [part, why] of Object.entries(b.errors ?? {})) problems.push(`${part}: ${why.slice(0, 200)}`);
    if (read && Date.now() - read > STALE) problems.push(`The reader on your Mac last ran ${ago(Date.now() - read)}. It runs while the Mac is awake.`);
    let budget = 12;
    const got = await syncSources(bundleApi(b), world, { now: Date.now(), take: (n) => intake(n, !!settings().key && budget-- > 0) });
    problems.push(...got.errors);
    await whenFiled();
  } catch (e) { problems.push(e instanceof Error ? (/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? "The reader: what it left could not be fetched. Check the network." : e.message) : String(e)); }
  running = false;
  set({ state: problems.length ? "trouble" : "ok", text: read ? "Read " + ago(Date.now() - read) : "Synced", problems });
}

export function resetStatus() {set({state:"off",text:"",problems:[]});}
async function syncComposio() {
  const code=settings().composioCode, pair=pairing(code);
  if(!pair) return resetStatus();
  const current=()=>way()==="composio" && settings().composioCode===code;
  running=true;
  set({state:"syncing",text:"Checking Composio…",problems:[]});
  try {
    // The device's cursor is committed alongside the imported items, never ahead of them.
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code));
    const field="school:"+Array.from(new Uint8Array(hash).slice(0,12)).join("-");
    const after=Number(now().state.fields.get("app")?.get(field)??0);
    const r=await request(`${pair.url}?after=${after}`,{headers:{Authorization:"Bearer "+pair.key},cache:"no-store",redirect:"error",credentials:"omit",signal:AbortSignal.timeout(30000)});
    if(!r.ok) throw Error(r.status===401?"Pairing refused. Check the code from your Mac.":`Cloud connector answered ${r.status}.`);
    const d:Delivery=await r.json();
    if(!current()) return;
    const problems=validate(d,after);
    const ops=reconcile(now().state,d.items,Date.now());
    const delivery=deliveryReport(now().state,d,field);
    if(d.next!==after) commit("source",[...ops,...delivery.ops,{op:"set",node:"app",field,value:String(d.next)}]);
    const pending=d.classroom.pending || d.gmail.pending;
    const schedule=`Classroom every ${d.classroom.minutes} min · Gmail every ${d.gmail.minutes} min${d.collector==="mac"?" · while your Mac is awake":""}`;
    const checked=Math.min(d.classroom.checked,d.gmail.checked);
    const text=problems.length?"Check Composio":d.more?"Importing older items…":pending?"More history pending":"Checked "+ago(Date.now()-checked);
    set({state:problems.length?"trouble":"ok",text,problems,schedule,report:delivery.report});
    if(d.more) window.setTimeout(()=>{if(current()) void syncNow();},4000);
  } catch(e) {
    if(current()) set({state:"trouble",text:"Check Composio",problems:[e instanceof Error?e.message:"Could not reach the school connector."]});
  } finally {running=false;}
}

export async function syncNow(): Promise<void> {
  if (running) return;
  if (way() === "composio") return syncComposio();
  if (way() === "script") return syncByScript();
  if (way() === "reader") return syncByReader();
  if (way() === "off") return set({ state: "off", text: "", problems: [] });
  const p = pass();
  if (!p) return set({ state: settings().googleClientId ? "out" : "off", text: "Connect Google", problems: [] });
  running = true;
  set({ ...status, state: "syncing", text: "Syncing…" });
  const problems: string[] = [];
  const missing = SCOPES.filter((s) => p.scope && !p.scope.split(" ").includes(s)).map((s) => s.split("/auth/")[1]);
  if (missing.length) problems.push("Not allowed at sign-in: " + missing.join(", ") + ". Connect again and tick every box.");
  try {
    let budget = 12; // at most this many new things per sync are shown to the AI for filing; the rest are filed on the device
    const got = await syncSources(api, world, { now: Date.now(), take: (n) => intake(n, !!settings().key && budget-- > 0) });
    problems.push(...got.errors);
    await whenFiled();
  } catch (e) { problems.push(e instanceof Error ? e.message : String(e)); }
  running = false;
  if (!pass() || problems.some((x) => /sign-in has run out/.test(x))) { localStorage.removeItem("mg.google"); return set({ state: "out", text: "Connect Google", problems }); }
  const at = new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  set({ state: problems.length ? "trouble" : "ok", text: "Synced " + at, problems });
}

export async function handIn(title: string, file: File): Promise<string> { return saveForHandIn(api, title, file, file.name); }

/** On open and every five minutes while open. Without a valid pass it only shows "Connect Google": signing in needs a tap. */
export function start(): void {
  document.addEventListener("pointerup", renewOnTap, true);
  // iPad can suspend background timers. Recheck school status on return,
  // without making a second request on every quick app switch.
  let hiddenAt=0;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){hiddenAt=Date.now();return;}
    if(hiddenAt&&Date.now()-hiddenAt>=5*60_000&&way()==='composio')void syncNow();
    hiddenAt=0;
  });
  window.setInterval(() => { if (way() !== "off") void syncNow(); }, 5 * 60_000);
  if (way() === "composio" || way() === "script" || way() === "reader") { void syncNow(); return; }
  if (way() === "off" || !settings().googleClientId) return;
  void loadGis().catch(() => {});
  void syncNow();
}
