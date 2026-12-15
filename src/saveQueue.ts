// Durable save queue: localStorage WAL journaling, IndexedDB/SQLite retry with
// exponential backoff, in-memory drawing blob retention, and close-tab warning.
import type { Event, State } from "../kernel/log.ts";

// One immutable recovery entry per write. A second tab may replay it safely;
// neither tab can accidentally clear another batch when its own write finishes.
export const WAL = "mg.wal";

const INITIAL_RETRY_DELAY = 3000;
const MAX_RETRY_DELAY = 60000;

export type JournalStorage = {
  keys: () => string[];
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

type TimerHandle = ReturnType<typeof setTimeout> | number;

export type SaveQueueDeps = {
  getState: () => State;
  appendEvents: (events: Event[]) => Promise<void>;
  recover: (pending: Event[]) => Promise<Event[]>;
  writeBlob: (id: string, blob: Blob) => Promise<void>;
  readBlob: (id: string) => Promise<Blob | string | undefined>;
  removeBlob: (id: string, replacements?: Event[]) => Promise<void>;
  storage?: JournalStorage;
  randomId?: () => string;
  setTimer?: (fn: () => void, ms: number) => TimerHandle;
  clearTimer?: (handle: TimerHandle) => void;
  setCloseGuard?: (active: boolean) => void;
  onWarn?: (error: unknown, message: string) => void;
};

export function referencedInkFiles(state: State): Set<string> {
  const ids = new Set<string>();
  for (const fields of state.fields.values()) {
    for (const [k, v] of fields) {
      if (!k.startsWith("ink:") || !v || !v.includes("fileId")) continue;
      try {
        const entry = JSON.parse(v) as { fileId?: string; isDeleted?: boolean };
        if (entry.fileId && !entry.isDeleted) ids.add("inkfile:" + entry.fileId);
      } catch {
        /* ignore malformed ink field */
      }
    }
  }
  return ids;
}

const defaultStorage: JournalStorage = {
  keys: () => Object.keys(localStorage),
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};

const guardClose = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  event.returnValue = true;
};

const defaultCloseGuard = (active: boolean) => {
  if (active) window.addEventListener("beforeunload", guardClose);
  else window.removeEventListener("beforeunload", guardClose);
};

const defaultWarn = (error: unknown, message: string) => {
  console.error(error);
  window.alert(message);
};

