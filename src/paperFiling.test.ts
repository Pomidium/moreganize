import { test } from "node:test";
import assert from "node:assert/strict";
import { take, readSuggestion } from "./agent.ts";
import { memoryWorld } from "./memory.ts";
import { UsageLimitError } from "./limits.ts";
import {
  PAPER_FILING_PROMPT_ID,
  createPaperFiler,
  hasReadableText,
  parsePaperCourseReply,
  type PaperSnap,
} from "./paperFiling.ts";
import type { Ask, Reply, Settings } from "./providers.ts";
import { correction, review, type Associations } from "../kernel/learn.ts";
import { pair, type Node } from "../kernel/log.ts";

const baseSettings = (overrides: Partial<Settings> = {}): Settings => ({
  provider: "radius",
  baseUrl: "https://radius.pi.dev/v1",
  key: "test-key",
  model: "claude-sonnet-5-5",
  fastModel: "claude-haiku-5-5",
  googleClientId: "",
  autoFileAI: true,
  ...overrides,
});

const emptyAssociations = (overrides: Partial<Associations> = {}): Associations => ({
  hints: [],
  materials: new Map(),
  matches: new Map(),
  reasons: new Map(),
  questions: new Map(),
  ...overrides,
});

const paper = (id: string, title: string, text: string, kind: "scan" | "file" = "scan", meta: Record<string, string> = {}): Node => ({
  id,
  kind,
  title,
  text,
  meta,
});

test("cold start: assigns one validated high-confidence allowlisted course via model:true tag and survives background review", async () => {
  const seen: Ask[] = [];
  const w = memoryWorld(async (ask): Promise<Reply> => {
    seen.push(structuredClone(ask));
    return {
      text: JSON.stringify({
        course: "course/us-history",
        confidence: "high",
        quote: "Treaty of Ghent ended the conflict",
      }),
      calls: [],
    };
  });

  const node = paper(
    "p1",
    "Scan 1",
    "Notes on maritime impressment and how the Treaty of Ghent ended the conflict between Britain and America.",
  );
  await take(w, node, false);
  assert.equal(seen.length, 0, "take(w, node, false) must not call AI");

  let s = baseSettings();
  const filer = createPaperFiler({
    world: w,
    snap: () => ({ state: w.snap().state, associations: emptyAssociations(), neural: "ready" }),
    getSettings: () => s,
    initialDelayMs: 0,
    pollMs: 5,
    maxWaitMs: 50,
  });

  filer.enqueue(node.id);
  await filer.whenIdle();

  assert.equal(seen.length, 1);
  assert.equal(seen[0].tier, "fast");
  assert.deepEqual(seen[0].tools, []);
  assert.ok(seen[0].system.includes(PAPER_FILING_PROMPT_ID));

  const afterState = w.snap().state;
  assert.ok(afterState.tags.get("p1")?.has("course/us-history"));
  assert.ok(afterState.modelTags.has(pair("p1", "course/us-history")));

  // Verify the automatic model:true tag survives background review()
  const rev = review(afterState);
  assert.ok(
    !rev.ops.some((o) => o.op === "untag" && o.node === "p1" && o.tag === "course/us-history"),
    "review() must not untag a preserved model:true course tag",
  );
  assert.equal(rev.reasons.get(pair("p1", "course/us-history"))?.why, "AI suggestion");
  if (rev.ops.length) w.commit("agent", rev.ops, "learn:test");
  assert.ok(w.snap().state.tags.get("p1")?.has("course/us-history"), "tag remains after applying review ops");

  // Verify a user correction replaces/clears the model tag cleanly
  const corrOps = correction(w.snap().state, "p1", "Actually this is for world history");
  w.commit("user", corrOps);
  assert.ok(!w.snap().state.tags.get("p1")?.has("course/us-history"), "user about correction drops prior model tag");
});

