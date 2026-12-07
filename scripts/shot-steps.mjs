const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  await shot("1-empty");
  // a small library, taken in the way real things are: stored, then sorted
  const out = await page.evaluate(async () => {
    const mg = window.moreganize;
    const D = 86400000, t = Date.now();
    const seed = [
      ["a1", "scan", "Quadratics worksheet 4", "factor the quadratic find the roots of each parabola", {}, "course/algebra-2"],
      ["a2", "scan", "Polynomial review", "polynomial long division factor roots equation", {}, "course/algebra-2"],
      ["b1", "scan", "Mitosis lab", "cell mitosis stages membrane observe under microscope", {}, "course/biology"],
      ["b2", "email", "Enzyme reading for Thursday", "read the chapter on enzyme and protein before lab", { sender: "mr.chen@school.org" }, "course/biology"],
      ["b3", "email", "Lab safety form", "bring the signed safety form to the cell lab", { sender: "mr.chen@school.org" }, "course/biology"],
      ["h1", "assignment", "Essay: causes of the Revolution", "write 800 words on the causes of the revolution congress colony", { due: String(t + 2 * D), course: "US History" }, null],
      ["h2", "assignment", "Chapter 5 reading quiz", "amendment congress election treaty", { due: String(t - D), course: "US History" }, null],
    ];
    for (const [id, kind, title, text, meta, tag] of seed) {
      await mg.bring({ id, kind, title, text, meta });
      if (tag) mg.commit("user", [{ op: "tag", node: id, tag }]);
    }
    // three new things arrive with no tags given: where do they land?
    const fresh = [
      { id: "n1", kind: "scan", title: "Scan 7 Dec", text: "find the roots, then factor each quadratic equation and sketch the parabola", meta: {} },
      { id: "n2", kind: "email", title: "Microscope sign-up", text: "sign up for a microscope slot", meta: { sender: "mr.chen@school.org" } },
      { id: "n3", kind: "scan", title: "Scan 7 Dec (2)", text: "the membrane of the cell during mitosis, label each stage", meta: {} },
    ];
    const res = [];
    for (const n of fresh) { await mg.bring(n); res.push(n.title + " -> " + [...(mg.now().state.tags.get(n.id) ?? [])].join(", ")); }
    // lay them out as the agent's `show` would
    const ids = [...mg.now().state.nodes.keys()];
    mg.commit("agent", ids.map((id, i) => ({ op: "set", node: id, field: "at:board:home", value: `${(i % 4) * 268 - 520},${Math.floor(i / 4) * 124 - 180}` })), "demo");
    return res;
  });
  console.log(out.join("\n"));
  await wait(700);
  await page.reload({ waitUntil: "networkidle0" });
  await wait(800);
  await shot("2-board");
  await page.mouse.click(250, 330); await wait(500);
  await shot("3-detail");
  const btn = async (label) => { const h = await page.evaluateHandle((l) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().toLowerCase().startsWith(l)), label); await h.click(); await wait(500); };
  await btn("due"); await shot("4-due");
  await btn("graph"); await wait(600); await shot("5-graph");
}
