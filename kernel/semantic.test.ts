import { test } from "node:test";
import assert from "node:assert/strict";
import { materialize, pen } from "./log.ts";
import { enrich, samples, type Sample } from "./semantic.ts";

test("semantic inputs use the correction instead of stale titles, metadata and negated subjects", () => {
  const p = pen("device");
  const events = [
    p("source", {
      op: "add",
      node: { id: "one", kind: "scan", title: "Biology", text: "spindle", meta: { course: "Biology" } },
    }),
    p("user", { op: "set", node: "one", field: "about", value: "chemistry lab, not biology" }),
  ];
  const items = samples(materialize(new Map(events.map((e) => [e.id, e]))));
  assert.equal(items[0].text, "chemistry lab");
  assert.deepEqual(items[0].courses, ["course/chemistry"]);
});

test("neural matches respect manual courses, dismissals and templates without changing the base matcher", () => {
  const a: Sample = { id: "a", text: "New notes for class", courses: ["course/chemistry"], dismissed: [] };
  const b: Sample = { ...a, id: "b", text: "A lab about titration" };
  const base = new Map();
  const check = (patch: Partial<Sample>) =>
    enrich([a, { ...b, ...patch }], base, [new Float32Array([1]), new Float32Array([1])]);
  assert.equal(check({}).get("a")?.[0].id, "b");
  assert.equal(check({ dismissed: ["a"] }).size, 0);
  assert.equal(check({ courses: ["course/biology"] }).size, 0);
  assert.equal(check({ text: "Old notes for class" }).size, 0);
  assert.equal(base.size, 0);
});