test("grounding and abstention: rejects invented courses, low confidence, ungrounded quotes, and null", () => {
  const allow = new Set(["course/biology", "course/chemistry"]);
  const text = "Lab notes: observe cellular membranes and stain slides carefully.";

  assert.deepEqual(
    parsePaperCourseReply('{"course":"course/biology","confidence":"high","quote":"cellular membranes"}', allow, text),
    { course: "course/biology", quote: "cellular membranes" },
  );
  assert.deepEqual(
    parsePaperCourseReply('```json\n{"course":"course/biology","confidence":"high","quote":"CELLULAR   membranes"}\n```', allow, text),
    { course: "course/biology", quote: "CELLULAR   membranes" },
  );
  assert.equal(
    parsePaperCourseReply('{"course":"course/astronomy","confidence":"high","quote":"cellular membranes"}', allow, text),
    null,
    "unallowlisted course must abstain",
  );
  assert.equal(
    parsePaperCourseReply('{"course":"course/biology","confidence":"low","quote":"cellular membranes"}', allow, text),
    null,
    "low confidence must abstain",
  );
  assert.equal(
    parsePaperCourseReply('{"course":"course/biology","confidence":"high","quote":"mitochondria powerhouse"}', allow, text),
    null,
    "quote not present in paper text must abstain",
  );
  assert.equal(
    parsePaperCourseReply('{"course":null,"confidence":"low","quote":""}', allow, text),
    null,
    "explicit abstain returns null",
  );
  assert.equal(parsePaperCourseReply("not json at all", allow, text), null);
});

test("leverages existing courses, local candidates, and semantic link examples while rejecting quotes only in examples", async () => {
  const seen: Ask[] = [];
  const w = memoryWorld(async (ask): Promise<Reply> => {
    seen.push(structuredClone(ask));
    const prompt = ask.messages[0].role === "user" ? ask.messages[0].text : "";
    assert.ok(prompt.includes("course/ap-bio-period-2"), "existing custom course should be listed");
    assert.ok(prompt.includes("Cell Transport Review"), "semantic example title should be included");
    assert.ok(!prompt.includes("Dismissed Sheet"), "dismissed semantic link should be excluded");
    // Attempt to quote text from the semantic example instead of the target paper -> must be rejected
    return {
      text: JSON.stringify({
        course: "course/ap-bio-period-2",
        confidence: "high",
        quote: "osmotic gradient across phospholipid bilayer",
      }),
      calls: [],
    };
  });

  w.commit("source", [
    { op: "add", node: paper("ex1", "Cell Transport Review", "Notes on osmotic gradient across phospholipid bilayer.") },
    { op: "add", node: paper("ex2", "Dismissed Sheet", "Unrelated dismissed example text here.") },
  ]);
  w.commit("user", [
    { op: "tag", node: "ex1", tag: "course/ap-bio-period-2" },
    { op: "tag", node: "ex2", tag: "course/history" },
  ]);

  const target = paper("p2", "Scan 9", "Compare passive diffusion rates using dialysis tubing in warm and cold water.");
  await take(w, target, false);
  w.commit("user", [{ op: "set", node: "p2", field: "dismiss:ex2", value: "1" }]);

  const assoc = emptyAssociations({
    matches: new Map([
      [
        "p2",
        [
          { id: "ex1", score: 88, why: "similar meaning · on device" },
          { id: "ex2", score: 80, why: "similar meaning · on device" },
        ],
      ],
    ]),
  });

  const filer = createPaperFiler({
    world: w,
    snap: () => ({ state: w.snap().state, associations: assoc, neural: "ready" }),
    getSettings: () => baseSettings(),
    initialDelayMs: 0,
    pollMs: 5,
    maxWaitMs: 50,
  });

  filer.enqueue("p2");
  await filer.whenIdle();

  assert.equal(seen.length, 1);
  assert.ok(!w.snap().state.tags.get("p2")?.has("course/ap-bio-period-2"), "quote from semantic example must not validate");
});

