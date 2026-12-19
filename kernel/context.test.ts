import { test } from "node:test";
import assert from "node:assert/strict";
import { append, materialize, type Event, type Log, type Node, type Op } from "./log.ts";
import { deadlineContext, STALE_DAYS, STALE_MS } from "./context.ts";
import { bucket, DAY, reminders } from "./rules.ts";
import { grouped, initial, library } from "./library.ts";
import { organize } from "./organizer.ts";
import { retrieve } from "./retrieve.ts";

let seq = 0;
function pen(device = "d") {
  return (actor: "user" | "source", op: Op, batch?: string): Event => ({
    id: `${device}:${++seq}`,
    stamp: [seq, device],
    actor,
    ...(batch ? { batch } : {}),
    ...op,
  });
}

function assignment(
  id: string,
  title: string,
  due: number,
  extra: Partial<Node> & { course?: string } = {},
): Node {
  const { course = "Physics", meta = {}, text = "", ...rest } = extra;
  return {
    id,
    kind: "assignment",
    title,
    text,
    meta: { due: String(due), ...(course ? { course } : {}), ...meta },
    ...rest,
  };
}

const NOW = new Date(2026, 11, 10, 14, 0, 0).getTime();
const DAY_END = new Date(2026, 11, 10, 23, 59, 59, 999).getTime();

test("ambiguous recurring past school assignment is kept as Needs context across reminders, library, organizer and retrieve", () => {
  const p = pen();
  const due = NOW - 3 * DAY;
  const node = assignment("classroom:101:w1", "Project Week Report", due, { course: "Engineering" });
  const log = append(new Map(), p("source", { op: "add", node }));
  const s = materialize(log);

  // Bucket policy itself is preserved unchanged.
  assert.equal(bucket(due, NOW, DAY_END, false), "overdue");

  const ctx = deadlineContext(s, node.id, NOW);
  assert.equal(ctx.uncertain, true);
  assert.ok(ctx.known.includes("Engineering"));
  assert.ok(ctx.unknown.length > 0);

  const rem = reminders(s, NOW, DAY_END);
  assert.deepEqual(rem.context, [node.id]);
  assert.deepEqual(rem.overdue, []);
  assert.deepEqual(rem.today, []);
  assert.deepEqual(rem.none, []);

  const lib = library(s, undefined, NOW);
  assert.equal(lib.get(node.id)?.status, "Needs context");
  const deadlinesView = grouped(lib, { ...initial, view: "Deadlines" });
  assert.deepEqual(deadlinesView.labels, ["Needs context"]);
  const assignmentsView = grouped(lib, { ...initial, view: "Assignments" });
  assert.deepEqual(assignmentsView.labels, ["Open"]);

  const org = organize(s, NOW);
  const all = org.groups.get("All items")!;
  assert.equal(all.length, 1);
  assert.equal(all[0].status, "Needs context");
  assert.equal(all[0].today, false);
  assert.deepEqual(org.groups.get("Today"), []);

  assert.deepEqual(retrieve(all, "is:overdue", NOW), []);
  assert.deepEqual(retrieve(all, "is:today", NOW), []);
  assert.deepEqual(retrieve(all, "is:open", NOW).map((x) => x.id), [node.id]);
  assert.deepEqual(retrieve(all, '"needs context"', NOW).map((x) => x.id), [node.id]);
});

test("deadlineConfirmed explicitly confirms still due, dismissed closes previous work, and undo/due changes re-evaluate", () => {
  const p = pen();
  const due = NOW - 5 * DAY;
  const node = assignment("classroom:101:pwr", "Project Week Report", due, { course: "Design" });
  const base = append(new Map(), p("source", { op: "add", node }));

  // Confirming with deadlineConfirmed === String(due) restores Overdue everywhere.
  const confirmedLog = append(
    base,
    p("user", { op: "set", node: node.id, field: "deadlineConfirmed", value: String(due) }, "confirm-1"),
  );
  const confirmed = materialize(confirmedLog);
  const ctxConfirmed = deadlineContext(confirmed, node.id, NOW);
  assert.equal(ctxConfirmed.uncertain, false);
  assert.equal(ctxConfirmed.unknown, "");
  assert.deepEqual(reminders(confirmed, NOW, DAY_END).overdue, [node.id]);
  assert.deepEqual(reminders(confirmed, NOW, DAY_END).context, []);
  assert.equal(library(confirmed, undefined, NOW).get(node.id)?.status, "Overdue");
  const orgConfirmed = organize(confirmed, NOW);
  assert.equal(orgConfirmed.groups.get("Today")!.map((x) => x.id).includes(node.id), true);
  assert.deepEqual(retrieve(orgConfirmed.groups.get("All items")!, "is:overdue", NOW).map((x) => x.id), [node.id]);

  // Reverting the confirmation restores Needs context.
  const reverted = materialize(append(confirmedLog, p("user", { op: "revert", batch: "confirm-1" })));
  assert.equal(deadlineContext(reverted, node.id, NOW).uncertain, true);
  assert.deepEqual(reminders(reverted, NOW, DAY_END).context, [node.id]);
  assert.equal(organize(reverted, NOW).groups.get("Today")!.length, 0);

  // If the source later changes the due date, an old deadlineConfirmed no longer applies.
  const newDue = NOW - 2 * DAY;
  const updated = materialize(
    append(confirmedLog, p("source", { op: "add", node: { ...node, meta: { ...node.meta, due: String(newDue) } } })),
  );
  assert.equal(deadlineContext(updated, node.id, NOW).uncertain, true);

  // Dismissing previous work closes it cleanly (never done).
  const dismissed = materialize(
    append(base, p("user", { op: "set", node: node.id, field: "dismissed", value: "1" })),
  );
  const ctxDismissed = deadlineContext(dismissed, node.id, NOW);
  assert.equal(ctxDismissed.uncertain, false);
  assert.equal(ctxDismissed.unknown, "");
  assert.deepEqual(reminders(dismissed, NOW, DAY_END).none, [node.id]);
  assert.deepEqual(reminders(dismissed, NOW, DAY_END).context, []);
  assert.equal(library(dismissed, undefined, NOW).get(node.id)?.status, "Dismissed");
  const orgDismissed = organize(dismissed, NOW);
  assert.equal(orgDismissed.groups.get("All items")![0].done, false);
  assert.equal(orgDismissed.groups.get("All items")![0].status, "Dismissed");
});

