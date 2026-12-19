import { test } from "node:test";
import assert from "node:assert/strict";
import { append, fingerprint, materialize, pen, type Log, type Node, type Op } from "./log.ts";
import { review } from "./learn.ts";
import { correctPackets, inferPackets } from "./packets.ts";
import { coUseOps, paperLinks } from "./paperLinks.ts";

const p = pen("links");

function scan(id: string, title: string, text: string, meta: Record<string, string> = {}): Node {
  return { id, kind: "scan", title, text, meta: { type: "image/jpeg", ...meta } };
}

function pdf(id: string, title: string, text: string, meta: Record<string, string> = {}): Node {
  return { id, kind: "file", title, text, meta: { name: id + ".pdf", type: "application/pdf", ...meta } };
}

function assignment(id: string, title: string, text: string, meta: Record<string, string> = {}): Node {
  return { id, kind: "assignment", title, text, meta };
}

function build(nodes: Node[], ops: Op[] = []): Log {
  let log: Log = new Map();
  log = append(log, ...nodes.map((node) => p("source", { op: "add", node })));
  if (ops.length) log = append(log, ...ops.map((op) => p("user", op)));
  return log;
}

test("returns related papers only, sorted 0..100, and ignores non-paper targets or invalid sources", () => {
  const nodes: Node[] = [
    scan("p1", "Titration Lab", "titration pH equivalence point", { course: "Chemistry" }),
    pdf("p2", "Titration Pre-Lab", "titration molarity acid base", { course: "Chemistry" }),
    assignment("a1", "Titration Lab Report", "Submit titration pH data", { course: "Chemistry" }),
    { id: "e1", kind: "email", title: "Titration Lab Reminder", text: "titration pH equivalence point", meta: { course: "Chemistry" } },
    { id: "b1", kind: "board", title: "Chemistry Board", text: "", meta: {} },
    { id: "t1", kind: "file", title: "Titration notes.txt", text: "titration pH equivalence point", meta: { name: "notes.txt", type: "text/plain" } },
  ];
  const log = build(nodes, [
    { op: "link", from: "p1", label: "for-assignment", to: "a1" },
    { op: "link", from: "p2", label: "for-assignment", to: "a1" },
    { op: "link", from: "e1", label: "about", to: "p1" },
    { op: "link", from: "t1", label: "about", to: "p1" },
  ]);
  const s = materialize(log);
  const before = fingerprint(s);
  const assoc = review(s);

  const fromPaper = paperLinks(s, "p1", assoc);
  assert.deepEqual(fromPaper.map((r) => r.id), ["p2"]);
  assert.equal(fromPaper[0].suggested, false);
  assert.ok(fromPaper[0].score >= 80 && fromPaper[0].score <= 100);
  assert.match(fromPaper[0].why, /Titration Lab Report/);

  const fromAssignment = paperLinks(s, "a1", assoc);
  assert.deepEqual(new Set(fromAssignment.map((r) => r.id)), new Set(["p1", "p2"]));
  for (const r of fromAssignment) {
    assert.equal(r.suggested, false);
    assert.ok(r.score >= 0 && r.score <= 100);
    assert.ok(r.why.length > 0);
  }

  assert.deepEqual(paperLinks(s, "missing", assoc), []);
  assert.deepEqual(paperLinks(s, "b1", assoc), []);
  assert.deepEqual(paperLinks(s, "e1", assoc), []);
  assert.equal(fingerprint(s), before);
});

test("distinguishes explicit packets (confirmed) from inferred packets (suggested)", () => {
  const nodes: Node[] = [
    scan("s1", "Mitosis Worksheet", "Biology Unit 3\nPage 1 of 2\n1. Define mitosis and spindle fibers.", { name: "bio_1.jpg" }),
    scan("s2", "Mitosis Worksheet", "Biology Unit 3\nPage 2 of 2\n2. Draw anaphase chromosomes.", { name: "bio_2.jpg" }),
  ];
  let log = build(nodes);
  const inferredOps = inferPackets(materialize(log), ["s1", "s2"]);
  log = append(log, ...inferredOps.map((op) => p("agent", op)));
  const inferredState = materialize(log);

  const inferredLinks = paperLinks(inferredState, "s1");
  assert.equal(inferredLinks.length, 1);
  assert.equal(inferredLinks[0].id, "s2");
  assert.equal(inferredLinks[0].suggested, true);
  assert.match(inferredLinks[0].why, /packet.*page 2 of 2/i);

  const confirmedOps = correctPackets(inferredState, ["s1", "s2"], true);
  log = append(log, ...confirmedOps.map((op) => p("user", op)));
  const confirmedState = materialize(log);

  const confirmedLinks = paperLinks(confirmedState, "s1");
  assert.equal(confirmedLinks.length, 1);
  assert.equal(confirmedLinks[0].id, "s2");
  assert.equal(confirmedLinks[0].suggested, false);
  assert.ok(confirmedLinks[0].score > inferredLinks[0].score);
  assert.match(confirmedLinks[0].why, /Next page in packet \(page 2 of 2\)/);
});