test("eligibility gates: skips opt-out, user corrections, existing course, unreadable text, and userUntagged courses", async () => {
  let calls = 0;
  const w = memoryWorld(async (): Promise<Reply> => {
    calls++;
    return { text: '{"course":"course/chemistry","confidence":"high","quote":"acid base molarity"}', calls: [] };
  });

  // 1. User correction (about)
  const pAbout = paper("p-about", "Lab notes", "Measure acid base molarity carefully with a burette.", "scan", {
    about: "My custom description",
  });
  await take(w, pAbout, false);

  // 2. Unreadable / garbled text
  const pBlank = paper("p-blank", "IMG_0012.jpg", "12 34 .. ?");
  await take(w, pBlank, false);
  assert.equal(hasReadableText(w.snap().state, pBlank), false);

  // 3. Already has local course
  const pKnown = paper("p-known", "Biology Worksheet", "Mitosis and meiosis stages in eukaryotic cells.");
  await take(w, pKnown, false);
  assert.ok(w.snap().state.tags.get("p-known")?.has("course/biology"));

  // 4. Opt-out
  let curSettings = baseSettings({ autoFileAI: false });
  const filerOff = createPaperFiler({
    world: w,
    snap: () => ({ state: w.snap().state, associations: emptyAssociations(), neural: "ready" }),
    getSettings: () => curSettings,
    initialDelayMs: 0,
    pollMs: 5,
    maxWaitMs: 20,
  });
  const pEligible = paper("p-elig", "Scan 5", "Calculate the acid base molarity and record volume.", "scan");
  await take(w, pEligible, false);

  filerOff.enqueue("p-about");
  filerOff.enqueue("p-blank");
  filerOff.enqueue("p-known");
  filerOff.enqueue("p-elig");
  await filerOff.whenIdle();
  assert.equal(calls, 0, "none should call AI when opted out or ineligible");

  // Enable opt-out now, but test p-about, p-blank, p-known still skip
  curSettings = baseSettings({ autoFileAI: true });
  filerOff.enqueue("p-about");
  filerOff.enqueue("p-blank");
  filerOff.enqueue("p-known");
  await filerOff.whenIdle();
  assert.equal(calls, 0, "user-described, unreadable, and already-filed papers must not consult AI");

  // User explicitly untagged course/chemistry on p-elig -> rejected even if model proposes it
  w.commit("user", [{ op: "tag", node: "p-elig", tag: "course/chemistry" }]);
  w.commit("user", [{ op: "untag", node: "p-elig", tag: "course/chemistry", removes: [w.events.at(-1)!.id] }]);
  filerOff.enqueue("p-elig");
  await filerOff.whenIdle();
  assert.ok(!w.snap().state.tags.get("p-elig")?.has("course/chemistry"), "userUntagged course must never be re-applied");
});

test("defers until local filing and semantic suggestions settle", async () => {
  let calledAt = 0;
  let settledAt = 0;
  const w = memoryWorld(async (): Promise<Reply> => {
    calledAt = Date.now();
    return {
      text: JSON.stringify({
        course: "course/economics",
        confidence: "high",
        quote: "marginal utility and opportunity cost",
      }),
      calls: [],
    };
  });

  const node = paper("p-defer", "Scan 7", "Graph marginal utility and opportunity cost curves for two goods.");
  await take(w, node, false);

  let snapState: PaperSnap = { state: w.snap().state, associations: undefined, neural: "pending" };
  const filer = createPaperFiler({
    world: w,
    snap: () => ({ ...snapState, state: w.snap().state }),
    getSettings: () => baseSettings(),
    initialDelayMs: 5,
    pollMs: 10,
    maxWaitMs: 300,
  });

  filer.enqueue("p-defer");
  setTimeout(() => {
    settledAt = Date.now();
    snapState = { state: w.snap().state, associations: emptyAssociations(), neural: "ready" };
  }, 40);

  await filer.whenIdle();
  assert.ok(settledAt > 0 && calledAt >= settledAt, "should wait for associations and neural to settle before calling AI");
  assert.ok(w.snap().state.tags.get("p-defer")?.has("course/economics"));
});

test("ignores stale replies on in-flight user correction, course tag, opt-out, or provider change", async () => {
  type Scenario = "correction" | "userTag" | "optOut" | "providerChange";
  for (const scenario of ["correction", "userTag", "optOut", "providerChange"] as Scenario[]) {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let started!: () => void;
    const onStart = new Promise<void>((r) => { started = r; });

    let curSettings = baseSettings();
    const w = memoryWorld(async (): Promise<Reply> => {
      started();
      await gate;
      return {
        text: JSON.stringify({
          course: "course/psychology",
          confidence: "high",
          quote: "operant reinforcement schedules",
        }),
        calls: [],
      };
    });

    const node = paper("p-race", "Scan 8", "Compare operant reinforcement schedules in behavioral experiments.");
    await take(w, node, false);

    const filer = createPaperFiler({
      world: w,
      snap: () => ({ state: w.snap().state, associations: emptyAssociations(), neural: "ready" }),
      getSettings: () => curSettings,
      initialDelayMs: 0,
      pollMs: 5,
      maxWaitMs: 20,
    });

    filer.enqueue("p-race");
    await onStart;

    if (scenario === "correction") {
      w.commit("user", correction(w.snap().state, "p-race", "This is actually sociology"));
    } else if (scenario === "userTag") {
      w.commit("user", [{ op: "tag", node: "p-race", tag: "course/sociology" }]);
    } else if (scenario === "optOut") {
      curSettings = baseSettings({ autoFileAI: false });
    } else if (scenario === "providerChange") {
      curSettings = baseSettings({ key: "different-key" });
    }

    release();
    await filer.whenIdle();

    assert.ok(
      !w.snap().state.tags.get("p-race")?.has("course/psychology"),
      `stale reply must be ignored on ${scenario}`,
    );
  }
});