test("stale threshold (30+ days) flags old unconfirmed assignments while recent ordinary work stays Overdue", () => {
  const p = pen();
  const recentDue = NOW - (STALE_DAYS - 1) * DAY;
  const staleDue = NOW - STALE_DAYS * DAY;
  const recent = assignment("a:recent", "Cell lab report", recentDue, { course: "Biology" });
  const stale = assignment("a:stale", "Essay: causes of the Revolution", staleDue, { course: "US History" });
  const s = materialize(append(new Map(), p("source", { op: "add", node: recent }), p("source", { op: "add", node: stale })));

  const rCtx = deadlineContext(s, recent.id, NOW);
  assert.equal(rCtx.uncertain, false);
  assert.equal(rCtx.unknown, "");

  const sCtx = deadlineContext(s, stale.id, NOW);
  assert.equal(sCtx.uncertain, true);
  assert.ok(sCtx.known.includes("30 days ago"));
  assert.ok(sCtx.unknown.length > 0);

  const rem = reminders(s, NOW, DAY_END);
  assert.deepEqual(rem.overdue, [recent.id]);
  assert.deepEqual(rem.context, [stale.id]);

  // Deadlines view orders Overdue before Needs context.
  const deadlines = grouped(library(s, undefined, NOW), { ...initial, view: "Deadlines" });
  assert.deepEqual(deadlines.labels, ["Overdue", "Needs context"]);
});

test("newer same assignment in the same course flags the older one, without affecting other courses or numbered series", () => {
  const p = pen();
  const oldSame = assignment("classroom:1:old", "Lab Notebook Check", NOW - 2 * DAY, { course: "Biology" });
  const newSame = assignment("classroom:1:new", "Lab Notebook Check", NOW + 5 * DAY, { course: "Biology" });
  const otherCourseOld = assignment("classroom:2:old", "Lab Notebook Check", NOW - 2 * DAY, { course: "Chemistry" });
  const hw1 = assignment("classroom:1:hw1", "Homework 1", NOW - 2 * DAY, { course: "Biology" });
  const hw2 = assignment("classroom:1:hw2", "Homework 2", NOW + 5 * DAY, { course: "Biology" });

  const base = append(
    new Map(),
    p("source", { op: "add", node: oldSame }),
    p("source", { op: "add", node: newSame }),
    p("source", { op: "add", node: otherCourseOld }),
    p("source", { op: "add", node: hw1 }),
    p("source", { op: "add", node: hw2 }),
  );
  const s = materialize(base);

  const ctx = deadlineContext(s, oldSame.id, NOW);
  assert.equal(ctx.uncertain, true);
  assert.ok(ctx.known.includes("newer"));
  assert.ok(ctx.unknown.length > 0);

  assert.equal(deadlineContext(s, newSame.id, NOW).uncertain, false);
  assert.equal(deadlineContext(s, otherCourseOld.id, NOW).uncertain, false);
  assert.equal(deadlineContext(s, hw1.id, NOW).uncertain, false);

  const rem = reminders(s, NOW, DAY_END);
  assert.deepEqual(rem.context, [oldSame.id]);
  assert.deepEqual(rem.overdue.sort(), [hw1.id, otherCourseOld.id].sort());
  assert.deepEqual(rem.week.sort(), [hw2.id, newSame.id].sort());

  // Dismissing the newer copy clears the duplicate-series reason on the older one.
  const sDismissed = materialize(
    append(base, p("user", { op: "set", node: newSame.id, field: "dismissed", value: "1" })),
  );
  assert.equal(deadlineContext(sDismissed, oldSame.id, NOW).uncertain, false);
});

