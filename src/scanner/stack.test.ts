import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearSessionDraft,
  computeProgress,
  failureSummary,
  fileSeparateSheets,
  getSessionDraft,
  savedIdsOf,
  setSessionDraft,
  type ScanPage,
} from "./stack.ts";

function makePage(id: string): ScanPage {
  return {
    id,
    source: new Blob([id], { type: "image/jpeg" }),
    thumb: "data:image/jpeg;base64,",
    width: 800,
    height: 1100,
    corners: [[0, 0], [799, 0], [799, 1099], [0, 1099]],
    found: true,
    filter: "Sheet",
    turns: 0,
  };
}

test("fileSeparateSheets: files every sheet individually, awaits ensureSaved, and reports progress", async () => {
  const pages = [makePage("p1"), makePage("p2"), makePage("p3")];
  const calls: string[] = [];
  const labels: string[] = [];

  const res = await fileSeparateSheets(pages, "", {
    flatten: async (p) => { calls.push(`flatten:${p.id}`); return p.source; },
    readPage: async (b) => { const t = await b.text(); calls.push(`read:${t}`); return { text: `Text for ${t}`, by: "device" }; },
    bringScan: async (b, reads) => { const t = await b.text(); calls.push(`bring:${t}:${reads[0].text}`); return `node-${t}`; },
    ensureSaved: async (action) => { calls.push(`ensure:${action}`); },
    onProgress: (_prog, label) => { if (label) labels.push(label); },
  });

  assert.equal(res.failedIndex, -1);
  assert.deepEqual(res.savedIds, ["node-p1", "node-p2", "node-p3"]);
  assert.ok(res.pages.every((p) => p.status === "saved" && p.savedId === `node-${p.id}`));
  assert.deepEqual(labels, [
    "Reading sheet 1 of 3…",
    "Saving sheet 1 of 3…",
    "Reading sheet 2 of 3 (1 saved)…",
    "Saving sheet 2 of 3 (1 saved)…",
    "Reading sheet 3 of 3 (2 saved)…",
    "Saving sheet 3 of 3 (2 saved)…",
  ]);
  // Verify ensureSaved ran after each bringScan before moving to the next sheet
  assert.equal(calls.indexOf("ensure:Scan") > calls.indexOf("bring:p1:Text for p1"), true);
  assert.equal(calls.filter((c) => c === "ensure:Scan").length, 3);
});

test("fileSeparateSheets: partial failure on bringScan keeps queue recoverable and never re-adds successful sheets", async () => {
  const pages = [makePage("p1"), makePage("p2"), makePage("p3")];
  const brought: string[] = [];
  let failP2 = true;

  const first = await fileSeparateSheets(pages, "", {
    flatten: async (p) => p.source,
    readPage: async (b) => ({ text: await b.text(), by: "device" }),
    bringScan: async (b) => {
      const id = await b.text();
      if (id === "p2" && failP2) throw Error("QuotaExceededError");
      brought.push(id);
      return `node-${id}`;
    },
    ensureSaved: async () => {},
  });

  assert.equal(first.failedIndex, 1);
  assert.deepEqual(first.savedIds, ["node-p1"]);
  assert.equal(first.pages[0].status, "saved");
  assert.equal(first.pages[1].status, "failed");
  assert.equal(first.pages[1].committedId, undefined);
  assert.equal(first.pages[2].status, undefined);
  assert.match(failureSummary(first.pages, first.failedIndex), /Saved 1 of 3 sheets.*Sheet 2.*2 remaining/);

  // Simulate session recovery across unmount/remount
  setSessionDraft({
    pages: first.pages,
    index: first.failedIndex,
    about: "",
    pdfExport: false,
    warning: failureSummary(first.pages, first.failedIndex),
  });
  const recovered = getSessionDraft();
  assert.ok(recovered);

  // Retry after storage is freed
  failP2 = false;
  const second = await fileSeparateSheets(recovered.pages, recovered.about, {
    flatten: async (p) => p.source,
    readPage: async (b) => ({ text: await b.text(), by: "device" }),
    bringScan: async (b) => {
      const id = await b.text();
      brought.push(id);
      return `node-${id}`;
    },
    ensureSaved: async () => {},
  });
  clearSessionDraft();

  assert.equal(second.failedIndex, -1);
  assert.deepEqual(second.savedIds, ["node-p1", "node-p2", "node-p3"]);
  // p1 was NEVER re-added
  assert.deepEqual(brought, ["p1", "p2", "p3"]);
  assert.equal(getSessionDraft(), null);
});

