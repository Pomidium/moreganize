// Run: node --test kernel/filing.test.ts   (from the moreganize folder)
import { test } from "node:test";
import assert from "node:assert/strict";
import { append, materialize, pen, untagOp, type Log, type Node } from "./log.ts";
import { correction, review } from "./learn.ts";

const p = pen("filing");
const add = (...nodes: Node[]): Log => append(new Map(), ...nodes.map((node) => p("source", { op: "add", node })));
const run = (log: Log): Log => append(log, ...review(materialize(log)).ops.map((op) => p("agent", op)));
const coursesOf = (log: Log, id: string): string[] =>
  [...(materialize(log).tags.get(id) ?? [])].filter((t) => t.startsWith("course/")).sort();

test("cold start: unambiguous camera OCR and PDF subject headings auto-file without historical seeds", () => {
  const cases: [string, Node, string][] = [
    [
      "scan: heading on line 2 below Name/Date",
      {
        id: "p1", kind: "scan", title: "Name: _____________ Date: _______",
        text: "Name: _____________ Date: _______\nAP Biology\nUnit 3 Reading Guide\nRead pp. 42-50 and answer #1-10.",
        meta: {},
      },
      "course/biology",
    ],
    [
      "scan: heading on line 3 below school name",
      {
        id: "p2", kind: "scan", title: "Lincoln High School",
        text: "Lincoln High School\nPeriod 4\nHonors Algebra 2 — Chapter 5 Quiz\n1. Solve 2x^2 + 5x - 3 = 0",
        meta: {},
      },
      "course/algebra-2",
    ],
    [
      "scan: labeled Course: Spanish 2",
      {
        id: "p3", kind: "scan", title: "Worksheet 4",
        text: "Name: Maya\nCourse: Spanish 2\nVocabulario: La Comida\n1. el pan  2. la leche",
        meta: {},
      },
      "course/spanish",
    ],
    [
      "scan: labeled Subject: U.S. History",
      {
        id: "p4", kind: "scan", title: "Reading Guide",
        text: "Subject: U.S. History\nChapter 12 Questions\nRead pages 310-324.",
        meta: {},
      },
      "course/us-history",
    ],
    [
      "scan: labeled Course: U.S. Gov",
      {
        id: "p5", kind: "scan", title: "Worksheet",
        text: "Course: U.S. Gov\nChapter 3 Reading Check",
        meta: {},
      },
      "course/government",
    ],
    [
      "scan: Precalculus equations only",
      {
        id: "p6", kind: "scan", title: "Name: ___ Date: ___",
        text: "Name: ___ Date: ___\nPrecalculus — Section 4.2\n1. f(x) = 3x - 2",
        meta: {},
      },
      "course/precalculus",
    ],
    [
      "scan: noisy OCR 8iology",
      {
        id: "p7", kind: "scan", title: "8iology — Chapter 4 Quiz",
        text: "8iology — Chapter 4 Quiz\n1. Answer the following questions.",
        meta: {},
      },
      "course/biology",
    ],
    [
      "scan: noisy OCR Chernistry (rn for m)",
      {
        id: "p8", kind: "scan", title: "AP Chernistry Lab 3",
        text: "AP Chernistry Lab 3\nSafety rules and setup.",
        meta: {},
      },
      "course/chemistry",
    ],
    [
      "scan: noisy OCR A1gebra 2",
      {
        id: "p9", kind: "scan", title: "Name: ____",
        text: "Name: ____\nHonors A1gebra 2\nHomework 5.3\n1. 3x + 4 = 19",
        meta: {},
      },
      "course/algebra-2",
    ],
    [
      "scan: noisy OCR Phy5ics in multi-column header",
      {
        id: "p10", kind: "scan", title: "Scan Dec 19",
        text: "Period 2 | AP Phy5ics 1 | Mr. Wu\nProblem Set 6\n1. A block slides down a ramp.",
        meta: {},
      },
      "course/physics",
    ],
    [
      "scan: noisy OCR Ge0metry",
      {
        id: "p11", kind: "scan", title: "Ge0metry Quiz 2",
        text: "Ge0metry Quiz 2\nFind the missing measure.",
        meta: {},
      },
      "course/geometry",
    ],
    [
      "scan: noisy OCR W0rld H1story",
      {
        id: "p12", kind: "scan", title: "W0rld H1story",
        text: "W0rld H1story\nUnit 4 Notes\nRead chapter 9.",
        meta: {},
      },
      "course/world-history",
    ],
    [
      "scan: noisy OCR Blology (l for i)",
      {
        id: "p13", kind: "scan", title: "AP Blology Syllabus",
        text: "AP Blology Syllabus\nGrading policy and schedule.",
        meta: {},
      },
      "course/biology",
    ],
    [
      "scan: noisy OCR 1-edit Chemisty",
      {
        id: "p14", kind: "scan", title: "Name: ___",
        text: "Name: ___\nChemisty — Unit 2 Review\nComplete all problems.",
        meta: {},
      },
      "course/chemistry",
    ],
    [
      "pdf: generic filename with course heading on page 1",
      {
        id: "p15", kind: "file", title: "Worksheet 4",
        text: "Oakridge High School\nAP Calculus AB\nPractice Problems 3.1\n1. Evaluate each expression.",
        meta: { name: "Worksheet_4.pdf", type: "application/pdf" },
      },
      "course/calculus",
    ],
    [
      "pdf: no-space filename Algebra2_HW4.pdf",
      {
        id: "p16", kind: "file", title: "Algebra2 HW4",
        text: "Solve #1-15 odd.",
        meta: { name: "Algebra2_HW4.pdf", type: "application/pdf" },
      },
      "course/algebra-2",
    ],
    [
      "pdf: course only in meta.name",
      {
        id: "p17", kind: "file", title: "Handout",
        text: "Complete problems 1-10 for Friday.",
        meta: { name: "AP_Psychology_Unit2.pdf", type: "application/pdf" },
      },
      "course/psychology",
    ],
    [
      "pdf: generic department + specific course collapses to specific course",
      {
        id: "p18", kind: "file", title: "Syllabus",
        text: "Science Department\nAP Biology\nCourse Expectations and Grading",
        meta: { name: "Syllabus.pdf", type: "application/pdf" },
      },
      "course/biology",
    ],
  ];

  for (const [label, node, want] of cases) {
    const log = run(add(node));
    assert.deepEqual(coursesOf(log, node.id), [want], label);
    assert.deepEqual(review(materialize(log)).ops, [], `${label}: idempotent`);
  }
});