test("done, dismissed, user-set deadlines, personal tasks and future assignments stay normal", () => {
  const p = pen();
  const oldDue = NOW - 45 * DAY;
  const futureDue = NOW + 2 * DAY;

  const doneNode = assignment("a:done", "Project Week Report", oldDue);
  const userDueNode = assignment("a:user-due", "Project Week Report", oldDue);
  const futureNode = assignment("a:future", "Project Week Report", futureDue);
  const personalReminder: Node = {
    id: "r:1",
    kind: "reminder",
    title: "Project Week Report",
    text: "",
    meta: { due: String(oldDue) },
  };
  const personalNote: Node = {
    id: "n:1",
    kind: "note",
    title: "Project Week Report",
    text: "",
    meta: {},
  };

  const log: Log = append(
    new Map(),
    p("source", { op: "add", node: doneNode }),
    p("user", { op: "set", node: doneNode.id, field: "done", value: "1" }),
    p("source", { op: "add", node: userDueNode }),
    p("user", { op: "set", node: userDueNode.id, field: "due", value: String(oldDue) }),
    p("source", { op: "add", node: futureNode }),
    p("user", { op: "add", node: personalReminder }),
    p("user", { op: "add", node: personalNote }),
    p("user", { op: "set", node: personalNote.id, field: "due", value: String(oldDue) }),
  );
  const s = materialize(log);

  for (const id of [doneNode.id, userDueNode.id, futureNode.id, personalReminder.id, personalNote.id]) {
    const ctx = deadlineContext(s, id, NOW);
    assert.equal(ctx.uncertain, false, `expected ${id} to be clear`);
    assert.equal(ctx.unknown, "", `expected empty unknown for ${id}`);
  }

  const rem = reminders(s, NOW, DAY_END);
  assert.deepEqual(rem.context, []);
  assert.deepEqual(rem.overdue.sort(), [personalNote.id, personalReminder.id, userDueNode.id].sort());
  assert.deepEqual(rem.week, [futureNode.id]);
  assert.deepEqual(rem.none, [doneNode.id]);
});

test("organizer caches invalidate across same-day stale boundary and cross-node newer assignment changes", () => {
  const p = pen();
  const baseClock = new Date(2026, 11, 10, 10, 0, 0).getTime();
  // Becomes stale at 12:00:00 on the same local calendar day.
  const dueForNoonStale = new Date(2026, 11, 10, 12, 0, 0).getTime() - STALE_MS;
  const a1 = assignment("classroom:9:a1", "Optics Worksheet", dueForNoonStale, { course: "Physics" });
  const a2 = assignment("classroom:9:a2", "Lab Journal", baseClock - 2 * DAY, { course: "Physics" });

  const log1 = append(new Map(), p("source", { op: "add", node: a1 }), p("source", { op: "add", node: a2 }));
  const s1 = materialize(log1);

  // At 11:59:59, a1 is not yet 30 days old -> Overdue & in Today.
  const beforeNoon = new Date(2026, 11, 10, 11, 59, 59).getTime();
  const orgBefore = organize(s1, beforeNoon);
  assert.equal(orgBefore.groups.get("All items")!.find((x) => x.id === a1.id)?.status, "Overdue");
  assert.equal(orgBefore.groups.get("Today")!.some((x) => x.id === a1.id), true);

  // At 12:00:00 (same day, same State object!), a1 crosses the 30-day threshold -> Needs context.
  const atNoon = new Date(2026, 11, 10, 12, 0, 0).getTime();
  const orgAtNoon = organize(s1, atNoon);
  assert.equal(orgAtNoon.groups.get("All items")!.find((x) => x.id === a1.id)?.status, "Needs context");
  assert.equal(orgAtNoon.groups.get("Today")!.some((x) => x.id === a1.id), false);

  // Moving clock back before noon invalidates cache again -> Overdue.
  const orgBack = organize(s1, beforeNoon);
  assert.equal(orgBack.groups.get("All items")!.find((x) => x.id === a1.id)?.status, "Overdue");

  // Cross-node invalidation: adding a newer "Lab Journal" in the same course updates a2 even though a2 itself did not change.
  const a2Newer = assignment("classroom:9:a2b", "Lab Journal", baseClock + 3 * DAY, { course: "Physics" });
  const s2 = materialize(append(log1, p("source", { op: "add", node: a2Newer })));
  const orgWithNewer = organize(s2, beforeNoon);
  assert.equal(orgWithNewer.groups.get("All items")!.find((x) => x.id === a2.id)?.status, "Needs context");
  assert.equal(orgWithNewer.groups.get("Today")!.some((x) => x.id === a2.id), false);
});
