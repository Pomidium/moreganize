// Alabaster v1 (alabaster.py SCHEMA, without the optional FTS5 index).
import {compact,newer,strokeSlot} from '../kernel/journal.ts';
import initSqlJs, { type Database } from "sql.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm?url";
import schema from "./alabaster.sql?raw";
import { zlibSync, unzlibSync } from "fflate";
import { createStore, get, getMany, keys, update, promisifyRequest } from "idb-keyval";
import { materialize, type Event } from "../kernel/log.ts";

const engine = initSqlJs({ locateFile: () => wasm });
const files = createStore("moreganize-alabaster", "files");
const file = "moreganize.db";
const oldEvents = createStore("moreganize-events", "events");
const oldBlobs = createStore("moreganize-blobs", "blobs");
const eventPath = (id: string) => "moreganize:event/" + encodeURIComponent(id);
const blobPath = (id: string) => "moreganize:blob/" + encodeURIComponent(id);
const rows = (db: Database, sql: string, args: string[] = []) => db.exec(sql, args)[0]?.values ?? [];

// Preserve call order within a tab even when reading a File or hashing takes time.
// Across tabs, update() reads and replaces the latest image in ONE IDB readwrite
// transaction. Never await inside it (Safari can close the transaction).
let tail = Promise.resolve();
function queued<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work);
  tail = result.then(() => {}, () => {});
  return result;
}
function open(SQL: Awaited<typeof engine>, bytes?: Uint8Array) {
  const db = new SQL.Database(bytes);
  try {
    if (bytes === undefined) db.run(schema);
    if (rows(db, "PRAGMA user_version")[0]?.[0] !== 1) throw Error("Unknown Alabaster database version");
    db.run("PRAGMA foreign_keys=ON");
    return db;
  } catch (e) { db.close(); throw e; }
}
async function read<T>(query: (db: Database) => T) {
  const db = open(await engine, await get<Uint8Array>(file, files));
  try { return query(db); } finally { db.close(); }
}
async function write(change: (db: Database) => void) {
  const SQL = await engine;
  await update<Uint8Array>(file, (bytes) => {
    const db = open(SQL, bytes);
    try {
      db.run("BEGIN");
      change(db);
      db.run("COMMIT");
      return db.export();
    } finally { db.close(); }
  }, files);
}

const utf8 = new TextEncoder();
async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function eventItem(e: Event) {
  const body = JSON.stringify(e), bytes = utf8.encode(body);
  return { path: eventPath(e.id), name: encodeURIComponent(e.id) + ".json", kind: "event",
    summary: `${e.actor} ${e.op}` + (e.op === "add" ? ": " + e.node.title.replaceAll("\0", " ") : ""),
    tags: ["moreganize", e.actor, e.op].sort(), body, size: bytes.length, sha: await digest(bytes) };
}
async function blobItem(id: string, value: Blob | string) {
  const bytes = typeof value === "string" ? utf8.encode(value) : new Uint8Array(await value.arrayBuffer());
  const meta = typeof value === "string" ? { id, form: "string" } : value instanceof File
    ? { id, form: "file", type: value.type, name: value.name, lastModified: value.lastModified }
    : { id, form: "blob", type: value.type };
  return { path: blobPath(id), name: "blob-" + encodeURIComponent(id), kind: "blob", summary: meta.type || meta.form,
    tags: ["blob", "moreganize"], body: JSON.stringify(meta), size: bytes.length, sha: await digest(bytes), data: zlibSync(bytes) };
}
type Item = Awaited<ReturnType<typeof eventItem | typeof blobItem>>;
function insert(db: Database, item: Item, replace = false) {
  const { path, name, kind, size, sha, summary, body, tags } = item;
  const now = Date.now() / 1000;
  // A legacy blob consumed by the ink converter or explicitly deleted must stay gone.
  if (!replace && kind === "blob" && rows(db, "SELECT 1 FROM log WHERE action='removed' AND detail=? LIMIT 1", [path]).length) return;
  db.run(`INSERT INTO items(path,name,stem,kind,size,sha,mtime,added,summary,body,tags)
    VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(path) DO ${replace ? `UPDATE SET size=excluded.size,sha=excluded.sha,
      mtime=excluded.mtime,summary=excluded.summary,body=excluded.body` : "NOTHING"}`,
    [path, name, name.replace(/\.json$/, "").toLowerCase(), kind, size, sha, now, now, summary, body, tags.join(" ")]);
  if (!db.getRowsModified()) return;
  const id = rows(db, "SELECT id FROM items WHERE path=?", [path])[0][0];
  for (const tag of tags) db.run("INSERT OR IGNORE INTO tags VALUES(?,?)", [id, tag]);
  if ("data" in item) db.run("INSERT OR REPLACE INTO blobs VALUES(?,?)", [id, item.data]);
  db.run("INSERT INTO log VALUES(?,?,?,?)", [now, replace ? "saved" : "added", id, path]);
}

