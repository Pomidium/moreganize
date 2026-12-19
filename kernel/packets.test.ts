import { test } from "node:test";
import assert from "node:assert/strict";
import { append, materialize, pen, type Event, type Log, type Node, type Op, type State } from "./log.ts";
import { batchFor, correctPackets, inferPackets, packetFor } from "./packets.ts";

function makeHarness() {
  let log: Log = new Map();
  const next = pen("dev-a");

  function commit(ops: Op[], actor: "user" | "agent" | "source" = "user", batch?: string): State {
    const events: Event[] = ops.map((op) => next(actor, op, batch));
    log = append(log, ...events);
    return materialize(log);
  }

  function addPage(
    id: string,
    opts: {
      kind?: string;
      title?: string;
      text?: string;
      meta?: Record<string, string>;
      fields?: Record<string, string>;
      tags?: string[];
    } = {},
  ): State {
    const node: Node = {
      id,
      kind: opts.kind ?? "scan",
      title: opts.title ?? `Scan ${id}`,
      text: opts.text ?? "",
      meta: opts.meta ?? { type: "image/jpeg" },
    };
    const ops: Op[] = [{ op: "add", node }];
    for (const [field, value] of Object.entries(opts.fields ?? {})) {
      ops.push({ op: "set", node: id, field, value });
    }
    for (const tag of opts.tags ?? []) {
      ops.push({ op: "tag", node: id, tag });
    }
    return commit(ops, "source");
  }

  return {
    get log() {
      return log;
    },
    state: () => materialize(log),
    commit,
    addPage,
    reload: () => materialize(new Map(log)),
  };
}

test("OCR Page X of Y joins consecutive pages and splits at end or Page 1 restart", () => {
  const h = makeHarness();
  h.addPage("p1", { text: "Biology Lab\nPage 1 of 3\nObserve the onion cells." });
  h.addPage("p2", { text: "Biology Lab\nPage 2 of 3\nRecord staining results." });
  h.addPage("p3", { text: "Biology Lab\nPage 3 of 3\nAnswer conclusion questions." });
  h.addPage("p4", { text: "Biology Quiz\nPage 1 of 2\nDefine osmosis." });
  h.addPage("p5", { text: "Biology Quiz\nPage 2 of 2\nCompare active transport." });

  const ops = inferPackets(h.state(), ["p1", "p2", "p3", "p4", "p5"]);
  const s = h.commit(ops, "agent", "infer-1");

  assert.deepEqual(packetFor(s, "p1"), ["p1", "p2", "p3"]);
  assert.deepEqual(packetFor(s, "p2"), ["p1", "p2", "p3"]);
  assert.deepEqual(packetFor(s, "p3"), ["p1", "p2", "p3"]);
  assert.deepEqual(packetFor(s, "p4"), ["p4", "p5"]);
  assert.deepEqual(packetFor(s, "p5"), ["p4", "p5"]);
  assert.deepEqual(batchFor(s, "p2"), ["p1", "p2", "p3", "p4", "p5"]);
});

test("continuation cues: (continued), numbered problem sequence, and sentence continuation join; restart at 1 splits", () => {
  const h = makeHarness();
  // Numbered problem sequence
  h.addPage("q1", { text: "Algebra Practice\n1. Solve 2x + 3 = 9\n2. Solve 4x - 1 = 15\n3. Factor x^2 - 9" });
  h.addPage("q2", { text: "4. Factor x^2 + 5x + 6\n5. Graph y = 2x - 1\n(continued)" });
  h.addPage("q3", { text: "(continued)\n6. Find the vertex of y = (x - 2)^2 + 3" });
  // Restart at 1 with a new worksheet title
  h.addPage("q4", { text: "Geometry Angle Review\n1. Find the complementary angle of 35 degrees.\n2. Identify vertical angles." });

  const s = h.commit(inferPackets(h.state(), ["q1", "q2", "q3", "q4"]), "agent");
  assert.deepEqual(packetFor(s, "q1"), ["q1", "q2", "q3"]);
  assert.deepEqual(packetFor(s, "q4"), ["q4"]);

  // Mid-sentence lowercase continuation
  h.addPage("s1", { text: "During the Industrial Revolution, factory production expanded rapidly across northern cities and" });
  h.addPage("s2", { text: "transformed how families worked and commuted every day." });
  const s2 = h.commit(inferPackets(h.state(), ["s1", "s2"]), "agent");
  assert.deepEqual(packetFor(s2, "s1"), ["s1", "s2"]);
});

