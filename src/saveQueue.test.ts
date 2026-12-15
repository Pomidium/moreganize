import { test } from "node:test";
import assert from "node:assert/strict";
import { materialize, type Event, type State } from "../kernel/log.ts";
import { createSaveQueue, referencedInkFiles, WAL, type JournalStorage } from "./saveQueue.ts";

function makeStorage(): { storage: JournalStorage; map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      keys: () => [...map.keys()],
      getItem: (k) => (map.has(k) ? map.get(k)! : null),
      setItem: (k, v) => {
        map.set(k, v);
      },
      removeItem: (k) => {
        map.delete(k);
      },
    },
  };
}

function makeEvent(id: string, counter: number): Event {
  return {
    id,
    stamp: [counter, "dev-1"],
    actor: "user",
    op: "set",
    node: "n1",
    field: "title",
    value: "Note " + counter,
  };
}

function makeState(inkFields: Record<string, string> = {}): State {
  const base = materialize(new Map());
  if (Object.keys(inkFields).length) {
    base.fields.set("board-1", new Map(Object.entries(inkFields)));
  }
  return base;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("keepEvents journals to WAL, persists, and cleans up on success", async () => {
  const { storage, map } = makeStorage();
  const persisted: Event[] = [];
  let seq = 0;

  const queue = createSaveQueue({
    getState: () => makeState(),
    appendEvents: async (events) => {
      persisted.push(...events);
    },
    recover: async (pending) => pending,
    writeBlob: async () => {},
    readBlob: async () => undefined,
    removeBlob: async () => {},
    storage,
    randomId: () => `id-${++seq}`,
    setCloseGuard: () => {},
    onWarn: () => {},
  });

  const e1 = makeEvent("dev-1:1", 1);
  queue.keepEvents([e1]);
  assert.equal(map.has(`${WAL}.id-1`), true);
  assert.equal(queue.hasPendingSaves(), true);

  await queue.ensureSaved();
  assert.deepEqual(persisted, [e1]);
  assert.equal(map.size, 0);
  assert.equal(queue.hasPendingSaves(), false);
  assert.equal(queue.getWarning(), false);
});

test("failed writes trigger warning, close guard, backoff retry, and fold subsequent edits", async () => {
  const { storage, map } = makeStorage();
  const persisted: Event[] = [];
  const guardStates: boolean[] = [];
  const warnings: string[] = [];
  const scheduled: { fn: () => void; ms: number; cleared: boolean }[] = [];
  let shouldFail = true;
  let seq = 0;

  const queue = createSaveQueue({
    getState: () => makeState(),
    appendEvents: async (events) => {
      if (shouldFail) throw new Error("QuotaExceededError");
      persisted.push(...events);
    },
    recover: async (pending) => pending,
    writeBlob: async () => {},
    readBlob: async () => undefined,
    removeBlob: async () => {},
    storage,
    randomId: () => `id-${++seq}`,
    setTimer: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      scheduled.push(entry);
      return scheduled.length;
    },
    clearTimer: (handle) => {
      const entry = scheduled[Number(handle) - 1];
      if (entry) entry.cleared = true;
    },
    setCloseGuard: (active) => guardStates.push(active),
    onWarn: (_err, msg) => warnings.push(msg),
  });

  const e1 = makeEvent("dev-1:1", 1);
  queue.keepEvents([e1]);
  await flush();

  assert.equal(queue.getWarning(), true);
  assert.deepEqual(guardStates, [true]);
  assert.equal(warnings.length, 1);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ms, 3000);
  assert.equal(queue.hasPendingSaves(), true);

  // Run the actual retry handler: one timer at a time, capped at one minute.
  for (const delay of [6000, 12000, 24000, 48000, 60000, 60000]) {
    const active = scheduled.filter(t => !t.cleared);
    assert.equal(active.length, 1);
    active[0].fn();
    await flush();
    assert.equal(scheduled.at(-1)?.ms, delay);
    assert.equal(warnings.length, 1);
  }

  // ensureSaved throws while storage is still full.
  await assert.rejects(queue.ensureSaved("Sync"), /Sync paused: unsaved changes\./);

  // A second edit folds the failed batch and clears the pending retry timer.
  shouldFail = false;
  const e2 = makeEvent("dev-1:2", 2);
  queue.keepEvents([e2]);
  await queue.ensureSaved("Backup");

  assert.deepEqual(persisted, [e1, e2]);
  assert.equal(map.size, 0);
  assert.equal(queue.hasPendingSaves(), false);
  assert.equal(queue.getWarning(), false);
  assert.deepEqual(guardStates, [true, false]);
});