// Keep the existing Alabaster database as a compatible base. Use the SAME
// IndexedDB transaction domain for a small edit journal and its snapshots.
const prefix='mg.edit.1:';
const journalRange=()=>IDBKeyRange.bound(prefix,prefix+'\uffff');
const journalKey=(e:Event)=>prefix+(strokeSlot(e)?'i:'+strokeSlot(e):'e:'+e.id);
function snapshotRows(){
  return files('readonly',store=>{
    const base=store.get(file),journal=store.getAll(journalRange());
    return promisifyRequest(store.transaction).then(()=>({bytes:base.result as Uint8Array|undefined,events:journal.result as Event[]}));
  });
}
function appendJournal(events:Event[]){
  if(!events.length)return Promise.resolve();
  const edits=compact(events);
  return files('readwrite',store=>new Promise<void>((resolve,reject)=>{
    const tx=store.transaction;
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Edit transaction aborted'));
    const abort=(err:unknown)=>{tx.abort();reject(err);};
    try{
      for(const e of edits){
        const key=journalKey(e);
        if(!strokeSlot(e)){store.put(e,key);continue;}
        const req=store.get(key);
        req.onsuccess=()=>{
          try{if(!req.result||newer(e,req.result))store.put(e,key);}
          catch(err){abort(err);}
        };
      }
    }catch(err){abort(err);}
  }));
}

// Read only missing legacy keys, including any written later by a still-open old
// build. The first migration and WAL recovery commit together or not at all.
export const recover = (pending: Event[]) => queued(async () => {
  const [known, events, blobs] = await Promise.all([
    read((db) => new Set(rows(db, "SELECT path FROM items UNION SELECT detail FROM log WHERE action='removed'").map(([p]) => p))),
    keys<string>(oldEvents), keys<string>(oldBlobs),
  ]);
  const missing = events.filter((id) => !known.has(eventPath(id)));
  const incoming = (await getMany<Event>(missing, oldEvents)).filter((e): e is Event => !!e);
  const replay=pending.filter(e=>!known.has(eventPath(e.id)));
  const items: Item[] = await Promise.all(incoming.map(eventItem));
  for (const id of blobs) if (!known.has(blobPath(id))) {
    const value = await get<Blob | string>(id, oldBlobs);
    if (value !== undefined) items.push(await blobItem(id, value));
  }
  if (items.length || !known.size) await write((db) => items.forEach((item) => insert(db, item)));
  await appendJournal(replay);
  const {bytes,events:journal}=await snapshotRows();
  const db=open(await engine,bytes);
  try {
    const base=rows(db,"SELECT body FROM items WHERE kind='event' ORDER BY id").map(([body])=>JSON.parse(String(body)) as Event);
    return compact([...base,...journal]);
  }finally{db.close();}
});

export const appendEvents = (events: Event[]) => queued(()=>appendJournal(events));
export const putBlob = (id: string, value: Blob | string) => queued(async () => {
  const item = await blobItem(id, value);
  await write((db) => insert(db, item, true));
});
export const dropBlob = (id: string, replacements: Event[] = []) => queued(async()=>{
  const saved=await getMany<Event>(replacements.map(journalKey),files);
  return write((db) => {
  // Queue order alone doesn't guarantee that a previous write succeeded.
  for (const [i,e] of replacements.entries()) {
    if(saved[i]?.id===e.id||saved[i]&&newer(saved[i]!,e))continue;
    if (!rows(db, "SELECT 1 FROM items WHERE path=?", [eventPath(e.id)]).length) throw Error("Drawing migration not saved");
  }
  const path = blobPath(id);
  db.run("INSERT INTO log SELECT ?, 'removed', id, path FROM items WHERE path=?", [Date.now() / 1000, path]);
  db.run("DELETE FROM items WHERE path=?", [path]);
});});
export const blobKeys = () => queued(() => read((db) => rows(db, "SELECT body FROM items WHERE kind='blob'")
  .map(([body]) => JSON.parse(String(body)).id as string).sort()));