test("shared worksheet headers join while distinct titles or conflicting classes stay separate", () => {
  const h = makeHarness();
  h.addPage("h1", { text: "Name: ____ Date: ____\nUnit 4: Quadratic Functions Worksheet\nGraph each parabola carefully." });
  h.addPage("h2", { text: "Name: ____ Date: ____\nUnit 4: Quadratic Functions Worksheet\nDetermine the axis of symmetry." });
  h.addPage("h3", { text: "AP US History Primary Source Analysis\nRead the Federalist Papers excerpt." });

  const s = h.commit(inferPackets(h.state(), ["h1", "h2", "h3"]), "agent");
  assert.deepEqual(packetFor(s, "h1"), ["h1", "h2"]);
  assert.deepEqual(packetFor(s, "h3"), ["h3"]);
});

test("informative filenames join sequences while generic camera/scan names stay separate", () => {
  const h = makeHarness();
  h.addPage("f1", { kind: "file", meta: { type: "image/png", name: "chem_titration_lab_p1.png" }, text: "" });
  h.addPage("f2", { kind: "file", meta: { type: "image/png", name: "chem_titration_lab_p2.png" }, text: "" });
  h.addPage("f3", { kind: "file", meta: { type: "image/jpeg", name: "spanish_vocab_front.jpg" }, text: "" });
  h.addPage("f4", { kind: "file", meta: { type: "image/jpeg", name: "spanish_vocab_back.jpg" }, text: "" });
  h.addPage("g1", { kind: "file", meta: { type: "image/jpeg", name: "IMG_0001.jpg" }, text: "Grocery list apples bread" });
  h.addPage("g2", { kind: "file", meta: { type: "image/jpeg", name: "IMG_0002.jpg" }, text: "Soccer practice schedule Tuesday" });

  const s = h.commit(inferPackets(h.state(), ["f1", "f2", "f3", "f4", "g1", "g2"]), "agent");
  assert.deepEqual(packetFor(s, "f1"), ["f1", "f2"]);
  assert.deepEqual(packetFor(s, "f3"), ["f3", "f4"]);
  assert.deepEqual(packetFor(s, "g1"), ["g1"]);
  assert.deepEqual(packetFor(s, "g2"), ["g2"]);
});

test("mixed stack separates unrelated documents while grouping multi-page packets in order", () => {
  const h = makeHarness();
  h.addPage("b1", { text: "AP Biology Cell Lab\nPage 1 of 2\nMicroscope setup.", tags: ["course/biology"] });
  h.addPage("b2", { text: "AP Biology Cell Lab\nPage 2 of 2\nSketch observations.", tags: ["course/biology"] });
  h.addPage("m1", { text: "Algebra 2 Systems Homework\n1. Solve by substitution\n2. Solve by elimination", tags: ["course/algebra-2"] });
  h.addPage("m2", { text: "3. Graph the system of inequalities\n4. Check the boundary line", tags: ["course/algebra-2"] });
  h.addPage("e1", { text: "Field Trip Permission Slip\nReturn signed form by Friday to Room 204." });

  const batch = ["b1", "b2", "m1", "m2", "e1"];
  const s = h.commit(inferPackets(h.state(), batch), "agent");

  assert.deepEqual(packetFor(s, "b1"), ["b1", "b2"]);
  assert.deepEqual(packetFor(s, "m1"), ["m1", "m2"]);
  assert.deepEqual(packetFor(s, "e1"), ["e1"]);
  for (const id of batch) {
    assert.deepEqual(batchFor(s, id), batch);
  }
});