test("fileSeparateSheets: ensureSaved failure after bringScan retries only durability, never re-adding sheet", async () => {
  const pages = [makePage("p1"), makePage("p2"), makePage("p3")];
  const brought: string[] = [];
  let ensureCalls = 0;

  const first = await fileSeparateSheets(pages, "", {
    flatten: async (p) => p.source,
    readPage: async (b) => ({ text: await b.text(), by: "device" }),
    bringScan: async (b) => {
      const id = await b.text();
      brought.push(id);
      return `node-${id}`;
    },
    ensureSaved: async () => {
      ensureCalls++;
      if (ensureCalls === 2) throw Error("Scan paused: unsaved changes.");
    },
  });

  assert.equal(first.failedIndex, 1);
  assert.deepEqual(first.savedIds, ["node-p1"]);
  assert.equal(first.pages[1].status, "failed");
  assert.equal(first.pages[1].committedId, "node-p2");
  assert.equal(first.pages[1].savedId, undefined);

  const retry = await fileSeparateSheets(first.pages, "", {
    flatten: async (p) => p.source,
    readPage: async (b) => ({ text: await b.text(), by: "device" }),
    bringScan: async (b) => {
      const id = await b.text();
      brought.push(id);
      return `node-${id}`;
    },
    ensureSaved: async () => { ensureCalls++; },
  });

  assert.equal(retry.failedIndex, -1);
  assert.deepEqual(retry.savedIds, ["node-p1", "node-p2", "node-p3"]);
  // Neither p1 nor p2 was re-passed to bringScan!
  assert.deepEqual(brought, ["p1", "p2", "p3"]);
  assert.equal(computeProgress(retry.pages).remaining, 0);
});

test("savedIdsOf deduplicates identical content IDs while preserving order", () => {
  const a = { ...makePage("a"), status: "saved" as const, savedId: "same" };
  const b = { ...makePage("b"), status: "saved" as const, savedId: "same" };
  const c = { ...makePage("c"), status: "saved" as const, savedId: "other" };
  assert.deepEqual(savedIdsOf([a, b, c]), ["same", "other"]);
});

test("fileSeparateSheets: handles a single normal page and retries durability without duplicating", async () => {
  const pages = [makePage("solo")];
  const brought: string[] = [];
  let failEnsure = true;

  const first = await fileSeparateSheets(pages, "", {
    flatten: async (p) => p.source,
    readPage: async (b) => ({ text: await b.text(), by: "device" }),
    bringScan: async (b) => {
      const id = await b.text();
      brought.push(id);
      return `node-${id}`;
    },
    ensureSaved: async () => {
      if (failEnsure) throw Error("Storage temporarily busy");
    },
  });

  assert.equal(first.failedIndex, 0);
  assert.deepEqual(first.savedIds, []);
  assert.equal(first.pages[0].status, "failed");
  assert.equal(first.pages[0].committedId, "node-solo");

  failEnsure = false;
  const retry = await fileSeparateSheets(first.pages, "", {
    flatten: async (p) => p.source,
    readPage: async (b) => ({ text: await b.text(), by: "device" }),
    bringScan: async (b) => {
      const id = await b.text();
      brought.push(id);
      return `node-${id}`;
    },
    ensureSaved: async () => {},
  });

  assert.equal(retry.failedIndex, -1);
  assert.deepEqual(retry.savedIds, ["node-solo"]);
  assert.deepEqual(brought, ["solo"]);
});
