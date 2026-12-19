// Run: node --test kernel/meaning.test.ts   (from the moreganize folder)
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Node } from "./log.ts";
import { features, explicitCourses, teacherKey, documentHeadingCourses } from "./meaning.ts";

function makeNode(overrides: Partial<Node> = {}): Node {
  return {
    id: "n1",
    kind: "note",
    title: "",
    text: "",
    meta: {},
    ...overrides,
  };
}

test("features: returns unique semantic concept and entity keys, never raw words", () => {
  const photo = features(makeNode({ title: "Leaf lab", text: "Photosynthesis in chloroplasts using chlorophyll and Calvin cycle" }), "");
  assert.ok(photo.includes("concept:photosynthesis"));
  assert.equal(new Set(photo).size, photo.length);
  for (const k of photo) {
    assert.ok(/^(concept|subject|teacher):[a-z0-9-]+$/.test(k), `expected namespaced key, got ${k}`);
  }

  const atp = features(makeNode({ text: "ATP production in the cell" }), "");
  const mito = features(makeNode({ text: "Mitochondria perform cellular respiration via the Krebs cycle" }), "");
  assert.ok(atp.includes("concept:cellular-respiration"));
  assert.ok(mito.includes("concept:cellular-respiration"));

  const mitosisA = features(makeNode({ text: "mitosis spindle fibers align chromosomes in metaphase" }), "");
  const mitosisB = features(makeNode({ text: "cell division cytokinesis and sister chromatids" }), "");
  assert.ok(mitosisA.includes("concept:cell-division"));
  assert.ok(mitosisB.includes("concept:cell-division"));

  // Synonyms across other subjects
  const quadA = features(makeNode({ text: "factor the quadratic to find roots" }), "");
  const quadB = features(makeNode({ text: "parabola vertex and discriminant" }), "");
  assert.ok(quadA.includes("concept:quadratics"));
  assert.ok(quadB.includes("concept:quadratics"));

  const chemA = features(makeNode({ text: "acid base titration with burette endpoint" }), "");
  const chemB = features(makeNode({ text: "pH buffer neutralization indicator" }), "");
  assert.ok(chemA.includes("concept:acids-bases"));
  assert.ok(chemB.includes("concept:acids-bases"));
});

test("features: generic schoolwork filler produces no false-positive concept keys", () => {
  const filler = features(makeNode({ title: "Worksheet 4", text: "due friday chapter review please read notes page unit" }), "");
  assert.deepEqual(filler, []);
});

test("features: includes teacher and sender identity keys", () => {
  const email = makeNode({
    kind: "email",
    title: "Lab reminder",
    text: "Bring your microscope notes on mitosis",
    meta: { sender: "mr.chen@school.org" },
  });
  const f = features(email, "");
  assert.ok(f.includes("teacher:chen"));
  assert.ok(f.includes("concept:cell-division"));
  assert.ok(f.includes("concept:cell-structure"));
});

test("features: nonempty description completely overrides node title, text, and metadata", () => {
  const n = makeNode({
    kind: "email",
    title: "Biology photosynthesis",
    text: "ATP mitochondria mitosis",
    meta: { sender: "mr.chen@school.org", course: "Biology" },
  });
  const f = features(n, "Chemistry titration lab from Mrs. Patel");
  assert.ok(f.includes("subject:chemistry"));
  assert.ok(f.includes("concept:acids-bases"));
  assert.ok(f.includes("teacher:patel"));
  assert.ok(!f.includes("teacher:chen"));
  assert.ok(!f.includes("subject:biology"));
  assert.ok(!f.includes("concept:photosynthesis"));
  assert.ok(!f.includes("concept:cellular-respiration"));
  assert.ok(!f.includes("concept:cell-division"));

  // Whitespace-only description does NOT override
  const fallback = features(n, "   ");
  assert.ok(fallback.includes("teacher:chen"));
  assert.ok(fallback.includes("subject:biology"));
  assert.ok(fallback.includes("concept:photosynthesis"));
});

test("features: respects negations in description", () => {
  const f = features(makeNode(), "not biology or mitosis, chemistry titration instead");
  assert.ok(f.includes("subject:chemistry"));
  assert.ok(f.includes("concept:acids-bases"));
  assert.ok(!f.includes("subject:biology"));
  assert.ok(!f.includes("concept:cell-division"));
});

