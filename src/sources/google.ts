// The app's side of Google: signing in (in the browser, no server), and syncing on open and every few minutes.
import { useSyncExternalStore } from "react";
import { take } from "../agent.ts";
import { world } from "../world.ts";
import { settings, request, now, mergeIn, blobKeys, getBlob, putBlob } from "../store.ts";
import { SCOPES } from "./parse.ts";
import { syncSources, syncDrive, saveForHandIn, type Api, type Local } from "./sync.ts";

export type Status = { state: "off" | "out" | "syncing" | "ok" | "trouble"; text: string; problems: string[] };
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
export const prepare = () => { if (settings().googleClientId) void loadGis().catch(() => {}); };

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

/** Must be called straight from a tap: Google opens its own window to ask the user. */
export function connect(): void {
  const id = settings().googleClientId;
  if (!id) return set({ state: "off", text: "", problems: [] });
  if (!window.google?.accounts) { void loadGis().then(() => set({ state: "out", text: "Connect Google", problems: [] })).catch((e) => set({ state: "trouble", text: "Google", problems: [String(e.message ?? e)] })); return; }
  const client = window.google.accounts.oauth2.initTokenClient({
    client_id: id, scope: SCOPES.join(" "),
    callback: (r: { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }) => {
      if (!r.access_token) return set({ state: "trouble", text: "Google", problems: [r.error_description || r.error || "Google did not sign you in."] });
      localStorage.setItem("mg.google", JSON.stringify({ token: r.access_token, until: Date.now() + (Number(r.expires_in) || 3600) * 1000, scope: r.scope ?? "" }));
      void syncNow();
    },
    error_callback: (e: { message?: string; type?: string }) => set({ state: "trouble", text: "Google", problems: [e.type === "popup_failed_to_open" ? "The sign-in window was blocked. Allow pop-ups for this page and tap again." : e.message || "The sign-in was closed."] }),
  });
  client.requestAccessToken({ prompt: "" });
}
export function disconnect(): void { localStorage.removeItem("mg.google"); set({ state: settings().googleClientId ? "out" : "off", text: "Connect Google", problems: [] }); }

const local: Local = {
  log: () => now().log, mergeIn, blobKeys, getBlob, putBlob,
  memo: (k, v) => { if (v !== undefined) localStorage.setItem("mg." + k, v); return localStorage.getItem("mg." + k); },
};

let running = false;
export async function syncNow(): Promise<void> {
  if (running) return;
  const p = pass();
  if (!p) return set({ state: settings().googleClientId ? "out" : "off", text: "Connect Google", problems: [] });
  running = true;
  set({ ...status, state: "syncing", text: "Syncing…" });
  const problems: string[] = [];
  const missing = SCOPES.filter((s) => p.scope && !p.scope.split(" ").includes(s)).map((s) => s.split("/auth/")[1]);
  if (missing.length) problems.push("Not allowed at sign-in: " + missing.join(", ") + ". Connect again and tick every box.");
  try {
    let budget = 12; // at most this many new things per sync are shown to the AI for filing; the rest are filed on the device
    const got = await syncSources(api, world, { now: Date.now(), take: (n) => take(world, n, !!settings().key && budget-- > 0) });
    problems.push(...got.errors);
  } catch (e) { problems.push(e instanceof Error ? e.message : String(e)); }
  try { await syncDrive(api, local); } catch (e) { problems.push(e instanceof Error ? e.message : String(e)); }
  running = false;
  if (!pass() || problems.some((x) => /sign-in has run out/.test(x))) { localStorage.removeItem("mg.google"); return set({ state: "out", text: "Connect Google", problems }); }
  const at = new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  set({ state: problems.length ? "trouble" : "ok", text: "Synced " + at, problems });
}

export async function handIn(title: string, file: File): Promise<string> { return saveForHandIn(api, title, file, file.name); }

/** On open and every five minutes while open. Without a valid pass it only shows "Connect Google": signing in needs a tap. */
export function start(): void {
  if (!settings().googleClientId) return;
  void loadGis().catch(() => {});
  void syncNow();
  window.setInterval(() => void syncNow(), 5 * 60_000);
}
