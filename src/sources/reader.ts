// The third way in: a reader on the user's own Mac. It looks at Classroom and Gmail in a browser signed in to the
// school account, as the user would, and leaves what it read, sealed, where the app on any device can fetch it.
// The seal's key is in the code the user pastes here; where the sealed text lies, nobody without the code can read it.
import type { Bundle } from "./appsScript.ts";

/** What the reader leaves: the script's shapes, plus when it was read. */
export type Read = Bundle & { read?: number };
export const FILE = "moreganize.txt";

/** The code the reader hands over: where the sealed text lies, and the key that opens it. */
export function parseCode(code: string): { gist: string; key: string } | null {
  const m = code.trim().match(/^mg1\.([0-9a-f]{20,40})\.([A-Za-z0-9_-]{43})$/);
  return m ? { gist: m[1], key: m[2] } : null;
}
export const makeCode = (gist: string, key: string) => `mg1.${gist}.${key}`;
/** The one address the app asks. */
export const address = (code: string) => { const c = parseCode(code); return c ? "https://api.github.com/gists/" + c.gist : ""; };

const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const aes = (key: string) => crypto.subtle.importKey("raw", fromB64(key), "AES-GCM", false, ["encrypt", "decrypt"]);
export const newKey = () => toB64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function seal(key: string, what: Read): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(key), new TextEncoder().encode(JSON.stringify(what))));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return toB64(all);
}
/** Fails (throws) on a wrong key or on text that was altered on the way. */
export async function unseal(key: string, sealed: string): Promise<Read> {
  const all = fromB64(sealed.trim());
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, await aes(key), all.subarray(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

/** The sealed text out of what the address answers. */
export function sealedIn(answer: { files?: Record<string, { content?: string; truncated?: boolean }> }): string {
  const f = answer.files?.[FILE];
  if (!f?.content || f.truncated) throw new Error(f?.truncated ? "What the reader left is too large to fetch." : "The reader has not left anything yet.");
  return f.content;
}

/** How long ago, in plain words. */
export function ago(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 2 ? "just now" : m < 90 ? `${m} minutes ago` : m < 36 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
}
/** The reader runs every half hour while the Mac is awake: past this, what is here is called old. */
export const STALE = 26 * 3_600_000;