test("ambiguity defaults conservatively to separate pages", () => {
  const h = makeHarness();
  // Same course, no page numbers, no shared header, no continuation cues
  h.addPage("a1", {
    title: "Scan 1",
    text: "Biology notes on enzymes and catalysts in digestion.",
    tags: ["course/biology"],
  });
  h.addPage("a2", {
    title: "Scan 2",
    text: "Biology reading summary on cell membranes and diffusion.",
    tags: ["course/biology"],
  });

  const s = h.commit(inferPackets(h.state(), ["a1", "a2"]), "agent");
  assert.deepEqual(packetFor(s, "a1"), ["a1"]);
  assert.deepEqual(packetFor(s, "a2"), ["a2"]);
});

test("learning from join correction changes inference on a similar future batch, not unrelated batches", () => {
  const h = makeHarness();
  // Batch 1: ambiguous Biology Cornell Notes (same class + shared header word + moderate overlap, below join threshold)
  h.addPage("n1", {
    text: "Biology Cornell Notes: Mitosis\nProphase condenses chromosomes and spindle fibers form.",
    tags: ["course/biology"],
  });
  h.addPage("n2", {
    text: "Biology Cornell Summary: Cytokinesis\nSpindle fibers retract as chromosomes separate into daughter cells.",
    tags: ["course/biology"],
  });

  let s = h.commit(inferPackets(h.state(), ["n1", "n2"]), "agent", "infer-b1");
  assert.deepEqual(packetFor(s, "n1"), ["n1"], "baseline should stay conservatively separate");
  assert.deepEqual(packetFor(s, "n2"), ["n2"]);

  // User corrects by joining n1 and n2
  s = h.commit(correctPackets(s, ["n1", "n2"], true), "user", "correct-join-1");
  assert.deepEqual(packetFor(s, "n1"), ["n1", "n2"]);

  // Batch 2: another similar Biology Cornell Notes pair should now infer JOIN
  h.addPage("n3", {
    text: "Biology Cornell Notes: Meiosis\nHomologous chromosomes pair up and crossing over exchanges genes.",
    tags: ["course/biology"],
  });
  h.addPage("n4", {
    text: "Biology Cornell Summary: Gametes\nHomologous chromosomes separate into haploid cells with varied genes.",
    tags: ["course/biology"],
  });
  s = h.commit(inferPackets(h.state(), ["n3", "n4"]), "agent", "infer-b2");
  assert.deepEqual(packetFor(s, "n3"), ["n3", "n4"], "learned rule should join similar future batch");

  // Batch 3: unrelated History / blank pages must NOT become globally always-join
  h.addPage("u1", { text: "World History Map Exercise\nLabel the trade routes across the Mediterranean.", tags: ["course/world-history"] });
  h.addPage("u2", { text: "World History Essay Rubric\nThesis statement and historical evidence.", tags: ["course/world-history"] });
  s = h.commit(inferPackets(h.state(), ["u1", "u2"]), "agent", "infer-b3");
  assert.deepEqual(packetFor(s, "u1"), ["u1"], "learning must not cause global always-join");
  assert.deepEqual(packetFor(s, "u2"), ["u2"]);
});