export const getBlob = (id: string) => queued(() => read((db) => {
  const row = rows(db, "SELECT body,data FROM items JOIN blobs ON item=id WHERE path=?", [blobPath(id)])[0];
  if (!row) return undefined;
  const meta = JSON.parse(String(row[0])), data = unzlibSync(row[1] as Uint8Array);
  if (meta.form === "string") return new TextDecoder("utf-8", { ignoreBOM: true }).decode(data);
  if (meta.form === "file") return new File([data], meta.name, meta);
  return new Blob([data], meta);
}));
export const exportDatabase = () => queued(async () => {
  const {bytes,events}=await snapshotRows();
  if(!bytes)throw Error('No Moreganize database');
  const db=open(await engine,bytes);
  try{
    db.run('BEGIN');
    for(let i=0;i<events.length;i+=128){
      const items=await Promise.all(events.slice(i,i+128).map(eventItem));
      for(const item of items)insert(db,item);
    }
    db.run('COMMIT');
    return new Blob([new Uint8Array(db.export())],{type:'application/vnd.sqlite3'});
  }finally{db.close();}
});

// Import a decrypted snapshot without replacing any existing work. Commit files and
// events together before exposing the changes to the live board.
export const mergeDatabase = (bytes: Uint8Array) => queued(async () => {
  const {events,incoming}=await inspectDatabase(bytes,true);
  await write(db => { for (const item of incoming) insert(db,item); });
  return events;
});

// Read-only drill: check the same records and file bytes as import, but never
// touch the local event log, vault association or the user's open canvas.
export async function checkDatabase(bytes:Uint8Array){
  const {events,fileIds}=await inspectDatabase(bytes,false);
  const state=materialize(new Map(events.map(e=>[e.id,e])));
  let notebooks=0,pages=0;
  for(const n of state.nodes.values()){
    if(n.kind==='notebook')notebooks++;
    if(n.kind==='board'&&n.meta.notebook)pages++;
    if((n.kind==='file'||n.kind==='scan')&&n.meta.type&&!fileIds.has(n.id))throw Error('Backup is missing an original file: '+n.title);
  }
  for(const fields of state.fields.values())for(const [key,value] of fields){
    if(!key.startsWith('ink:')||!value)continue;
    const element=JSON.parse(value);
    if(element?.type==='image'&&!element.isDeleted&&!fileIds.has('inkfile:'+element.fileId))throw Error('Backup is missing a drawing image.');
  }
  return {notebooks,pages,files:fileIds.size,events:events.length};
}

async function inspectDatabase(bytes:Uint8Array,prepare:boolean){
  const source = open(await engine, bytes);
  try {
    if(rows(source,'PRAGMA quick_check')[0]?.[0]!=='ok'||rows(source,'PRAGMA foreign_key_check').length)throw Error('Backup database failed integrity checks.');
    const events:Event[]=[];
    for(const [body,sha,path] of rows(source,"SELECT body,sha,path FROM items WHERE kind='event'")){
      const e=JSON.parse(String(body)) as Event;
      if(!e?.id||!Array.isArray(e.stamp)||eventPath(e.id)!==path||await digest(utf8.encode(String(body)))!==sha)throw Error('Backup event failed verification.');
      events.push(e);
    }
    const files = rows(source,"SELECT body,data,sha,size,path FROM items JOIN blobs ON item=id WHERE kind='blob'");
    const incoming: Item[] = prepare?await Promise.all(events.map(eventItem)):[];
    const fileIds=new Set<string>();
    if(files.length!==Number(rows(source,"SELECT count(*) FROM items WHERE kind='blob'")[0][0]))throw Error('Backup is missing file data.');
    for (const [body, data, sha, size, path] of files) {
      const meta = JSON.parse(String(body));
      const bytes = unzlibSync(data as Uint8Array);
      if(blobPath(meta.id)!==path||bytes.length!==size||await digest(new Uint8Array(bytes))!==sha)throw Error('Backup file failed verification.');
      fileIds.add(meta.id);
      if(!prepare)continue;
      const value = meta.form === 'string' ? new TextDecoder('utf-8',{ignoreBOM:true}).decode(bytes) : meta.form === 'file' ? new File([bytes],meta.name,meta) : new Blob([bytes],meta);
      incoming.push(await blobItem(meta.id,value));
    }
    return {events,incoming,fileIds};
  } finally { source.close(); }
}
