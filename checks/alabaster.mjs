// npm run build && node checks/alabaster.mjs — fresh Chrome profile, local preview only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { preview } from "vite";

const dir = mkdtempSync("node_modules/mg-check-");
const server = await preview({ preview: { port: 4523 }, logLevel: "silent" });
const origin = server.resolvedUrls.local[0];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  userDataDir: join(dir, "profile"), args: ["--no-sandbox"] });
const legacy = { id: "old:7", actor: "source", stamp: [7, "old"], op: "add", node: { kind: "scan", id: "scan", title: "Limonite 🟡", text: "a\0b", meta: { pages: "2" } } };
const wal = { id: "old:8", actor: "user", stamp: [8, "old"], op: "tag", node: "scan", tag: "rocks" };
// Wait for the normal filing worker rather than racing its automatic kind tag.
const bytes = [0, 255, 16, 11, 0, 33, 128];
const ready = async (p) => {
  await p.waitForFunction(() => window.moreganize?.now().version || document.body.innerText.includes("Could not open"));
  assert.ok(await p.evaluate(() => window.moreganize.now().version), await p.evaluate(() => document.body.innerText));
};
const page = async () => {
  const p = await browser.newPage();
  p.on("pageerror", console.error);
  p.on("dialog", async (dialog) => { console.error(dialog.message()); await dialog.dismiss(); });
  await p.setViewport({ width: 1180, height: 820, hasTouch: true });
  return p;
};
try {
  const a = await page();
  await a.goto(origin + "icon.svg");
  await a.evaluate(async (legacy, wal, bytes) => {
    const seed = (name, entries) => new Promise((resolve, reject) => {
      const r = indexedDB.open("moreganize-" + name);
      r.onupgradeneeded = () => r.result.createObjectStore(name);
      r.onsuccess = () => {
        const tx = r.result.transaction(name, "readwrite");
        for (const [id, value] of entries) tx.objectStore(name).put(value, id);
        tx.oncomplete = () => { r.result.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
    await seed("events", [[legacy.id, legacy]]);
    await seed("blobs", [["scan", new File([new Uint8Array(bytes)], "lab.png", { type: "image/png", lastModified: 123456 })], ["ink:other", "\ufeff🖊\0"], ["drop", "remove me"]]);
    localStorage.setItem("mg.wal", JSON.stringify([legacy, wal]));
    localStorage.setItem("mg.setup.seen", "1");
  }, legacy, wal, bytes);
  const fault = await a.evaluateOnNewDocument(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.transaction.db.name === "moreganize-alabaster") throw Error("simulated storage failure");
      return put.apply(this, args);
    };
  });
  await a.goto(origin);
  await a.waitForFunction(() => document.body.innerText.includes("simulated storage failure"));
  assert.equal(await a.evaluate(() => localStorage.getItem("mg.wal")), JSON.stringify([legacy, wal]));
  await a.removeScriptToEvaluateOnNewDocument(fault.identifier);
  await a.reload(); await ready(a);
  assert.deepEqual(await a.evaluate(async () => {
    const m = window.moreganize, f = await m.getBlob("scan");
    return [[...m.now().log.values()], f.name, f.type, f.lastModified, [...new Uint8Array(await f.arrayBuffer())], await m.getBlob("ink:other"), localStorage.getItem("mg.wal")];
  }), [[legacy, wal], "lab.png", "image/png", 123456, bytes, "\ufeff🖊\0", null]);
  await a.evaluate(async () => { await navigator.serviceWorker.ready; await window.moreganize.dropBlob("drop"); });
  const filed=await a.evaluate(async()=>{const m=window.moreganize;await m.whenFiled();return [...m.now().log.values()].filter(e=>e.actor==='agent'&&e.op==='tag'&&e.node==='scan'&&e.tag==='kind/scan').map(e=>e.id);});
  assert.equal(filed.length,1);
  const b = await page(); await b.goto(origin); await ready(b);
  const edits = await Promise.all([a,b].map((p,i) => p.evaluate(async (i) => {
    const m = window.moreganize;
    const [event] = m.commit("user", [{ op: "set", node: "scan", field: "field" + i, value: "tab " + i }]);
    await m.putBlob("new" + i, new Blob([String(i)]));
    return event.id;
  },i)));
  assert.notEqual(...edits);
  await b.close();
  await a.evaluate(async () => {
    const m = window.moreganize;
    m.mergeIn([{ id: "sync:21", stamp: [21,"sync"], op: "tag", node: "scan", tag: "lab", actor: "agent" }]);
    await m.putBlob("ink:other", "replacement");
    localStorage.setItem("mg.wal.interrupted", JSON.stringify([{ id: "other:33", stamp: [33,"other"], actor: "user", op: "tag", node: "scan", tag: "offline" }]));
  });
  // A tab on the previous build finished writing after migration.
  await a.evaluate(() => new Promise((resolve, reject) => {
    const r = indexedDB.open("moreganize-events");
    r.onsuccess = () => {
      const tx = r.result.transaction("events", "readwrite");
      tx.objectStore("events").put({ id: "old:10", stamp: [10,"old"], actor: "user", op: "tag", node: "scan", tag: "late" }, "old:10");
      tx.oncomplete = () => { r.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await a.waitForFunction(() => navigator.serviceWorker.controller);
  await a.setOfflineMode(true);
  for (let i = 0; i < 2; i++) {
    await a.reload(); await ready(a);
    assert.deepEqual(await a.evaluate(async () => {
      const m = window.moreganize;
      return [[...m.now().log.keys()].sort(), await m.blobKeys(), await m.getBlob("ink:other"), await (await m.getBlob("new0")).text(), Object.keys(localStorage).filter(k => k.startsWith("mg.wal"))];
    }), [[legacy.id, wal.id, ...edits,...filed, "old:10", "sync:21", "other:33"].sort(), ["ink:other", "new0", "new1", "scan"], "replacement", "0", []]);
  }
  assert.deepEqual(await a.evaluate(async () => {
    const read = (name, key) => new Promise((resolve) => {
      const r = indexedDB.open("moreganize-" + name);
      r.onsuccess = () => {
        const store = r.result.transaction(name).objectStore(name);
        const q = key ? store.get(key) : store.getAllKeys();
        q.onsuccess = () => resolve(q.result);
      };
    });
    return [await read("events"), await read("blobs"), await read("blobs", "ink:other")];
  }), [["old:10", legacy.id], ["drop", "ink:other", "scan"], "\ufeff🖊\0"]);
  const db = join(dir, "moreganize.db"), target = join(dir, "out");
  writeFileSync(db, Buffer.from(await a.evaluate(async () => [...new Uint8Array(await (await window.moreganize.exportDatabase()).arrayBuffer())])));
  const cli = (...args) => JSON.parse(execFileSync("python3", [process.env.ALABASTER || "../projects/alabaster/alabaster.py", "--db", db, "--json", ...args]));
  assert.equal(cli("search", "Limonite").length, 1);
  assert.deepEqual(JSON.parse(cli("show", "moreganize:event/old%3A7", "--body").body), legacy);
  cli("export", "moreganize:blob/scan", target);
  assert.deepEqual([...readFileSync(target)], bytes);
  execFileSync("python3", ["-c", `import sqlite3,sys,zlib,hashlib
c=sqlite3.connect(sys.argv[1]); assert c.execute('pragma integrity_check').fetchone()==('ok',)
assert not c.execute('pragma foreign_key_check').fetchall()
assert c.execute('select count(*) from items').fetchone()==(12,)
for body,blob,size,sha in c.execute('select body,data,size,sha from items left join blobs on item=id'):
 b=zlib.decompress(blob) if blob is not None else body.encode(); assert len(b)==size and hashlib.sha256(b).hexdigest()==sha`, db]);
  console.log("Passed: failed migration retry, late writes, recovery, concurrent tabs, offline reload twice, legacy stores, CLI search/show/export, integrity and hashes.");
} finally {
  await browser.close(); await server.close(); rmSync(dir, { recursive: true, force: true });
}