test("explicitCourses: returns course/... only for explicitly stated subjects", () => {
  assert.deepEqual(explicitCourses("Biology lab report"), ["course/biology"]);
  assert.deepEqual(explicitCourses("AP Bio homework"), ["course/biology"]);
  assert.deepEqual(explicitCourses("Honors Algebra 2 worksheet"), ["course/algebra-2"]);
  assert.deepEqual(explicitCourses("AP US History essay"), ["course/us-history"]);
  assert.deepEqual(explicitCourses("Computer Science recursion lab"), ["course/computer-science"]);

  // Concepts without an explicit subject name must NOT produce a course tag
  assert.deepEqual(explicitCourses("mitosis stages of the cell, lab handout"), []);
  assert.deepEqual(explicitCourses("ATP and mitochondria respiration"), []);
  assert.deepEqual(explicitCourses("factor the quadratic find the roots"), []);
  assert.deepEqual(explicitCourses("Locker combination is 14-28-06"), []);
  assert.deepEqual(explicitCourses(""), []);
  assert.deepEqual(explicitCourses("   "), []);
});

test("explicitCourses: handles teacher facts and multiple subjects", () => {
  assert.deepEqual(explicitCourses("Mr. Chen teaches biology"), ["course/biology"]);
  assert.deepEqual(explicitCourses("Mrs. Patel teaches AP Chemistry and Physics"), ["course/chemistry", "course/physics"]);
  assert.deepEqual(explicitCourses("Algebra 2 and US History review sheet"), ["course/algebra-2", "course/us-history"]);
  assert.deepEqual(explicitCourses("Ms. Rivera is my algebra 2 teacher"), ["course/algebra-2"]);
});

