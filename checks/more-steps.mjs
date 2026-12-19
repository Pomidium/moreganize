// Saying what an upload is, sudden closes, drawings as events, notebooks, the calculator, keeping anything, handwriting.
// node checks/shot.mjs checks/more-steps.mjs      (KEY=... adds the steps that need the real model)
import { writeFileSync } from "node:fs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const mg = (f, ...a) => page.evaluate(f, ...a);
  await mg(() => {
    const m = window.moreganize;
    const seed = [["a1", "scan", "Quadratics worksheet 4", "factor the quadratic find the roots of each parabola", "course/algebra-2"], ["b1", "scan", "Mitosis lab", "cell mitosis stages membrane observe under microscope", "course/biology"], ["b2", "email", "Enzyme reading", "read the chapter on enzyme and protein before the cell lab", "course/biology"]];
    for (const [id, kind, title, text, tag] of seed) { m.commit("source", [{ op: "add", node: { id, kind, title, text, meta: {} } }]); m.commit("user", [{ op: "tag", node: id, tag }]); }
  });

  // ---- a picture with no words in it, and what the user says it is ----
  const png = await mg(() => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#3a6"; g.fillRect(0, 0, 400, 300); g.fillStyle = "#fc3"; g.beginPath(); g.arc(200, 150, 80, 0, 7); g.fill(); return c.toDataURL("image/png").split(",")[1]; });
  writeFileSync("/tmp/mg/IMG_2231.png", Buffer.from(png, "base64"));
  await (await page.$('input[type=file][multiple]:not([accept])')).uploadFile("/tmp/mg/IMG_2231.png");
  await page.waitForSelector('.paper-desk-sheet[data-loaded="1"]');
  await page.click('.library-trigger');await page.waitForSelector('.library .paper-open');
  await page.click('.library article:has(.paper-open) .library-title');
  await page.waitForSelector('.panel.right [aria-label="what it is"]');
  await shot("m1-what-is-it");
  await page.type('.panel.right [aria-label="what it is"]', "diagram of mitosis stages in a cell, from the lab"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => [...window.moreganize.now().state.nodes.values()].some((n) => n.kind === "file"), { timeout: 60000 }); await wait(600);
  const pic = await mg(async () => { const m = window.moreganize, s = m.now(); const n = [...s.state.nodes.values()].find((x) => x.kind === "file"); const blob = await m.getBlob(n.id);
    return { title: s.state.fields.get(n.id)?.get("title")||n.title, ask: s.state.fields.get(n.id)?.get("ask"), type: n.meta.type, kept: blob instanceof Blob && blob.type, tags: [...s.state.tags.get(n.id)], found: [...(s.index.byWord.get("diagram") ?? [])].includes(n.id), on: !!s.state.fields.get(n.id)?.get("at:board:home") }; });
  check("a picture is accepted, and what you say it is names it, files it and finds it", pic.kept === "image/png" && pic.title.startsWith("diagram of mitosis") && (pic.tags.includes("course/biology") || pic.ask === "course/biology") && pic.found && pic.on, JSON.stringify(pic));
  await page.click('.panel.right .row button');
  await page.click('.paper-desk-collapse');
  // said later, in the card's panel
  await mg(() => { const m = window.moreganize; m.commit("source", [{ op: "add", node: { id: "x1", kind: "file", title: "scan0007", text: "", meta: {} } }]); m.describe("x1", "polynomial roots practice, factor each equation"); });
  const later = await mg(() => { const s = window.moreganize.now().state; return { title: s.fields.get("x1").get("title"), tags: [...(s.tags.get("x1") ?? [])] }; });
  check("saying what it is later renames and files it too", later.title.startsWith("polynomial roots") && later.tags.includes("course/algebra-2"), JSON.stringify(later));

  // ---- a sudden close ----
  await mg(() => { window.moreganize.commit("user", [{ op: "add", node: { id: "quick", kind: "note", title: "written a moment before closing", text: "", meta: {} } }]); });
  await page.reload({ waitUntil: "load" }); await page.waitForSelector("canvas.interactive"); await wait(500);
  check("a change made the instant before the app closes is still there", await mg(() => window.moreganize.now().state.nodes.has("quick")));
  const cdp = await page.createCDPSession();
  const pen = (type, x, y) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen", force: 0.6 });
  const stroke = async (x, y) => { await pen("mousePressed", x, y); for (let i = 1; i <= 10; i++) await pen("mouseMoved", x + i * 14, y + Math.sin(i) * 14); await pen("mouseReleased", x + 140, y); };
  await mg(() => document.querySelector('[data-testid="toolbar-freedraw"]').click()); await wait(200);
  await stroke(420, 600);
  await page.reload({ waitUntil: "load" }); await page.waitForSelector("canvas.interactive"); await wait(700); // no half-second wait before the reload
  const kept = await mg(() => ({ drawn: window.moreganize.canvas.getSceneElements().filter((e) => e.type === "freedraw").length, events: [...(window.moreganize.now().state.fields.get("board:home") ?? [])].filter(([k, v]) => k.startsWith("ink:") && v).length }));
  check("a stroke drawn the instant before closing is still there, stored as an event", kept.drawn === 1 && kept.events === 1, JSON.stringify(kept));

  // ---- drawings arrive from another device ----
  const remote = await mg(async () => {
    const m = window.moreganize;
    const [k, v] = [...m.now().state.fields.get("board:home")].find(([k, v]) => k.startsWith("ink:") && v);
    const copy = { ...JSON.parse(v), id: "from-the-mac", x: 300, y: 300, version: 9, versionNonce: 12345, index: "b00" };
    m.mergeIn([{ id: "mac:9001", stamp: [900001, "mac"], actor: "user", op: "set", node: "board:home", field: "ink:from-the-mac", value: JSON.stringify(copy) },
      { id: "mac:9002", stamp: [900002, "mac"], actor: "user", op: "set", node: "board:home", field: k, value: "" }]);
    await new Promise((r) => setTimeout(r, 400));
    return window.moreganize.canvas.getSceneElements().filter((e) => e.type === "freedraw").map((e) => e.id);
  });
  check("a stroke drawn on another device appears, and one erased there disappears", remote.length === 1 && remote[0] === "from-the-mac", remote.join(", "));
  await mg(() => document.querySelector('[data-testid="toolbar-selection"]').click());

  // ---- the calculator ----
  await page.click(".main-menu-trigger"); await wait(300);
  await mg(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Calculator"))?.click()); await wait(300);
  await page.type(".calc input.field", "2(3+4)^2 + sin(30)");
  const live = await mg(() => document.querySelector(".calc .answer").textContent);
  await page.keyboard.press("Enter");
  for (const k of ["×", "1", "0"]) await mg((k) => [...document.querySelectorAll(".calc .keys button")].find((b) => b.textContent === k).click(), k);
  const after = await mg(() => ({ answer: document.querySelector(".calc .answer").textContent, tape: document.querySelector(".calc .tape").innerText.replace(/\n+/g, " ") }));
  check("the calculator works as you type, keeps a tape, and its keys work", live === "= 98.5" && after.answer === "= 985" && after.tape.includes("98.5"), `${live}; then ${after.answer}; tape: ${after.tape}`);
  await shot("m2-calculator");
  await mg(() => [...document.querySelectorAll(".calc button")].find((b) => b.textContent === "Close").click());

  if (process.env.KEY) {
    await mg((key) => { const m = window.moreganize; m.saveSettings({ ...m.settings(), key }); }, process.env.KEY);
    const ask = async (q) => {
      await page.click(".ask input[type=text]", { clickCount: 3 }); await page.keyboard.press("Backspace"); await page.type(".ask input[type=text]", q); await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.querySelector(".ask .spin"), { timeout: 5000 }).catch(() => {});
      await page.waitForFunction(() => !document.querySelector(".ask .spin") && document.querySelector(".ask .status"), { timeout: 60000 });
      await wait(400);
      return mg(() => document.querySelector(".ask .status span").textContent);
    };
    // ---- notebooks, through the agent ----
    const s1 = await ask("make me a chemistry notebook with grid paper");
    const nb1 = await mg(() => { const m = window.moreganize, s = m.now().state; return { board: s.fields.get("app").get("board"), paper: s.nodes.get("notebook:chemistry")?.meta.paper, grid: m.canvas.getAppState().gridModeEnabled, gridSize: m.canvas.getAppState().gridSize, title: document.querySelector(".top .title").textContent, pager: document.querySelector(".pager .n")?.textContent }; });
    check("asking makes a notebook and opens its first page, on grid paper", nb1.board === "board:notebook:chemistry:1" && nb1.paper === "grid" && nb1.pager === "1 / 1", s1 + " | " + JSON.stringify(nb1));
    await mg(() => document.querySelector('[data-testid="toolbar-freedraw"]').click()); await wait(200);
    await stroke(500, 500); await wait(700);
    await mg(() => document.querySelector('[data-testid="toolbar-selection"]').click());
    await mg(() => [...document.querySelectorAll(".pager button")].find((b) => b.textContent === "+ Page").click()); await wait(700);
    const p2 = await mg(() => ({ pager: document.querySelector(".pager .n").textContent, strokes: window.moreganize.canvas.getSceneElements().filter((e) => e.type === "freedraw").length }));
    await mg(() => document.querySelector('.pager button[aria-label="previous page"]').click()); await wait(700);
    const p1 = await mg(() => ({ pager: document.querySelector(".pager .n").textContent, strokes: window.moreganize.canvas.getSceneElements().filter((e) => e.type === "freedraw").length }));
    check("each page is its own sheet: a new page is empty, turning back shows what was written", p2.pager === "2 / 2" && p2.strokes === 0 && p1.pager === "1 / 2" && p1.strokes === 1, JSON.stringify([p2, p1]));
    await shot("m3-notebook");
    await ask("go back to my home board");
    const s2 = await ask("open my chemistry notebook");
    const back = await mg(() => window.moreganize.now().state.fields.get("app").get("board"));
    check("asking for the notebook later opens it where it was left", back === "board:notebook:chemistry:1", s2);
    await ask("go back to my home board");
    // ---- the calculator through the agent; arithmetic is not answered ----
    const s3 = await ask("what is 345 times 12?");
    const c3 = await mg(() => !!document.querySelector(".panel.calc"));
    check("asked a sum, the agent opens the calculator and does not give the answer", c3 && !/4,?140/.test(s3), s3);
    await mg(() => [...document.querySelectorAll(".calc button")].find((b) => b.textContent === "Close")?.click());
    // ---- anything can be kept ----
    const s4 = await ask("remember that my locker code is 4412 and it's locker 207 by the gym");
    const fact = await mg(() => { const s = window.moreganize.now().state; const n = [...s.nodes.values()].find((x) => /4412/.test(x.title + x.text)); return n ? { kind: n.kind, title: n.title, text: n.text } : null; });
    check("a fact you tell it is kept as a thing of its own", !!fact && !["scan", "email", "file"].includes(fact.kind), JSON.stringify(fact) + " | " + s4);
    const s5 = await ask("where's my locker?");
    const shownFact = await mg(() => { const s = window.moreganize.now().state; const n = [...s.nodes.values()].find((x) => /4412/.test(x.title + x.text)); return !!(n && s.fields.get(n.id)?.get("at:board:home")); });
    check("and it is found again by asking", shownFact || /207|4412/.test(s5), s5);
    const s6 = await ask("from now on, always arrange things in a column when you show them");
    const pref = await mg(() => [...window.moreganize.now().state.nodes.values()].filter((n) => n.kind === "preference").map((n) => n.title + " " + n.text));
    await ask("show me my biology things");
    const col = await mg(() => { const s = window.moreganize.now().state; return ["b1", "b2"].map((id) => s.fields.get(id)?.get("at:board:home")?.split(",")[0]); });
    check("a preference you state is kept and then followed", pref.length === 1 && !!col[0] && col[0] === col[1], `${pref[0]} | b1.x=${col[0]} b2.x=${col[1]} | ${s6}`);
    // ---- handwriting ----
    const hand = await mg(async () => {
      const c = document.createElement("canvas"); c.width = 1100; c.height = 520; const g = c.getContext("2d"); g.fillStyle = "#f6f3ea"; g.fillRect(0, 0, 1100, 520); g.fillStyle = "#1a2a6b";
      g.font = "58px 'Snell Roundhand', 'Bradley Hand', cursive";
      ["Chem notes  Oct 3", "moles = mass / molar mass", "ask Ms Rivera about titration lab"].forEach((l, i) => { g.save(); g.translate(60, 130 + i * 140); g.rotate(-0.03 + i * 0.02); g.fillText(l, 0, 0); g.restore(); });
      const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
      const m = window.moreganize;
      const r = await m.readPage(blob); const sure = (await m.readPictureSure?.(blob))?.sure;
      const b64 = c.toDataURL("image/png").split(",")[1];
      const alone = await (async () => { const k = m.settings(); m.saveSettings({ ...k, key: "" }); const d = await m.readPage(blob); m.saveSettings(k); return d.text; })();
      return { ...r, b64, alone, sure };
    });
    writeFileSync("/tmp/mg/m4-handwriting.png", Buffer.from(hand.b64, "base64"));
    const want = ["chem", "moles", "molar", "rivera", "titration"];
    const got = want.filter((w) => hand.text.toLowerCase().includes(w));
    check("a handwritten page is copied out by your AI provider when the device cannot read it", hand.by === "ai" && got.length >= 4, `read by: ${hand.by}; ${got.length} of ${want.length} words; "${hand.text.replace(/\n/g, " / ").slice(0, 120)}"; device sureness ${hand.sure}; the device alone read: "${hand.alone.replace(/\n/g, " / ").slice(0, 70)}"`);
  }
  console.log(results.join("\n"));
}
