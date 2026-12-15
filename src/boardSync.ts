import {unseen} from '../kernel/rows.ts';
import { get, set } from 'idb-keyval';
import { gzipSync, gunzipSync } from 'fflate';
import type { Event } from '../kernel/log.ts';
import { ensureSaved, blobKeys, getBlob, putBlob, now, receiveEvents } from './store.ts';
import { boardRequest } from './gate.ts';
import { encryptBlock, decryptBlock, seal, unlock, type Vault } from './vault.ts';

export type Link = { token: string; vault: Vault };
type Index = { after: number; events: Set<string>; files: Set<string>; sent: Set<string> };
type Attachment = { id: string; name?: string; type: string; parts: string[] };
type Delta = { events: Event[]; files: Attachment[] };
const encoder = new TextEncoder(), decoder = new TextDecoder();
const chunk = 768 * 1024;

export async function register(link: Link & {name:string}) {
  // A header recovers the original salt and capabilities, not the database itself.
  const digest=await crypto.subtle.digest('SHA-256',encoder.encode('moreganize/name/v1/'+link.name.trim().toLowerCase()));
  const nameId=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  await boardRequest(link.token,'/create',await seal(link.vault,new Blob()),nameId);
}
export async function fromCloud(token: string,password: string) {
  const r = await boardRequest(token,'/header');
  return (await unlock(await r.blob(),password)).vault;
}
async function send(link: Link, data: Uint8Array<ArrayBuffer>, change=false) {
  const block = await encryptBlock(link.vault,data);
  await boardRequest(link.token,(change ? '/change/' : '/block/')+block.name,block.data);
  return block.name;
}
async function receive(link: Link,name: string) {
  const r = await boardRequest(link.token,'/block/'+name);
  return decryptBlock(link.vault,name,await r.arrayBuffer());
}
async function upload(link: Link, blob: Blob) {
  const parts: string[] = [];
  for (let i=0;i<blob.size;i+=chunk) parts.push(await send(link,new Uint8Array(await blob.slice(i,i+chunk).arrayBuffer())));
  return parts;
}
async function download(link: Link,parts: string[]) {
  const data: Uint8Array<ArrayBuffer>[] = [];
  for (const part of parts) data.push(await receive(link,part));
  return new Blob(data);
}

/** Append-only batches: a device never replaces another device's latest snapshot.
 * Publish the manifest last. An interrupted transfer cannot expose a half-written board. */
export async function syncBoard(link: Link) {
  const key = 'mg.changes.v1.' + Array.from(link.vault.salt).join('-');
  const index: Index = await get<Index>(key) ?? {after:0,events:new Set(),files:new Set(),sent:new Set()};
  let localFiles: Set<string> | undefined;
  const knownFiles = async () => localFiles ??= new Set((await blobKeys()).filter(id=>!id.startsWith('ink:')));
  let pulled = 0;
  for (;;) {
    const page: {seq:number;name:string}[] = await (await boardRequest(link.token,'/changes?after='+index.after)).json();
    for (const {seq,name} of page) {
      if (!index.sent.delete(name)) {
        const parts: string[] = JSON.parse(decoder.decode(await receive(link,name)));
        const compressed = await download(link,parts);
        const delta: Delta = JSON.parse(decoder.decode(gunzipSync(new Uint8Array(await compressed.arrayBuffer()))));
        for (const f of delta.files) {
          const here = await knownFiles();
          if (!here.has(f.id)) {
            const body = await download(link,f.parts);
            await putBlob(f.id,f.name ? new File([body],f.name,{type:f.type}) : body.slice(0,body.size,f.type));
            here.add(f.id); pulled++;
          }
          index.files.add(f.id);
        }
        pulled += await receiveEvents(delta.events);
        for (const e of delta.events) index.events.add(e.id);
      }
      index.after = seq;
    }
    if (page.length) await set(key,index);
    if (page.length < 128) break;
  }
  // Pulling may take time. Flush before freezing the outgoing events, then
  // re-read the file list: an image may have been pasted during the pull.
  await ensureSaved('Sync');
  localFiles=undefined;
  const events = unseen([...now().log.values()],e=>e.id,index.events);
  const files: Attachment[] = [];
  for (const id of unseen([...await knownFiles()],id=>id,index.files)) {
    const blob = await getBlob(id);
    if (!(blob instanceof Blob)) continue;
    files.push({id,name:blob instanceof File ? blob.name : undefined,type:blob.type,parts:await upload(link,blob)});
  }
  if (events.length || files.length) {
    const data = gzipSync(encoder.encode(JSON.stringify({events,files})),{level:3});
    const parts = await upload(link,new Blob([new Uint8Array(data)]));
    index.sent.add(await send(link,encoder.encode(JSON.stringify(parts)),true));
    for (const e of events) index.events.add(e.id);
    for (const f of files) index.files.add(f.id);
    await set(key,index);
  }
  return pulled;
}