test("learning from split correction changes inference on a similar future batch, not unrelated shared headers", () => {
  const h = makeHarness();
  // Batch 1: Algebra 2 Daily Warmup sheets share an identical header -> inferred joined
  h.addPage("w1", {
    text: "Algebra 2 Daily Warmup\nSolve 3x - 5 = 16 and check your answer.",
    tags: ["course/algebra-2"],
  });
  h.addPage("w2", {
    text: "Algebra 2 Daily Warmup\nEvaluate f(4) for f(x) = 2x^2 - 3.",
    tags: ["course/algebra-2"],
  });

  let s = h.commit(inferPackets(h.state(), ["w1", "w2"]), "agent", "infer-w1");
  assert.deepEqual(packetFor(s, "w1"), ["w1", "w2"]);

  // User splits the daily warmups
  s = h.commit(correctPackets(s, ["w1"], false), "user", "correct-split-1");
  assert.deepEqual(packetFor(s, "w1"), ["w1"]);
  assert.deepEqual(packetFor(s, "w2"), ["w2"]);

  // Batch 2: future Algebra 2 Daily Warmups stay separate automatically
  h.addPage("w3", {
    text: "Algebra 2 Daily Warmup\nSimplify (2x^3)(4x^2).",
    tags: ["course/algebra-2"],
  });
  h.addPage("w4", {
    text: "Algebra 2 Daily Warmup\nFind the slope between (1, 2) and (5, 10).",
    tags: ["course/algebra-2"],
  });
  s = h.commit(inferPackets(h.state(), ["w3", "w4"]), "agent", "infer-w2");
  assert.deepEqual(packetFor(s, "w3"), ["w3"], "learned split should keep similar warmups separate");
  assert.deepEqual(packetFor(s, "w4"), ["w4"]);

  // Batch 3: unrelated Chemistry Lab with shared header STILL joins (not global always-split)
  h.addPage("c1", {
    text: "Chemistry Titration Lab Report\nMeasure 25 mL of HCl into the flask.",
    tags: ["course/chemistry"],
  });
  h.addPage("c2", {
    text: "Chemistry Titration Lab Report\nRecord the final burette volume at the endpoint.",
    tags: ["course/chemistry"],
  });
  s = h.commit(inferPackets(h.state(), ["c1", "c2"]), "agent", "infer-c1");
  assert.deepEqual(packetFor(s, "c1"), ["c1", "c2"], "unrelated subject shared header must still join");
});

test("reload and revert preserve and cleanly undo both membership and learned rules", () => {
  const h = makeHarness();
  h.addPage("w1", { text: "Algebra 2 Daily Warmup\nSimplify 5x + 2x.", tags: ["course/algebra-2"] });
  h.addPage("w2", { text: "Algebra 2 Daily Warmup\nSolve x/3 = 7.", tags: ["course/algebra-2"] });

  let s = h.commit(inferPackets(h.state(), ["w1", "w2"]), "agent", "b-infer");
  assert.deepEqual(packetFor(s, "w1"), ["w1", "w2"]);

  // User splits in batch "b-split"
  s = h.commit(correctPackets(s, ["w1"], false), "user", "b-split");
  assert.deepEqual(packetFor(s, "w1"), ["w1"]);

  // Reload from log: split membership and learned rule survive reload
  const reloaded = h.reload();
  assert.deepEqual(packetFor(reloaded, "w1"), ["w1"]);
  assert.deepEqual(batchFor(reloaded, "w1"), ["w1", "w2"]);

  // Revert "b-split": restores [w1, w2] AND removes the learned split rule
  s = h.commit([{ op: "revert", batch: "b-split" }], "user", "b-undo");
  assert.deepEqual(packetFor(s, "w1"), ["w1", "w2"]);

  // Now a new Algebra 2 Daily Warmup pair should infer JOIN again since split learning was reverted
  h.addPage("w3", { text: "Algebra 2 Daily Warmup\nFactor x^2 - 16.", tags: ["course/algebra-2"] });
  h.addPage("w4", { text: "Algebra 2 Daily Warmup\nGraph y = 3x + 1.", tags: ["course/algebra-2"] });
  s = h.commit(inferPackets(h.state(), ["w3", "w4"]), "agent", "b-infer-2");
  assert.deepEqual(packetFor(s, "w3"), ["w3", "w4"]);
});