test("cold start: negative, ambiguous, incidental, negated, and noisy non-class documents abstain", () => {
  const negatives: [string, Node][] = [
    [
      "permission slip for science museum",
      {
        id: "n1", kind: "scan", title: "Permission slip for the science museum",
        text: "Permission slip for the science museum field trip.\nBring signed form by Thursday.",
        meta: {},
      },
    ],
    [
      "brief history of measurement (incidental history)",
      {
        id: "n2", kind: "scan", title: "A Brief History of Measurement",
        text: "A Brief History of Measurement\nPeople used cubits and feet in ancient times.",
        meta: {},
      },
    ],
    [
      "instruction mentioning English sentences",
      {
        id: "n3", kind: "scan", title: "Write your answers in complete English sentences.",
        text: "Write your answers in complete English sentences.\n1. Explain your reasoning.",
        meta: {},
      },
    ],
    [
      "rubber band activity (not music/band)",
      {
        id: "n4", kind: "scan", title: "Rubber band activity",
        text: "Rubber band activity\nStretch and measure the length.",
        meta: {},
      },
    ],
    [
      "medical history form PDF",
      {
        id: "n5", kind: "file", title: "Medical History Form",
        text: "Medical History Form\nPlease list any allergies.",
        meta: { name: "Medical_History_Form.pdf", type: "application/pdf" },
      },
    ],
    [
      "student name Art Perez",
      {
        id: "n6", kind: "scan", title: "Name: Art Perez",
        text: "Name: Art Perez\nDate: Sept 14\nComplete items 1-5.",
        meta: {},
      },
    ],
    [
      "mixed Biology and Chemistry header abstains even with body terms",
      {
        id: "n7", kind: "scan", title: "Worksheet",
        text: "Biology and Chemistry Interdisciplinary Lab\nObserve osmosis and mitosis.",
        meta: {},
      },
    ],
    [
      "multi-course fall schedule PDF",
      {
        id: "n8", kind: "file", title: "Fall Schedule",
        text: "Fall Schedule\nPeriod 1: Math\nPeriod 2: English\nPeriod 3: Biology\nPeriod 4: History",
        meta: { name: "Schedule.pdf", type: "application/pdf" },
      },
    ],
    [
      "negated header",
      {
        id: "n9", kind: "scan", title: "Worksheet",
        text: "Not biology\nGeneral lab safety form.",
        meta: {},
      },
    ],
    [
      "unreadable OCR gibberish",
      {
        id: "n10", kind: "scan", title: "x9q 11|l",
        text: "x9q 11|l 800 3a! @#$ pe",
        meta: {},
      },
    ],
    [
      "bare pe fragments in OCR noise",
      {
        id: "n11", kind: "scan", title: "Scan",
        text: "pa pe r\nty pe\n1. Complete the form.",
        meta: {},
      },
    ],
    [
      "trench map must not fuzzy-match French",
      {
        id: "n12", kind: "scan", title: "Trench map",
        text: "Trench map\nLabel A, B, and C.",
        meta: {},
      },
    ],
    [
      "buried subject mention below header lines",
      {
        id: "n13", kind: "scan", title: "Reading Passage",
        text: "Line 1\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6\nLine 7\nLine 8\nLine 9\nLater we will study biology in college.",
        meta: {},
      },
    ],
    [
      "art museum permission slip PDF",
      {
        id: "n14", kind: "file", title: "Art museum permission slip",
        text: "Art museum permission slip\nSign and return.",
        meta: { name: "art_museum_permission_slip.pdf", type: "application/pdf" },
      },
    ],
    [
      "conflicting filename and header abstain",
      {
        id: "n15", kind: "file", title: "Lab 4",
        text: "Chemistry Lab 4\nFollow safety rules.",
        meta: { name: "Biology_Lab_4.pdf", type: "application/pdf" },
      },
    ],
  ];

  for (const [label, node] of negatives) {
    const log = run(add(node));
    assert.deepEqual(coursesOf(log, node.id), [], label);
    assert.deepEqual(review(materialize(log)).ops, [], `${label}: idempotent`);
  }
});