test("mixed upload batches are weak, never confirmed, and not proof of same class", () => {
  const nodes: Node[] = [
    scan("bio1", "Cell Cycle Notes", "mitosis spindle anaphase", { course: "Biology" }),
    scan("chem1", "Stoichiometry Sheet", "molar mass limiting reactant", { course: "Chemistry" }),
    scan("unk1", "Quick Capture", "illegible smudge", {}),
  ];
  const batchJson = JSON.stringify(["bio1", "chem1", "unk1"]);
  const log = build(nodes, [
    { op: "set", node: "bio1", field: "packetBatch", value: batchJson },
    { op: "set", node: "chem1", field: "packetBatch", value: batchJson },
    { op: "set", node: "unk1", field: "packetBatch", value: batchJson },
  ]);
  const s = materialize(log);
  const links = paperLinks(s, "bio1");

  const chemLink = links.find((l) => l.id === "chem1");
  const unkLink = links.find((l) => l.id === "unk1");
  assert.ok(chemLink);
  assert.ok(unkLink);
  assert.equal(chemLink.suggested, true);
  assert.equal(unkLink.suggested, true);
  assert.ok(chemLink.score <= 20, `expected weak mixed-batch conflict score, got ${chemLink.score}`);
  assert.ok(unkLink.score <= 25, `expected weak mixed-batch unknown score, got ${unkLink.score}`);
  assert.match(chemLink.why, /mixed batch/i);
  assert.match(chemLink.why, /different class/i);
});

test("matches shared unit, chapter, specific topics, and title within class while skipping generic noise and cross-class collisions", () => {
  const nodes: Node[] = [
    scan("c1", "Unit 4 Stoichiometry Practice", "molar mass limiting reactant stoichiometry", { course: "Chemistry" }),
    scan("c2", "Unit 4 Molar Conversions", "stoichiometry limiting reactant moles", { course: "Chemistry" }),
    scan("c3", "Chemistry Worksheet 1", "Name: Date: Period: Complete the problems below.", { course: "Chemistry" }),
    scan("c4", "Chemistry Worksheet 2", "Name: Date: Period: Complete the problems below.", { course: "Chemistry" }),
    scan("h1", "Unit 4 Civil War Causes", "emancipation proclamation reconstruction", { course: "History" }),
  ];
  const s = materialize(build(nodes));

  const c1Links = paperLinks(s, "c1");
  assert.equal(c1Links.length, 1);
  assert.equal(c1Links[0].id, "c2");
  assert.equal(c1Links[0].suggested, true);
  assert.ok(c1Links[0].score >= 60);
  assert.match(c1Links[0].why, /Unit 4|stoichiometry/i);

  // Generic worksheets in the same class should NOT link to each other
  const genericLinks = paperLinks(s, "c3");
  assert.deepEqual(genericLinks, []);

  // Unit 4 in History must NOT link to Unit 4 in Chemistry
  const h1Links = paperLinks(s, "h1");
  assert.deepEqual(h1Links, []);
});

test("incorporates associations matches and respects dismissals", () => {
  const nodes: Node[] = [
    scan("p1", "Lab Sheet", "buffer Henderson-Hasselbalch acetic acid", { course: "Chemistry", sender: "dr.lee@school.edu" }),
    scan("p2", "Reference Table", "acetic acid Ka values", { course: "Chemistry", sender: "dr.lee@school.edu" }),
    scan("p3", "Dismissed Sheet", "acetic acid Ka values", { course: "Chemistry", sender: "dr.lee@school.edu" }),
  ];
  const log = build(nodes, [
    { op: "set", node: "p1", field: "dismiss:p3", value: "1" },
  ]);
  const s = materialize(log);
  const assoc = review(s);

  const links = paperLinks(s, "p1", assoc);
  assert.ok(links.some((l) => l.id === "p2" && l.suggested === true));
  assert.ok(!links.some((l) => l.id === "p3"));
});

