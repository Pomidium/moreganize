// Evaluate against the shipped matcher on one mixed collection. Each row has one intended partner.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encoder } from "../src/minilm.ts";
import { related } from "../kernel/sort.ts";
import { materialize, pen } from "../kernel/log.ts";
import { enrich, samples } from "../kernel/semantic.ts";
const pairs = [
  ["My bicycle has a flat tire", "Repair a puncture on the bike"],
  ["Our dog needs his annual shots", "Book a vaccination appointment at the vet"],
  ["Printer is running out of ink", "Order replacement cartridges for printing"],
  ["The kitchen faucet is dripping", "Call a plumber about the leaky tap"],
  ["Boarding pass for the flight to Madrid", "Airline tickets to Spain"],
  ["The forecast predicts heavy rain", "Pack an umbrella for wet weather"],
  ["Piano recital on Saturday evening", "Weekend concert for keyboard students"],
  ["Car will not start this morning", "Mechanic to check the automobile ignition"],
  ["The toddler has outgrown her clothes", "Buy larger outfits for the baby"],
  ["New apartment lease agreement", "Rental contract for the flat"],
  ["Our team needs a new goalkeeper", "Recruit a goalie for the soccer squad"],
  ["The dentist found a cavity", "Schedule a tooth filling at the dental clinic"],
  ["My meeting with the bank is tomorrow", "Appointment at the financial institution"],
  ["Please water the houseplants", "Indoor ferns need a drink"],
  ["My laptop battery drains in an hour", "Notebook computer loses its charge quickly"],
  ["The kitchen light is broken", "Replace the bulb above the stove"],
];
const unrelated = [
  "Board meeting agenda",
  "The river bank is flooded",
  "New keyboard for my laptop",
  "My dog loves the rain",
  "Return the book to the library",
  "Flu shots for students",
  "Printer paper size chart",
  "House keys under the mat",
];
const encode = await encoder(readFileSync("assets/minilm/model.onnx"), readFileSync("assets/minilm/vocab.txt", "utf8"));
const mixed = [
  ["Grandma turns eighty on Sunday", "Birthday party for my grandmother"],
  ["The elevator is out of service", "Broken lift in the apartment building"],
  ["Buy ingredients for dinner", "Grocery shopping for tonight’s meal"],
  ["Football practice on the field", "Football team training schedule"],
  ["The basement flooded during the storm", "Storm damage and basement water removal"],
  ["Project budget and spending limits", "Project expenses spreadsheet"],
  ["Bus pass renewal", "Replace my expired public transit card"],
  ["Piano lessons after school", "New piano teacher availability"],
  ["My phone screen cracked", "Mobile display repair quote"],
  ["Camping trip packing checklist", "Gear for spending a night in a tent"],
];
async function evaluate(pairs, unrelated) {
  const p = pen("test");
  const events = [...pairs.flat(), ...unrelated].map((title, i) =>
    p("source", { op: "add", node: { id: String(i), kind: i % 2 ? "email" : "fact", title, text: "", meta: {} } }),
  );
  const state = materialize(new Map(events.map((e) => [e.id, e])));
  const base = related(state),
    vectors = new Map();
  console.time("encode");
  for (const [id, n] of state.nodes) vectors.set(id, await encode(n.title));
  console.timeEnd("encode");
  function measure(matches) {
    let hit = 0,
      wrong = 0,
      extra = 0;
    for (const [id, list] of matches) {
      const target = Number(id) < pairs.length * 2 ? String(Number(id) ^ 1) : null;
      if (list[0]?.id === target) hit++;
      else if (list.length) wrong++;
      extra += list.filter((m) => m.id !== target).length;
    }
    return { hit, wrong, extra };
  }
  const items = samples(state);
  const before = measure(base),
    after = measure(
      enrich(
        items,
        base,
        items.map((n) => vectors.get(n.id)),
      ),
    );
  console.log({ before, after });
  assert.ok(after.hit > before.hit && after.wrong <= before.wrong && after.extra <= before.extra);
}
await evaluate(pairs, unrelated);
await evaluate(mixed, [
  "Guitar lessons after school",
  "Budget for a new phone",
  "Cake recipe",
  "Camping stove repair",
  "Register for the school bus",
  "School building renovations",
]);
// Independent check after choosing the mutual-nearest, threshold and template rules.
await evaluate(
  [
    ["The cat is missing", "Help find our lost kitten"],
    ["Passport expires next month", "Renew my travel document before it runs out"],
    ["Tennis practice cancelled due to rain", "Wet weather forces cancellation of tennis training"],
    ["My backpack zipper snapped", "Repair the broken zip on my school bag"],
    ["The final exam is on Thursday", "Thursday final exam review sheet"],
    ["Volunteer shift at the animal shelter", "Helping out at the rescue center for stray pets"],
    ["Grocery list for tacos", "Taco night shopping list"],
    ["Rent is due on the first of each month", "Monthly payment to my landlord"],
    ["The internet connection keeps dropping", "WiFi disconnects every few minutes"],
    ["Wedding invitation from my cousin", "My cousin is getting married"],
    ["Train reservation to Boston", "Rail tickets for the journey to Boston"],
    ["Order a new pair of glasses", "Replace my prescription spectacles"],
  ],
  [
    "Tennis racquet for sale",
    "Missing assignment from last month",
    "School bag checklist",
    "Order pizza for the party",
    "Monthly gym payment",
    "Wedding gift for a friend",
  ],
);
