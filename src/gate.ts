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
