// Every request the app makes goes through here. (A test fails if `fetch(` appears anywhere else in src.)
import { classify, gate, type Effect } from "../kernel/rules.ts";

class Refused extends Error {
  effect: Effect;
  constructor(effect: Effect, what: string) {
    super(`moreganize does not do this: ${what} (${effect === "work" ? "that is your work to do" : "it would reach someone else or somewhere unknown"})`);
    this.effect = effect;
  }
}

/** `modelHost` is the host of the AI provider the user chose; `tapped` is set only by a tap handler. */
export async function request(modelHost: string, url: string, init: RequestInit = {}, script = ""): Promise<Response> {
  const method = init.method ?? "GET";
  const effect = classify(method, url, modelHost, script);
  if (gate(effect, false) !== "allow") throw new Refused(effect, method + " " + url.split("?")[0]);
  return fetch(url, init);
}

/** Handing in: the app only opens the assignment's own page, and only from the user's tap. Pressing Turn in is theirs. */
export function handoff(tapped: boolean, link: string): boolean {
  let host = "";
  try { host = new URL(link).host; } catch { return false; }
  if (host !== "classroom.google.com" || gate("handoff", tapped) !== "allow") return false;
  window.open(link, "_blank", "noopener");
  return true;
}

// The embedding worker may read just this bundled asset, never a URL supplied
// by a document or provider. Do not follow redirects or send credentials.
export async function localWeights(): Promise<Uint8Array> {
  const url = new URL('../assets/minilm/model.onnx', import.meta.url);
  if (url.origin !== self.location.origin) throw Error('Local model only');
  const response = await fetch(url, { mode:'same-origin', redirect:'error', credentials:'omit' });
  if (!response.ok) throw Error('Local model unavailable');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if (Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('') !== 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1') throw Error('Unexpected model data');
  return bytes;
}

export class LauncherUnavailable extends Error {}

// Read the same entry point a new tab gets, not the worker's offline version.
export const localPreview=typeof location!=='undefined' && ['localhost','127.0.0.1'].includes(location.hostname);
export async function localRelease(){
  if(!localPreview)throw Error('Local preview only');
  const response=await fetch('/index.html',{mode:'same-origin',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
  const id=response.ok && (await response.text()).match(/data-release="([a-f0-9]{12})"/)?.[1];
  if(!id)throw Error('Local release unavailable');
  return id;
}

/** Mac-only account store: never forward account data to a remote host or redirect. */
export async function accountRequest(name: string, save?: { revision: string; proof: string; data: Blob }) {
  if (location.hostname !== 'localhost' || location.protocol !== 'http:') throw Error('Open the Mac app to use Mac accounts.');
  const response = await fetch('/__moreganize/account', { method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
    headers: { 'x-moreganize':'account', 'x-account':name, ...(save ? {'x-revision':save.revision,'x-write':save.proof} : {}) },
    body:save?.data, signal:AbortSignal.timeout(90_000) }).catch(() => {
      throw new LauncherUnavailable('The Mac launcher is not responding. Keep this tab open and double-click Open moreganize.command.');
    });
  if (!response.headers.has('X-Moreganize-Accounts')) throw Error('This launcher needs updating. Double-click Open moreganize.command again, then retry here.');
  if (response.status === 507) throw Error('Your Mac is out of disk space. Free up space and retry.');
  return response;
}

// Only the sync service accepts board ciphertext. Never follow redirects with account headers.
export class MissingBoard extends Error {}
const boardService = 'https://moreganize-board-sync-81b9.pomidium-apps-81b9.workers.dev';
export async function boardRequest(token: string, path: string, body?: Blob, nameId?: string) {
  if (!/^\/(header|create|delete-account|changes\?after=\d+|(?:change|block)\/[a-f0-9]{64})$/.test(path)) throw Error('Unknown sync request.');
  const r = await fetch(boardService + path, {method: body ? 'POST' : 'GET', body,
    headers: {Authorization:'Bearer ' + token, ...(nameId ? {'X-Board-Name':nameId} : {})},
    credentials:'omit', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(60_000)});
  if (r.status === 404 && path === '/header') throw new MissingBoard('No matching cloud account. Check the username and password, or enable sync on your first device.');
  if(path==='/create' && r.status===429) throw Error('All three accounts are taken. Sign in if you already have one, or skip this step to work on this device.');
  if(path==='/create' && r.status===409) throw Error('That username is taken. Choose another name or sign in.');
  if(r.status===426) throw Error('Close Moreganize and reopen it to get the latest version.');
  if (!r.ok) throw Error('Couldn’t sync right now. Your work is still on this device. Try again later.');
  return r;
}