export function createSaveQueue(deps: SaveQueueDeps) {
  const { getState, appendEvents, recover, writeBlob, readBlob, removeBlob } = deps;
  const storage = deps.storage ?? defaultStorage;
  const randomId = deps.randomId ?? (() => crypto.randomUUID());
  const setTimer = deps.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle));
  const setCloseGuard = deps.setCloseGuard ?? defaultCloseGuard;
  const onWarn = deps.onWarn ?? defaultWarn;

  // If both storage paths are full, the live log is the only copy. Hold the
  // failed batches until SQLite commits, including across subsequent edits.
  const failedWrites = new Map<string, Event[]>();
  const writing = new Set<Promise<void>>();
  const unsaved = new Set<string>();

  // Inline drawing images that have not yet been persisted to IndexedDB.
  // Held in memory across sheet navigation until saved or no longer referenced.
  const pendingBlobs = new Map<string, Blob>();
  const failedBlobs = new Map<string, Blob>();
  const activeBlobs = new Map<string, Promise<boolean>>();
  const blobWriting = new Set<Promise<boolean>>();

  let retryTimer: TimerHandle | undefined;
  let warned = false;
  let retryDelay = INITIAL_RETRY_DELAY;

  // An alert can be dismissed while the only copy is still in RAM. Keep the
  // warning visible and request a native close confirmation until retry succeeds.
  const saveListeners = new Set<() => void>();

  function clearRetryTimer() {
    if (retryTimer !== undefined) {
      clearTimer(retryTimer);
      retryTimer = undefined;
    }
  }

  function savingProblem(value: boolean) {
    if (warned === value) return;
    warned = value;
    setCloseGuard(value);
    for (const listener of saveListeners) listener();
  }

  function resetIfClear() {
    if (!writing.size && !failedWrites.size && !blobWriting.size && !failedBlobs.size) {
      clearRetryTimer();
      savingProblem(false);
      retryDelay = INITIAL_RETRY_DELAY;
    }
  }

  function scheduleRetry() {
    if (retryTimer === undefined && (failedWrites.size || failedBlobs.size)) {
      retryTimer = setTimer(() => {
        retryDelay = Math.min(MAX_RETRY_DELAY, retryDelay * 2);
        retryPending();
      }, retryDelay);
    }
  }

  function warnStorage(error: unknown, message: string) {
    if (!warned) {
      savingProblem(true);
      onWarn(error, message);
    }
  }

  function pruneIrrelevantBlobs() {
    if (!pendingBlobs.size && !failedBlobs.size) return;
    const live = referencedInkFiles(getState());
    for (const id of [...failedBlobs.keys()]) {
      if (id.startsWith("inkfile:") && !live.has(id)) {
        failedBlobs.delete(id);
        if (!activeBlobs.has(id)) pendingBlobs.delete(id);
      }
    }
    for (const id of [...pendingBlobs.keys()]) {
      if (id.startsWith("inkfile:") && !live.has(id) && !activeBlobs.has(id)) {
        pendingBlobs.delete(id);
      }
    }
    resetIfClear();
  }

  function relevantPendingBlobs(): string[] {
    pruneIrrelevantBlobs();
    if (!pendingBlobs.size) return [];
    const live = referencedInkFiles(getState());
    return [...pendingBlobs.keys()].filter((id) => !id.startsWith("inkfile:") || live.has(id));
  }

  function persistBlob(id: string, blob: Blob): Promise<boolean> {
    const existing = activeBlobs.get(id);
    if (existing) return existing;
    pendingBlobs.set(id, blob);
    failedBlobs.delete(id);

    const task = writeBlob(id, blob)
      .then(
        () => {
          if (pendingBlobs.get(id) === blob) pendingBlobs.delete(id);
          failedBlobs.delete(id);
          return true;
        },
        (error) => {
          if (pendingBlobs.get(id) === blob) {
            if (id.startsWith("inkfile:") && !referencedInkFiles(getState()).has(id)) {
              pendingBlobs.delete(id);
              failedBlobs.delete(id);
              return false;
            }
            failedBlobs.set(id, blob);
            scheduleRetry();
            warnStorage(
              error,
              "An image is not saved yet. Keep this tab open and free up device storage. Moreganize will retry.",
            );
          }
          return false;
        },
      )
      .finally(() => {
        if (activeBlobs.get(id) === task) activeBlobs.delete(id);
        blobWriting.delete(task);
        resetIfClear();
      });

    activeBlobs.set(id, task);
    blobWriting.add(task);
    return task;
  }

  function persistEvents(batches: Map<string, Event[]>) {
    const task = appendEvents([...batches.values()].flat())
      .then(
        () => {
          for (const key of batches.keys()) {
            unsaved.delete(key);
            try {
              storage.removeItem(key);
            } catch {
              /* replay by event ID is idempotent */
            }
          }
        },
        (error) => {
          for (const [key, events] of batches) failedWrites.set(key, events);
          scheduleRetry();
          warnStorage(
            error,
            "Changes are not saved yet. Keep this tab open and free up device storage. Moreganize will retry. Save a JSON copy in Settings before reloading.",
          );
        },
      )
      .finally(() => {
        writing.delete(task);
        resetIfClear();
      });

    writing.add(task);
    return task;
  }

  function retryWrites() {
    if (!failedWrites.size) return;
    const batches = new Map(failedWrites);
    failedWrites.clear();
    return persistEvents(batches);
  }

  function retryBlobs() {
    pruneIrrelevantBlobs();
    if (!failedBlobs.size) return;
    const batch = new Map(failedBlobs);
    failedBlobs.clear();
    for (const [id, blob] of batch) void persistBlob(id, blob);
  }

  function retryPending() {
    clearRetryTimer();
    retryWrites();
    retryBlobs();
  }

  function keepEvents(events: Event[]) {
    if (!events.length) return;
    const key = WAL + "." + randomId();
    unsaved.add(key);
    try {
      storage.setItem(key, JSON.stringify(events));
    } catch {
      /* still attempt the database write */
    }
    const batches = new Map(failedWrites);
    failedWrites.clear();
    clearRetryTimer();
    batches.set(key, events);
    void persistEvents(batches);
    if (failedBlobs.size) retryBlobs();
  }

  /** Reliably save a drawing attachment with in-memory retention, warning and retry on storage failure. */
  function keepBlob(id: string, blob: Blob): Promise<boolean> {
    clearRetryTimer();
    if (failedWrites.size) retryWrites();
    if (failedBlobs.size) retryBlobs();
    return persistBlob(id, blob);
  }

  async function getBlob(id: string): Promise<Blob | string | undefined> {
    const pending = pendingBlobs.get(id);
    if (pending) return pending;
    return readBlob(id);
  }

  async function dropBlob(id: string, replacements?: Event[]): Promise<void> {
    pendingBlobs.delete(id);
    failedBlobs.delete(id);
    resetIfClear();
    return removeBlob(id, replacements);
  }

  const hasPendingBlob = (id: string) => pendingBlobs.has(id);

  function hasPendingSaves(): boolean {
    return unsaved.size > 0 || relevantPendingBlobs().length > 0;
  }

  /** Flush and verify all local events and relevant drawing attachments are persisted.
   * Throws if any required data still could not be written to IndexedDB. */
  async function ensureSaved(action = "Backup"): Promise<void> {
    const required = [...unsaved];
    await Promise.all([...writing, ...blobWriting]);
    retryPending();
    await Promise.all([...writing, ...blobWriting]);
    const eventsMissing = required.some((key) => unsaved.has(key)) || unsaved.size > 0;
    const blobsMissing = relevantPendingBlobs().length > 0;
    if (eventsMissing || blobsMissing) {
      const what =
        eventsMissing && blobsMissing
          ? "changes and images"
          : blobsMissing
            ? "images"
            : "changes";
      throw Error(
        `${action} paused: unsaved ${what}. Keep this tab open, free up storage and try again.`,
      );
    }
  }

  async function recoverJournal(): Promise<Event[]> {
    const pending: Event[] = [];
    const journal = new Map<string, string>();
    for (const key of storage.keys()) {
      if (key === WAL || key.startsWith(WAL + ".")) {
        const text = storage.getItem(key);
        if (text === null) continue;
        const entries = JSON.parse(text);
        if (!Array.isArray(entries) || entries.some((e) => !e?.id || !Array.isArray(e.stamp))) {
          throw Error("Unreadable change list");
        }
        for (const e of entries) pending.push(e);
        journal.set(key, text);
      }
    }
    const all = await recover(pending);
    for (const [key, text] of journal) {
      if (storage.getItem(key) === text) storage.removeItem(key);
    }
    return all;
  }

  function subscribeWarning(listener: () => void): () => void {
    saveListeners.add(listener);
    return () => {
      saveListeners.delete(listener);
    };
  }

  const getWarning = () => warned;

  return {
    keepEvents,
    keepBlob,
    getBlob,
    dropBlob,
    hasPendingBlob,
    hasPendingSaves,
    ensureSaved,
    recoverJournal,
    subscribeWarning,
    getWarning,
  };
}