test("corrections preserve ink/ids, explicit decision wins, existing membership is protected, and no cycles/duplicates", () => {
  const h = makeHarness();
  const inkA = '{"strokes":[{"points":[[10,10],[50,50]]}]}';
  const inkB = '{"strokes":[{"points":[[20,20],[60,60]]}]}';
  h.addPage("a", { text: "Page 1 of 2\nLab", fields: { markup: inkA, "at:home": "100,200" } });
  h.addPage("b", { text: "Page 2 of 2\nLab", fields: { markup: inkB, "at:home": "466,200" } });
  h.addPage("c", { text: "Page 1 of 2\nNotes" });
  h.addPage("d", { text: "Page 2 of 2\nNotes" });

  let s = h.commit(inferPackets(h.state(), ["a", "b"]), "agent");
  s = h.commit(inferPackets(s, ["c", "d"]), "agent");
  assert.deepEqual(packetFor(s, "a"), ["a", "b"]);
  assert.deepEqual(packetFor(s, "c"), ["c", "d"]);

  // Merging [b, c] merges their full packets [a, b] and [c, d] -> [a, b, c, d] without duplicates
  s = h.commit(correctPackets(s, ["b", "c", "b"], true), "user");
  assert.deepEqual(packetFor(s, "a"), ["a", "b", "c", "d"]);
  assert.deepEqual(packetFor(s, "d"), ["a", "b", "c", "d"]);

  // Ink and board positions are completely untouched
  assert.equal(s.fields.get("a")?.get("markup"), inkA);
  assert.equal(s.fields.get("b")?.get("markup"), inkB);
  assert.equal(s.fields.get("a")?.get("at:home"), "100,200");
  assert.equal(s.fields.get("b")?.get("at:home"), "466,200");

  // Split [a] splits the whole packet [a, b, c, d] into singletons and locks explicit decision
  s = h.commit(correctPackets(s, ["a"], false), "user");
  for (const id of ["a", "b", "c", "d"]) {
    assert.deepEqual(packetFor(s, id), [id]);
  }
  assert.equal(s.fields.get("a")?.get("markup"), inkA);
  assert.equal(s.fields.get("b")?.get("markup"), inkB);

  // Re-running inferPackets must respect explicit split (explicit decision wins!)
  const reInferOps = inferPackets(s, ["a", "b"]);
  assert.deepEqual(reInferOps, []);
  assert.deepEqual(packetFor(s, "a"), ["a"]);

  // Existing packet membership is protected when a new batch overlaps an existing member
  h.addPage("x", { text: "Page 1 of 2\nWorksheet" });
  h.addPage("y", { text: "Page 2 of 2\nWorksheet" });
  h.addPage("z", { text: "Page 3 of 3\nWorksheet" });
  s = h.commit(inferPackets(h.state(), ["x", "y"]), "agent");
  assert.deepEqual(packetFor(s, "x"), ["x", "y"]);
  s = h.commit(inferPackets(s, ["y", "z"]), "agent");
  assert.deepEqual(packetFor(s, "x"), ["x", "y"], "existing packet must not be corrupted");
  assert.deepEqual(packetFor(s, "z"), ["z"]);
});

test("idempotence for inferPackets and correctPackets", () => {
  const h = makeHarness();
  h.addPage("p1", { text: "Page 1 of 2\nChemistry" });
  h.addPage("p2", { text: "Page 2 of 2\nChemistry" });
  h.addPage("p3", { text: "Unrelated flyer" });

  let s = h.commit(inferPackets(h.state(), ["p1", "p2", "p3"]), "agent");
  assert.deepEqual(inferPackets(s, ["p1", "p2", "p3"]), [], "second inferPackets must emit no ops");

  s = h.commit(correctPackets(s, ["p1", "p3"], true), "user");
  assert.deepEqual(correctPackets(s, ["p1", "p3"], true), [], "second identical join must emit no ops");

  s = h.commit(correctPackets(s, ["p1"], false), "user");
  assert.deepEqual(correctPackets(s, ["p1"], false), [], "second identical split must emit no ops");
});