test("keepBlob retains failed blobs in memory, prunes deleted inkfile references, and reports ensureSaved errors", async () => {
  const { storage } = makeStorage();
  let state = makeState({
    "ink:a": JSON.stringify({ fileId: "img1", isDeleted: false }),
  });
  let failBlob = true;
  let readBlobCalls = 0;

  const queue = createSaveQueue({
    getState: () => state,
    appendEvents: async () => {},
    recover: async (pending) => pending,
    writeBlob: async () => {
      if (failBlob) throw new Error("IDB full");
    },
    readBlob: async () => {
      readBlobCalls++;
      return "from-db";
    },
    removeBlob: async () => {},
    storage,
    setTimer: () => 1,
    clearTimer: () => {},
    setCloseGuard: () => {},
    onWarn: () => {},
  });

  assert.deepEqual([...referencedInkFiles(state)], ["inkfile:img1"]);

  const blob = new Blob(["png-bytes"], { type: "image/png" });
  const saved = await queue.keepBlob("inkfile:img1", blob);
  assert.equal(saved, false);
  assert.equal(queue.hasPendingBlob("inkfile:img1"), true);
  assert.equal(queue.hasPendingSaves(), true);

  // Pending blob is served from memory without hitting readBlob.
  assert.equal(await queue.getBlob("inkfile:img1"), blob);
  assert.equal(readBlobCalls, 0);

  await assert.rejects(queue.ensureSaved("Backup"), /Backup paused: unsaved images\./);

  failBlob = false;
  await queue.ensureSaved();
  assert.equal(queue.hasPendingBlob("inkfile:img1"), false);
  assert.equal(queue.getWarning(), false);
  assert.equal(await queue.getBlob("inkfile:img1"), "from-db");
  failBlob = true;
  await queue.keepBlob("inkfile:img1", blob);
  await queue.dropBlob("inkfile:img1");
  assert.equal(queue.hasPendingSaves(), false);
  assert.equal(queue.getWarning(), false);
  await queue.keepBlob("inkfile:img1", blob);

  // Once the ink element is deleted from state, the unreferenced inkfile blob is pruned.
  state = makeState({
    "ink:a": JSON.stringify({ fileId: "img1", isDeleted: true }),
  });
  await queue.ensureSaved("Backup");
  assert.equal(queue.hasPendingBlob("inkfile:img1"), false);
  assert.equal(queue.hasPendingSaves(), false);
  assert.equal(queue.getWarning(), false);
});

test("recoverJournal replays mg.wal and mg.wal.* entries, preserves modified keys, and rejects malformed WAL", async () => {
  const { storage, map } = makeStorage();
  const e1 = makeEvent("dev-1:1", 1);
  const e2 = makeEvent("dev-1:2", 2);
  map.set(WAL, JSON.stringify([e1]));
  map.set(`${WAL}.batch-2`, JSON.stringify([e2]));
  map.set("mg.settings", "{}");

  const concurrent = JSON.stringify([makeEvent("dev-2:1", 3)]);
  const replayed: Event[] = [];
  const queue = createSaveQueue({
    getState: () => makeState(),
    appendEvents: async () => {},
    recover: async (pending) => {
      replayed.push(...pending);
      map.set(WAL, concurrent); // a second tab replaced this batch while replay was busy
      return pending;
    },
    writeBlob: async () => {},
    readBlob: async () => undefined,
    removeBlob: async () => {},
    storage,
    setCloseGuard: () => {},
    onWarn: () => {},
  });

  const all = await queue.recoverJournal();
  assert.deepEqual(all, [e1, e2]);
  assert.deepEqual(replayed, [e1, e2]);
  assert.equal(map.get(WAL), concurrent);
  assert.equal(map.has(`${WAL}.batch-2`), false);
  assert.equal(map.has("mg.settings"), true);

  map.set(`${WAL}.corrupt`, JSON.stringify([{ bad: true }]));
  await assert.rejects(queue.recoverJournal(), /Unreadable change list/);
});