test("cold start headings respect explicit corrections, rejections, manual tags, Classroom priority, and teacher facts", () => {
  const noisyBio: Node = {
    id: "s1",
    kind: "scan",
    title: "8iology — Chapter 4 Quiz",
    text: "8iology — Chapter 4 Quiz\n1. Answer #1-5.",
    meta: {},
  };

  // 1. Auto-files to course/biology, then user rejection sticks permanently
  const auto = run(add(noisyBio));
  assert.deepEqual(coursesOf(auto, "s1"), ["course/biology"]);
  const rejected = run(append(auto, p("user", untagOp(auto, "s1", "course/biology"))));
  assert.deepEqual(coursesOf(rejected, "s1"), []);

  // 2. Explicit user correction replaces automatic heading tag
  const corrected = run(
    append(auto, ...correction(materialize(auto), "s1", "Not biology, Chemistry instead").map((op) => p("user", op))),
  );
  assert.deepEqual(coursesOf(corrected, "s1"), ["course/chemistry"]);

  // 3. Pinned user course tag prevents heading from adding a rival course
  const pinned = run(append(add(noisyBio), p("user", { op: "tag", node: "s1", tag: "course/physics" })));
  assert.deepEqual(coursesOf(pinned, "s1"), ["course/physics"]);

  // 4. Classroom meta.course wins over a conflicting OCR heading
  const classroom = run(add({ ...noisyBio, id: "s2", meta: { course: "Environmental Science" } }));
  assert.deepEqual(coursesOf(classroom, "s2"), ["course/environmental-science"]);

  // 5. User-edited title overrides conflicting OCR heading in body text
  const renamed = run(append(add(noisyBio), p("user", { op: "set", node: "s1", field: "title", value: "Chemistry Quiz 4" })));
  assert.deepEqual(coursesOf(renamed, "s1"), ["course/chemistry"]);

  // 6. Conflicting teacher fact is not silently overwritten by a document heading
  const withTeacherFact = run(
    append(
      add(
        { id: "f1", kind: "fact", title: "Teacher", text: "Mr. Chen teaches Chemistry", meta: {} },
        { id: "s3", kind: "scan", title: "Name: ___", text: "Name: ___\nAP Biology\nMr. Chen", meta: {} },
      ),
    ),
  );
  assert.deepEqual(coursesOf(withTeacherFact, "s3"), ["course/chemistry"]);
});

test('damaged exam headers need structural evidence; secants in circles are not trig functions',()=>{
  const sheet=(id:string,text:string):Node=>({id,title:'Scan',kind:'scan',text,meta:{}});
  const log=run(add(sheet('a','AP® Chemixtvy 2024 Free Response Questions'),sheet('b','Chemixtvy'),sheet('c','In circle O, draw a tangent and a secant.'),sheet('d','Tangent and secant')));
  assert.deepEqual(coursesOf(log,'a'),['course/chemistry']);
  assert.deepEqual(coursesOf(log,'b'),[]);
  assert.deepEqual(coursesOf(log,'c'),['course/geometry']);
  assert.deepEqual(coursesOf(log,'d'),[]);
});