test("exclusions: non-page nodes, PDFs, text files, and missing ids are excluded safely", () => {
  const h = makeHarness();
  h.addPage("board1", { kind: "board", title: "Math Board", text: "Page 1 of 2" });
  h.addPage("nb1", { kind: "notebook", title: "Notebook", text: "Page 2 of 2" });
  h.addPage("mail1", { kind: "email", title: "Syllabus", text: "Page 1 of 2" });
  h.addPage("pdf1", { kind: "file", meta: { type: "application/pdf", name: "lab_p1.pdf" }, text: "Page 1 of 2" });
  h.addPage("pdf2", { kind: "file", meta: { type: "application/pdf", name: "lab_p2.pdf" }, text: "Page 2 of 2" });
  h.addPage("txt1", { kind: "file", meta: { type: "text/plain", name: "notes_p1.txt" }, text: "Page 1 of 2" });
  h.addPage("img1", { kind: "file", meta: { type: "image/jpeg", name: "lab_p1.jpg" }, text: "Page 1 of 2" });
  h.addPage("img2", { kind: "file", meta: { type: "image/jpeg", name: "lab_p2.jpg" }, text: "Page 2 of 2" });

  const s = h.commit(
    inferPackets(h.state(), ["board1", "nb1", "mail1", "pdf1", "pdf2", "txt1", "missing", "img1", "img2"]),
    "agent",
  );

  for (const excludedId of ["board1", "nb1", "mail1", "pdf1", "pdf2", "txt1", "missing"]) {
    assert.deepEqual(packetFor(s, excludedId), [excludedId]);
    assert.deepEqual(batchFor(s, excludedId), [excludedId]);
  }
  assert.deepEqual(packetFor(s, "img1"), ["img1", "img2"]);
  assert.deepEqual(batchFor(s, "img1"), ["img1", "img2"]);

  // Explicit join cannot absorb excluded nodes or fewer than 2 valid ids
  assert.deepEqual(correctPackets(s, ["board1", "img1"], true), []);
  assert.deepEqual(correctPackets(s, ["img1"], true), []);
  assert.deepEqual(correctPackets(s, ["missing1", "missing2"], true), []);
});

test("packetFor defends against corrupted or partial non-reciprocal packet fields", () => {
  const h = makeHarness();
  h.addPage("p1", { fields: { packet: JSON.stringify(["p1", "p1", "p2", "p3", "ghost"]) } });
  h.addPage("p2", { fields: { packet: JSON.stringify(["p1", "p2"]) } });
  h.addPage("p3", { fields: { packet: "" } }); // split concurrently on another device

  const s = h.state();
  assert.deepEqual(packetFor(s, "p1"), ["p1", "p2"]);
  assert.deepEqual(packetFor(s, "p2"), ["p1", "p2"]);
  assert.deepEqual(packetFor(s, "p3"), ["p3"]);
});

test("generic go-to-next-page footers and generic exam headers do not join unrelated subjects", () => {
  const h = makeHarness();
  h.addPage("calc1", {
    text: "FREE RESPONSE QUESTIONS\nSECTION 1\n1. Find the derivative and integral of f(x) = x^3 - 4x.\nGO ON TO THE NEXT PAGE.",
  });
  h.addPage("phys1", {
    text: "FREE RESPONSE QUESTIONS\nSECTION 1\n2. A 5 kg block slides with friction and normal force; find kinetic energy and momentum.\nGO ON TO THE NEXT PAGE.",
  });
  h.addPage("bio1", {
    text: "PRACTICE EXAM\nDuring mitosis, sister chromatids separate and cells continued to divide rapidly.\nContinued on next page",
  });
  h.addPage("alg1", {
    text: "PRACTICE EXAM\nx^2 + 5x + 6 = 0\nFactor the quadratic polynomial and find the vertex of the parabola.",
  });

  const s = h.commit(inferPackets(h.state(), ["calc1", "phys1", "bio1", "alg1"]), "agent");
  assert.deepEqual(packetFor(s, "calc1"), ["calc1"]);
  assert.deepEqual(packetFor(s, "phys1"), ["phys1"]);
  assert.deepEqual(packetFor(s, "bio1"), ["bio1"]);
  assert.deepEqual(packetFor(s, "alg1"), ["alg1"]);
});

