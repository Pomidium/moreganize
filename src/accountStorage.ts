import { createStore, get, update } from "idb-keyval";
import { accountRequest } from "./gate.ts";

const mac = location.hostname === "localhost" && location.protocol === "http:";
export const locationLabel = mac ? "Mac" : "device";
export const deviceOnly = !mac;
type Copy = { revision: string; data: ArrayBuffer };
const copies = createStore("moreganize-accounts-v1", "encrypted");
const conflict = (version: string) => Error(version === "new" ? "Username already taken. Sign in or choose another name." : "Another window saved changes. Sign out and sign in again to merge before saving.");

export async function readAccount(name: string) {
  if (!mac) {
    const copy = await get<Copy>(name,copies);
    if (!copy) return null;
    return { revision: copy.revision, data: new Blob([copy.data]) };
  }
  const r = await accountRequest(name);
  if (r.status === 404) return null;
  const revision = r.headers.get("X-Revision");
  if (!r.ok || !revision) throw Error("Reopen Moreganize with the Mac launcher.");
  return { revision, data: await r.blob() };
}

export async function writeAccount(name: string, previous: string, proof: string, data: Blob) {
  if (!mac) {
    // A separate encrypted copy. Safari can evict site data: also offer a Files export.
    const next = { revision: crypto.randomUUID(), data: await data.arrayBuffer() };
    await update<Copy>(name,old => {
      if ((old?.revision ?? "new") !== previous) throw conflict(previous);
      return next;
    },copies);
    return next.revision;
  }
  const r = await accountRequest(name, { data, revision: previous, proof });
  if (r.status === 409) throw conflict(previous);
  if (r.status === 413) throw Error("This board exceeds the 256 MB Mac account limit. Export an encrypted copy instead.");
  const revision = r.headers.get("X-Revision");
  if (!r.ok || !revision) throw Error(`The Mac couldn't write the backup (${r.status}). Keep this tab open and try again.`);
  return revision;
}