test("bounded serial queue and UsageLimitError stop cleanly without blocking", async () => {
  let active = 0;
  let maxActive = 0;
  const order: string[] = [];

  const w = memoryWorld(async (ask): Promise<Reply> => {
    active++;
    maxActive = Math.max(maxActive, active);
    const text = ask.messages[0].role === "user" ? ask.messages[0].text : "";
    const match = text.match(/marker-(\d+)/);
    const id = match ? match[1] : "?";
    order.push(id);
    await new Promise((r) => setTimeout(r, 15));
    active--;
    if (id === "2") throw new UsageLimitError("Daily AI limit reached.");
    return { text: '{"course":null,"confidence":"low","quote":""}', calls: [] };
  });

  for (let i = 1; i <= 5; i++) {
    await take(w, paper(`p${i}`, `Scan ${i}`, `Readable study notes about marker-${i} and classroom concepts.`), false);
  }

  const filer = createPaperFiler({
    world: w,
    snap: () => ({ state: w.snap().state, associations: emptyAssociations(), neural: "ready" }),
    getSettings: () => baseSettings(),
    initialDelayMs: 0,
    pollMs: 5,
    maxWaitMs: 20,
    maxQueue: 3,
  });

  // Enqueue 5 items: 1 starts immediately, 2..4 fit in queue (maxQueue=3), 5 is dropped by bound.
  // When item 2 throws UsageLimitError, 3 and 4 are cleared and not attempted.
  for (let i = 1; i <= 5; i++) filer.enqueue(`p${i}`);
  assert.ok(filer.pending() <= 4, "queue should be bounded");
  await filer.whenIdle();

  assert.equal(maxActive, 1, "must execute strictly serially");
  assert.deepEqual(order, ["1", "2"], "UsageLimitError should halt remaining queued items");
});

test("preserves opt-in background reminder suggestions for papers without duplicate AI filing", async () => {
  const seen: Ask[] = [];
  const w = memoryWorld(async (ask): Promise<Reply> => {
    seen.push(structuredClone(ask));
    if (ask.system.includes(PAPER_FILING_PROMPT_ID)) {
      return {
        text: JSON.stringify({
          course: "course/us-history",
          confidence: "high",
          quote: "Treaty of Ghent notes",
        }),
        calls: [],
      };
    }
    if (ask.tools.some((t) => t.name === "propose")) {
      return {
        text: "",
        calls: [
          {
            id: "c1",
            name: "propose",
            args: {
              title: "Bring signed permission slip",
              due: "2026-12-10T08:00:00",
              quote: "bring signed slip by Thursday",
            },
          },
        ],
      };
    }
    return { text: "", calls: [] };
  });

  // Paper 1: missing course + dated -> 1 course second opinion + 1 reminder suggestion
  const p1 = paper("p-dated", "Scan 10", "Treaty of Ghent notes; bring signed slip by Thursday morning.");
  await take(w, p1, false);

  // Paper 2: local course already known + dated -> 0 course second opinion + 1 reminder suggestion
  const p2 = paper("p-known-dated", "Biology Worksheet", "Mitosis lab sheet; bring signed slip by Thursday morning.");
  await take(w, p2, false);
  assert.ok(w.snap().state.tags.get("p-known-dated")?.has("course/biology"));

  const filer = createPaperFiler({
    world: w,
    snap: () => ({ state: w.snap().state, associations: emptyAssociations(), neural: "ready" }),
    getSettings: () => baseSettings(),
    initialDelayMs: 0,
    pollMs: 5,
    maxWaitMs: 20,
  });

  filer.enqueue("p-dated");
  filer.enqueue("p-known-dated");
  await filer.whenIdle();

  assert.equal(
    seen.filter((a) => a.system.includes(PAPER_FILING_PROMPT_ID)).length,
    1,
    "course second opinion called only once (for p-dated, not p-known-dated)",
  );
  assert.equal(
    seen.filter((a) => a.tools.some((t) => t.name === "file")).length,
    0,
    "must not duplicate old agent file tool",
  );
  assert.equal(
    seen.filter((a) => a.tools.some((t) => t.name === "propose")).length,
    2,
    "opt-in reminder suggestion runs for both dated papers",
  );
  assert.ok(w.snap().state.tags.get("p-dated")?.has("course/us-history"));
  assert.equal(readSuggestion(w.snap().state.fields.get("p-dated")?.get("suggest"))?.title, "Bring signed permission slip");
  assert.equal(readSuggestion(w.snap().state.fields.get("p-known-dated")?.get("suggest"))?.title, "Bring signed permission slip");
});
