// What a person does, done by a browser: move a card, reload, ask (real provider when KEY is set), write a request on the board, add a file.
import { writeFileSync } from "node:fs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const mg = (f, ...a) => page.evaluate(f, ...a);
  await mg(async () => {
    const m = window.moreganize;
    const seed = [["a1", "scan", "Quadratics worksheet 4", "factor the quadratic find the roots of each parabola", "course/algebra-2"], ["b1", "scan", "Mitosis lab", "cell mitosis stages membrane observe under microscope", "course/biology"], ["b2", "email", "Enzyme reading", "read the chapter on enzyme and protein before lab", "course/biology"]];
    for (const [id, kind, title, text, tag] of seed) { m.commit("source", [{ op: "add", node: { id, kind, title, text, meta: {} } }]); m.commit("user", [{ op: "tag", node: id, tag }]); }
    m.commit("user", [{ op: "set", node: "a1", field: "at:board:home", value: "100,200" }]);
  });
  await wait(500);
  // 1. drag the card: its new place must be an event
  const at = await mg(() => { const c = document.querySelector("canvas.interactive").getBoundingClientRect(); return { x: c.left, y: c.top }; });
  await page.mouse.move(at.x + 220, at.y + 250); await page.mouse.down(); await page.mouse.move(at.x + 420, at.y + 400, { steps: 8 }); await page.mouse.up();
  await wait(900);
  const pos = await mg(() => window.moreganize.now().state.fields.get("a1").get("at:board:home"));
  check("dragging a card writes its place", pos === "300,350", pos);
  // 2. reload: everything is still there
  await page.reload({ waitUntil: "networkidle0" }); await wait(700);
  const after = await mg(() => ({ n: window.moreganize.now().state.nodes.size, pos: window.moreganize.now().state.fields.get("a1")?.get("at:board:home") }));
  check("reload keeps the things and the layout", after.n === 3 && after.pos === pos, JSON.stringify(after));
  // 3. ask without a key: plain search
  await page.type(".ask input[type=text]", "mitosis"); await page.keyboard.press("Enter"); await wait(700);
  const s1 = await mg(() => ({ status: document.querySelector(".ask .status")?.innerText, on: !!window.moreganize.now().state.fields.get("b1")?.get("at:board:home") }));
  check("asking with no key finds by words", s1.on, s1.status);
  await shot("e1-search");
  if (process.env.KEY) {
    await mg((key) => { const m = window.moreganize; m.saveSettings({ ...m.settings(), key }); m.commit("user", [{ op: "set", node: "b1", field: "at:board:home", value: "" }]); }, process.env.KEY);
    // 4. ask in a sentence, through the real provider, from the browser
    await mg(() => { document.querySelector(".ask input[type=text]").value = ""; });
    await page.click(".ask input[type=text]", { clickCount: 3 }); await page.type(".ask input[type=text]", "put my biology things on the board and remind me friday 8am about the enzyme reading");
    const t = Date.now(); await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector(".ask .spin") && document.querySelector(".ask .status"), { timeout: 60000 });
    const s2 = await mg(() => { const st = window.moreganize.now().state; return { status: document.querySelector(".ask .status").innerText, b1: !!st.fields.get("b1")?.get("at:board:home"), b2: !!st.fields.get("b2")?.get("at:board:home"), reminders: [...st.nodes.values()].filter((n) => n.kind === "reminder").map((n) => n.title + " @ " + new Date(Number(n.meta.due)).toString().slice(0, 21)) }; });
    check("a spoken-style request is carried out by the real model from the browser", s2.b1 && s2.b2 && s2.reminders.length === 1, `${Date.now() - t} ms; ${s2.status} | ${s2.reminders.join("; ")}`);
    await wait(600); await shot("e2-asked");
    // 5. undo the whole request
    await page.evaluate(() => [...document.querySelectorAll(".ask .status button")].find((b) => b.textContent === "Undo")?.click()); await wait(400);
    const s3 = await mg(() => { const st = window.moreganize.now().state; return { b2: !!st.fields.get("b2")?.get("at:board:home"), r: [...st.nodes.values()].filter((n) => n.kind === "reminder").length }; });
    check("Undo takes the whole request back", !s3.b2 && s3.r === 0, JSON.stringify(s3));
    // 6. a request written on the board itself, then "Ask what I wrote"
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.querySelector('[data-testid="toolbar-text"]')?.click());
    await page.mouse.click(at.x + 500, at.y + 620); await wait(200);
    await page.keyboard.type("show me the mitosis lab"); await page.keyboard.press("Escape"); await wait(300);
    await page.evaluate(() => document.querySelector('[data-testid="toolbar-selection"]')?.click());
    await page.mouse.click(at.x + 540, at.y + 632); await wait(400);
    const hasBtn = await mg(() => !!([...document.querySelectorAll(".ask button")].find((b) => b.textContent === "Ask what I wrote")));
    check("writing on the board offers 'Ask what I wrote'", hasBtn);
    if (hasBtn) {
      await mg(() => window.moreganize.commit("user", [{ op: "set", node: "b1", field: "at:board:home", value: "" }]));
      await page.evaluate(() => [...document.querySelectorAll(".ask button")].find((b) => b.textContent === "Ask what I wrote").click());
      await page.waitForFunction(() => !document.querySelector(".ask .spin") && document.querySelector(".ask .status"), { timeout: 60000 });
      const s4 = await mg(() => ({ status: document.querySelector(".ask .status").innerText, b1: !!window.moreganize.now().state.fields.get("b1")?.get("at:board:home") }));
      check("the written request is read from a picture and carried out", s4.b1, s4.status);
      await wait(600); await shot("e3-written");
    }
    // 7. a tool the agent writes for itself runs in the sealed frame
    const ext = await mg(async () => {
      const m = window.moreganize;
      const code = "let net = 'blocked'; try { await fetch('https://example.com'); net = 'OPEN'; } catch (e) {} const all = await api.all(); return { text: all.length + ' things, network ' + net, ops: [{ op: 'tag', node: 'a1', tag: 'counted' }] };";
      const out = await m.world.runExtension(code, null, "ext-test");
      return { out, tagged: m.now().state.tags.get("a1").has("counted") };
    });
    check("a self-made tool runs with no network and changes things only as events", /network blocked/.test(ext.out) && ext.tagged, ext.out);
  }
  // 8. add a file
  writeFileSync("/tmp/mg/Cell membrane notes.txt", "notes on the cell membrane and mitosis stages seen under the microscope");
  const input = await page.$('input[type=file][multiple]');
  await input.uploadFile("/tmp/mg/Cell membrane notes.txt");
  await page.waitForSelector('.ask .status'); await page.waitForFunction(()=>document.querySelector('.ask .status')?.textContent.includes('on the board'));
  const f = await mg(() => { const st = window.moreganize.now().state; const n = [...st.nodes.values()].find((x) => x.kind === "file"); return n ? { title: n.title, tags: [...(st.tags.get(n.id) ?? [])], ask: st.fields.get(n.id)?.get("ask"), on: !!st.fields.get(n.id)?.get("at:board:home") } : null; });
  check("an added file is stored, sorted and placed", !!f && f.on && (f.tags.includes("course/biology") || f.ask === "course/biology"), JSON.stringify(f));
  await shot("e4-file");
  console.log(results.join("\n"));
}