test("coUseOps learns idempotent used-together links without changing filing", () => {
  const nodes: Node[] = [
    scan("sheetB", "Chemistry Reference Sheet", "periodic table constants", { course: "Chemistry" }),
    scan("sheetA", "Lab 5 Calculations", "density experiment", { course: "Chemistry" }),
    { id: "board1", kind: "board", title: "Main", text: "", meta: {} },
  ];
  let log = build(nodes);
  const s0 = materialize(log);

  // Invalid inputs emit nothing
  assert.deepEqual(coUseOps(s0, "sheetA", "sheetA"), []);
  assert.deepEqual(coUseOps(s0, "sheetA", "missing"), []);
  assert.deepEqual(coUseOps(s0, "sheetA", "board1"), []);

  // Canonical order regardless of argument order
  const ops1 = coUseOps(s0, "sheetB", "sheetA");
  const ops2 = coUseOps(s0, "sheetA", "sheetB");
  assert.deepEqual(ops1, [{ op: "link", from: "sheetA", label: "used-together", to: "sheetB" }]);
  assert.deepEqual(ops1, ops2);

  // Apply and verify idempotency + confirmed link + unchanged tags
  const tagsBefore = [...(s0.tags.get("sheetA") ?? [])];
  log = append(log, ...ops1.map((op) => p("user", op)));
  const s1 = materialize(log);

  assert.deepEqual(coUseOps(s1, "sheetA", "sheetB"), []);
  assert.deepEqual(coUseOps(s1, "sheetB", "sheetA"), []);
  assert.deepEqual([...(s1.tags.get("sheetA") ?? [])], tagsBefore);

  const linksA = paperLinks(s1, "sheetA");
  const linksB = paperLinks(s1, "sheetB");
  assert.equal(linksA[0]?.id, "sheetB");
  assert.equal(linksA[0]?.suggested, false);
  assert.match(linksA[0]?.why ?? "", /Used together/);
  assert.equal(linksB[0]?.id, "sheetA");
  assert.equal(linksB[0]?.suggested, false);
});

test("explicit edges outrank inferred links and explain concrete edge types", () => {
  const nodes: Node[] = [
    scan("p1", "Unit 5 Waves Lab", "frequency wavelength diffraction", { course: "Physics" }),
    scan("p2", "Waves Lab Page 2", "diffraction grating", { course: "Physics" }),
    scan("p3", "Unit 5 Waves Review", "frequency wavelength diffraction", { course: "Physics" }),
    assignment("a1", "Waves Lab Report", "frequency wavelength diffraction", { course: "Physics" }),
    pdf("p4", "Waves Rubric", "grading rubric", { course: "Physics" }),
  ];
  const log = build(nodes, [
    { op: "link", from: "p2", label: "page-of", to: "p1" },
    { op: "link", from: "p4", label: "attached-to", to: "a1" },
  ]);
  const s = materialize(log);
  const assoc = review(s);

  const fromP1 = paperLinks(s, "p1", assoc);
  assert.equal(fromP1[0].id, "p2");
  assert.equal(fromP1[0].suggested, false);
  assert.match(fromP1[0].why, /Linked page/i);
  const p3Link = fromP1.find((l) => l.id === "p3");
  assert.ok(p3Link && p3Link.suggested === true && fromP1[0].score > p3Link.score);

  const fromAssign = paperLinks(s, "a1", assoc);
  assert.equal(fromAssign[0].id, "p4");
  assert.equal(fromAssign[0].suggested, false);
  assert.match(fromAssign[0].why, /Attached to this assignment/i);
  // Suggested papers matching the assignment should stay suggested=true
  const suggestedP1 = fromAssign.find((l) => l.id === "p1");
  assert.ok(suggestedP1 && suggestedP1.suggested === true);
});

test("non-mixed batch ranks adjacent sheet above non-adjacent sheet, still suggested", () => {
  const nodes: Node[] = [
    scan("b1", "Lab Sheet A", "notes", { course: "Biology" }),
    scan("b2", "Lab Sheet B", "notes", { course: "Biology" }),
    scan("b3", "Lab Sheet C", "notes", { course: "Biology" }),
  ];
  const batchJson = JSON.stringify(["b1", "b2", "b3"]);
  const log = build(nodes, [
    { op: "set", node: "b1", field: "packetBatch", value: batchJson },
    { op: "set", node: "b2", field: "packetBatch", value: batchJson },
    { op: "set", node: "b3", field: "packetBatch", value: batchJson },
  ]);
  const s = materialize(log);
  const links = paperLinks(s, "b1");
  assert.deepEqual(links.map((l) => l.id), ["b2", "b3"]);
  assert.equal(links[0].suggested, true);
  assert.equal(links[1].suggested, true);
  assert.ok(links[0].score > links[1].score);
});

test("bounds work on large libraries (no quadratic blowup) and caps output", () => {
  const nodes: Node[] = [];
  for (let i = 0; i < 600; i++) {
    nodes.push(scan(`w${i}`, `Chemistry Worksheet ${i}`, "Name: Date: Period: Complete the problems.", { course: "Chemistry" }));
  }
  for (let i = 0; i < 40; i++) {
    nodes.push(scan(`t${i}`, `Unit 2 Titration Lab ${i}`, "titration pH equivalence point", { course: "Chemistry" }));
  }
  const s = materialize(build(nodes));

  const start = performance.now();
  for (let i = 0; i < 100; i++) {
    const res = paperLinks(s, `w${i}`);
    assert.deepEqual(res, []);
  }
  const titr = paperLinks(s, "t0");
  const elapsed = performance.now() - start;

  assert.ok(titr.length > 0 && titr.length <= 24);
  for (let i = 1; i < titr.length; i++) {
    assert.ok(titr[i - 1].score >= titr[i].score);
  }
  assert.ok(elapsed < 1500, `expected bounded runtime, took ${elapsed.toFixed(1)}ms`);
});