test("low-quality camera OCR noise and equation starts do not trigger false joins", () => {
  const h = makeHarness();
  // Dropped period at bottom + equation/OCR noise at top of next page
  h.addPage("o1", {
    text: "Biology Notes\nMitochondria produce adenosine triphosphate during cellular respiration",
  });
  h.addPage("o2", {
    text: "f(x) = 3x^2 - 2x + 1\nSolve the quadratic equation and find the slope",
  });
  // Noisy camera fragment after a numbered question
  h.addPage("o3", {
    text: "1. Explain osmosis across the plasma membrane.\nGO ON TO THE NEXT PAGE.",
  });
  h.addPage("o4", {
    text: "| _ . ~ a b c\n2. |\n~ / =",
  });
  // Incidental cross-subject word inside a numbered word problem must not mislabel course
  h.addPage("o5", {
    text: "AP Biology\n1. Describe transcription and translation of mRNA in ribosomes.",
  });
  h.addPage("o6", {
    text: "2. In a biology experiment, factor the quadratic polynomial and graph the parabola vertex.",
  });

  const s = h.commit(inferPackets(h.state(), ["o1", "o2", "o3", "o4", "o5", "o6"]), "agent");
  for (const id of ["o1", "o2", "o3", "o4", "o5", "o6"]) {
    assert.deepEqual(packetFor(s, id), [id], `${id} should remain separate`);
  }
});

test("OCR-corrupted headings, running footers, and real continuations stay accurate", () => {
  const h = makeHarness();
  // Leading OCR noise + OCR-corrupted heading + continuing questions -> SHOULD join
  h.addPage("c1", {
    text: "| . _ ~\nAP Ca1cu1us AB\n1. Find the derivative of f(x) = 3x^2.\n2. Evaluate the integral from 0 to 4.\nGO ON TO THE NEXT PAGE.",
  });
  h.addPage("c2", {
    text: "3. A particle moves with velocity v(t) = 3t^2 - 6t; find acceleration and dy/dx.\n4. Find the antiderivative.\nGO ON TO THE NEXT PAGE.",
  });
  // Followed by Physics with OCR-corrupted heading in running footer -> MUST split
  h.addPage("p1", {
    text: "5. A 2 kg mass experiences friction on a ramp.\nCalculate the normal force.\nDraw a free body diagram.\nDetermine the net force.\nFind the kinetic energy.\nCompute the momentum.\nCheck conservation of energy.\nExplain the impulse.\nAP Phys1cs 1 Exam",
  });
  // Followed by Physics page 2 continuing question 6 -> SHOULD join with p1
  h.addPage("p2", {
    text: "6. A circuit with voltage 12 V and resistor 4 ohm carries steady current.\nAP Phys1cs 1 Exam",
  });

  const s = h.commit(inferPackets(h.state(), ["c1", "c2", "p1", "p2"]), "agent");
  assert.deepEqual(packetFor(s, "c1"), ["c1", "c2"]);
  assert.deepEqual(packetFor(s, "c2"), ["c1", "c2"]);
  assert.deepEqual(packetFor(s, "p1"), ["p1", "p2"]);
  assert.deepEqual(packetFor(s, "p2"), ["p1", "p2"]);
});

test('numbered exam footers support a shared subject but not an unrelated next exam',()=>{
  const h=makeHarness();
  for(const [id,course] of [['3','calculus'],['4','calculus'],['5','physics']])h.addPage(id,{text:`Problem\n${id} GO ON TO THE NEXT PAGE.`,tags:['course/'+course]});
  const s=h.commit(inferPackets(h.state(),['3','4','5']),'agent');
  assert.deepEqual(packetFor(s,'3'),['3','4']);
  assert.deepEqual(packetFor(s,'5'),['5']);
});