test("explicitCourses: robust to negations and corrections", () => {
  assert.deepEqual(explicitCourses("not biology, chemistry instead"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("this is chemistry, not biology"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("chemistry not biology"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("biology is wrong it is chemistry"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("chemistry (not biology)"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("not biology or physics, it's chemistry"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("neither biology nor chemistry"), []);
  assert.deepEqual(explicitCourses("not biology"), []);
  assert.deepEqual(explicitCourses("isn't bio, actually chem"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("biology? no, chemistry"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("was biology, now chemistry"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("biology -> chemistry"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("instead of history, this is english"), ["course/english"]);
  assert.deepEqual(explicitCourses("wrongly tagged biology, should be chemistry"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("not bio, chem, or physics"), []);
  assert.deepEqual(explicitCourses("biology, not chemistry, and also physics"), ["course/biology", "course/physics"]);
  assert.deepEqual(explicitCourses("not biology but chemistry"), ["course/chemistry"]);
  assert.deepEqual(explicitCourses("chemistry rather than biology"), ["course/chemistry"]);
});

test("teacherKey: consistent identity across email senders and teacher facts", () => {
  const senderVariants = [
    "mr.chen@school.org",
    "Mr. Chen <mr.chen@school.org>",
    "David Chen <dchen@school.org>",
    "Chen, David <dchen@school.org>",
    "chen@school.org",
    "Mr. Chen (Biology) <mr.chen@school.org>",
  ];
  for (const sender of senderVariants) {
    assert.equal(
      teacherKey(makeNode({ kind: "email", meta: { sender } }), ""),
      "teacher:chen",
      `sender: ${sender}`,
    );
  }

  const factVariants = [
    "Mr. Chen teaches biology",
    "David Chen is my biology teacher",
    "Biology teacher: Mr. Chen",
    "My bio teacher is Chen",
    "Biology is taught by Mr. Chen",
    "Mr. Chen's biology class",
    "Mr. Chen loves lab experiments",
  ];
  for (const text of factVariants) {
    assert.equal(
      teacherKey(makeNode({ kind: "fact", title: "Teacher", text }), ""),
      "teacher:chen",
      `fact: ${text}`,
    );
  }

  // Diacritics normalized consistently
  assert.equal(
    teacherKey(makeNode({ kind: "fact", text: "Señora Gómez teaches Spanish" }), ""),
    teacherKey(makeNode({ kind: "email", meta: { sender: "gomez@school.org" } }), ""),
  );

  assert.equal(
    teacherKey(makeNode({ kind: "email", meta: { sender: "ms.rivera@school.org" } }), ""),
    teacherKey(makeNode({ kind: "fact", text: "Ms. Rivera teaches Algebra 2" }), ""),
  );

  assert.equal(
    teacherKey(makeNode({ kind: "email", meta: { sender: "dr.okafor@school.org" } }), ""),
    teacherKey(makeNode({ kind: "fact", text: "Dr. Okafor - US History" }), ""),
  );
});

test("teacherKey: returns empty for non-teacher facts and nameless/generic email senders", () => {
  const nonTeacherFacts = [
    "Locker combination is 14-28-06",
    "Biology is period 3 in room 204",
    "School starts at 8:15am",
    "Prefer dark mode and bullet points",
    "My friend Alex plays soccer",
    "Midterm is next Friday",
  ];
  for (const text of nonTeacherFacts) {
    assert.equal(teacherKey(makeNode({ kind: "fact", title: "Fact", text }), ""), "", `fact: ${text}`);
  }

  const genericSenders = [
    "noreply@classroom.google.com",
    "Google Classroom <no-reply@classroom.google.com>",
    "notifications@canvas.instructure.com",
    "Canvas Notifications <notifications@instructure.com>",
    "info@school.org",
    "School Office <office@school.org>",
    "admin@district.edu",
    "attendance@school.org",
    "123456@school.org",
    "",
  ];
  for (const sender of genericSenders) {
    assert.equal(teacherKey(makeNode({ kind: "email", meta: { sender } }), ""), "", `sender: ${sender}`);
  }
});

test("teacherKey: nonempty description overrides sender and handles negations", () => {
  const email = makeNode({
    kind: "email",
    title: "Update",
    text: "From Mr. Chen",
    meta: { sender: "mr.chen@school.org" },
  });
  assert.equal(teacherKey(email, "Random bake sale flyer"), "");
  assert.equal(teacherKey(email, "Actually from Mrs. Patel"), "teacher:patel");
  assert.equal(teacherKey(email, "not Mr. Chen, Mrs. Patel instead"), "teacher:patel");
});

test("explicitCourses: handles U.S. abbreviations and no-space course levels", () => {
  assert.deepEqual(explicitCourses("U.S. History Chapter 4"), ["course/us-history"]);
  assert.deepEqual(explicitCourses("U.S History Quiz"), ["course/us-history"]);
  assert.deepEqual(explicitCourses("U.S. Gov Reading Check"), ["course/government"]);
  assert.deepEqual(explicitCourses("Algebra2 HW4"), ["course/algebra-2"]);
  assert.deepEqual(explicitCourses("APBiology Lab 1"), ["course/biology"]);
  assert.deepEqual(explicitCourses("Phys Ed Syllabus"), ["course/pe"]);
});

test("documentHeadingCourses: extracts clean and noisy-OCR headings while abstaining on ambiguous or incidental text", () => {
  const scan = (title: string, text: string, meta: Record<string, string> = {}) =>
    documentHeadingCourses(makeNode({ kind: "scan", title, text, meta }), title);

  assert.deepEqual(scan("Name: ___ Date: ___", "Name: ___ Date: ___\nAP Biology\nUnit 3"), {
    courses: ["course/biology"],
    repaired: false,
    ambiguous: false,
  });
  assert.deepEqual(scan("8iology — Quiz 4", "8iology — Quiz 4\n1. Define osmosis."), {
    courses: ["course/biology"],
    repaired: true,
    ambiguous: false,
  });
  assert.deepEqual(scan("Name: ___", "Name: ___\nHonors A1gebra2\nHomework 5.3"), {
    courses: ["course/algebra-2"],
    repaired: true,
    ambiguous: false,
  });
  assert.deepEqual(scan("W0rld H1story", "W0rld H1story\nUnit 4 Notes"), {
    courses: ["course/world-history"],
    repaired: true,
    ambiguous: false,
  });
  assert.deepEqual(scan("Syllabus", "Science Department\nAP Chemistry\nGrading Policy"), {
    courses: ["course/chemistry"],
    repaired: false,
    ambiguous: false,
  });
  assert.deepEqual(scan("Worksheet", "Biology and Chemistry Interdisciplinary Lab"), {
    courses: [],
    repaired: false,
    ambiguous: true,
  });
  // Incidental / non-class / OCR noise must abstain without false positives
  for (const [title, text] of [
    ["Permission slip for the science museum", "Permission slip for the science museum field trip."],
    ["A Brief History of Measurement", "A Brief History of Measurement\nCubits and feet."],
    ["Write your answers in complete English sentences.", "Write your answers in complete English sentences."],
    ["Rubber band activity", "Rubber band activity\nMeasure the stretch."],
    ["Name: Art Perez", "Name: Art Perez\nDate: Sept 14"],
    ["Trench map", "Trench map\nLabel A, B, and C."],
    ["Scan", "pa pe r\nty pe\n1. Complete the form."],
    ["Worksheet", "Not biology\nGeneral lab safety form."],
  ]) {
    assert.deepEqual(scan(title, text).courses, [], title);
  }
});
