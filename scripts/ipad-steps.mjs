// Offline, Pencil, and both ways of holding an iPad. node scripts/shot.mjs scripts/ipad-steps.mjs
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const D = 86400000;
  await page.evaluate((D) => {
    const m = window.moreganize, t = Date.now();
    const seed = [["a1", "scan", "Quadratics worksheet 4", "factor the quadratic", {}, "course/algebra-2"], ["b1", "scan", "Mitosis lab", "cell mitosis stages", {}, "course/biology"],
      ["h1", "assignment", "Essay: causes of the Revolution", "800 words", { due: String(t - D) }, "course/us-history"], ["h2", "assignment", "Chapter 5 reading quiz", "", { due: String(t + 3600000) }, "course/us-history"],
      ["e1", "email", "Lab safety form", "Bring the signed safety form by Friday.", {}, "course/biology"]];
    for (const [id, kind, title, text, meta, tag] of seed) { m.commit("source", [{ op: "add", node: { id, kind, title, text, meta } }]); m.commit("user", [{ op: "tag", node: id, tag }]); }
    m.commit("agent", [{ op: "set", node: "e1", field: "suggest", value: JSON.stringify({ due: t + 3 * D, title: "Bring signed safety form", quote: "by Friday" }) }]);
    m.commit("user", seed.map(([id], i) => ({ op: "set", node: id, field: "at:board:home", value: `${(i % 3) * 268 - 380},${Math.floor(i / 3) * 124 - 100}` })));
  }, D);
  await wait(700);

  // ---- 1. reminders, unasked ----
  const nudge = await page.evaluate(() => document.querySelector(".nudge .say")?.textContent);
  check("on open it says what is overdue, due today and suggested, without being asked", nudge === "1 overdue · 1 due today · 1 suggested", nudge);
  await shot("i1-landscape");
  await page.click(".nudge .say"); await wait(400);
  const act = (title, label) => page.evaluate((title, label) => { const it = [...document.querySelectorAll(".panel.due .item")].find((i) => i.textContent.includes(title)); [...it.querySelectorAll("button")].find((b) => b.textContent === label).click(); }, title, label);
  await act("Bring signed safety form", "Add reminder"); await wait(200);
  await act("Essay: causes", "Tomorrow"); await wait(200);
  await act("Chapter 5", "Dismiss"); await wait(300);
  const after = await page.evaluate(() => { const s = window.moreganize.now().state; const f = (id) => Object.fromEntries(s.fields.get(id) ?? []); const r = [...s.nodes.values()].filter((n) => n.kind === "reminder");
    const last = (field) => [...window.moreganize.now().log.values()].filter((e) => e.op === "set" && e.field === field).pop()?.actor;
    return { essayDue: Number(f("h1").due), dismissed: f("h2").dismissed, reminders: r.map((n) => n.title), suggest: f("e1").suggest, actors: [last("due"), last("dismissed")], panel: document.querySelector(".panel.due").innerText.replace(/\n+/g, " | ") }; });
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  check("Tomorrow moves it to tomorrow, Dismiss closes it, Add makes the suggested reminder; all as the user's events", new Date(after.essayDue).getDate() === tomorrow.getDate() && after.dismissed === "1" && after.reminders.join() === "Bring signed safety form" && after.suggest === "" && after.actors.join() === "user,user", after.panel.slice(0, 200));
  await shot("i2-due");
  await page.evaluate(() => [...document.querySelectorAll(".panel.due button")].find((b) => b.textContent === "Close").click());

  // ---- 2. touch targets ----
  await page.evaluate(() => document.querySelector(".excalidraw canvas.interactive"));
  const at = await page.evaluate(() => { const c = document.querySelector("canvas.interactive").getBoundingClientRect(); return { x: c.left, y: c.top }; });
  await page.mouse.click(at.x + 300, at.y + 330); await wait(500); // open a card's panel so its controls are measured too
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().toLowerCase().startsWith("due"))?.click()); await wait(300);
  const small = await page.evaluate(() => [...document.querySelectorAll(".top button, .panel button, .panel label.tick, .panel label.row, .ask button, .ask input, .nudge button, .panel input.field")]
    .map((el) => { const r = el.getBoundingClientRect(); return { what: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 20), w: Math.round(r.width), h: Math.round(r.height) }; })
    .filter((r) => r.w > 0 && (r.w < 32 || r.h < 36)));
  check("everything of ours that is tapped is at least 36 px tall and 32 wide", small.length === 0, small.length ? JSON.stringify(small.slice(0, 6)) : "top bar, panels, ask bar");
  await page.evaluate(() => [...document.querySelectorAll(".panel button")].filter((b) => b.textContent === "Close").forEach((b) => b.click())); await wait(200);
  await page.keyboard.press("Escape");

  // ---- 3. Pencil draws, a finger moves the board ----
  const cdp = await page.createCDPSession();
  const canvas = () => page.evaluate(() => { const c = window.moreganize.canvas, s = c.getAppState(); return { pen: s.penMode, detected: s.penDetected, scrollX: Math.round(s.scrollX), scrollY: Math.round(s.scrollY), strokes: c.getSceneElements().filter((e) => e.type === "freedraw").length }; });
  await page.evaluate(() => document.querySelector('[data-testid="toolbar-freedraw"]').click()); await wait(200);
  const before = await canvas();
  const pen = (type, x, y) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen", force: 0.6 });
  await pen("mousePressed", 420, 620); for (let i = 1; i <= 10; i++) await pen("mouseMoved", 420 + i * 14, 620 + Math.sin(i) * 14); await pen("mouseReleased", 560, 620); await wait(400);
  const drawn = await canvas();
  check("a Pencil stroke draws, and the board switches to pen mode by itself", drawn.strokes === before.strokes + 1 && drawn.pen === true, JSON.stringify(drawn));
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })) });
  await touch("touchStart", [[700, 500]]); for (let i = 1; i <= 8; i++) await touch("touchMove", [[700 - i * 15, 500 - i * 8]]); await touch("touchEnd", []); await wait(400);
  const panned = await canvas();
  check("with the pen tool still chosen, a finger moves the board and draws nothing", panned.strokes === drawn.strokes && (panned.scrollX !== drawn.scrollX || panned.scrollY !== drawn.scrollY), `moved by ${panned.scrollX - drawn.scrollX}, ${panned.scrollY - drawn.scrollY}; strokes ${panned.strokes}`);
  await page.evaluate(() => document.querySelector('[data-testid="toolbar-selection"]').click());
  const input = await page.evaluate(() => { const i = document.querySelector(".ask input[type=text]"); return { type: i.type, auto: i.getAttribute("autocorrect"), h: Math.round(i.getBoundingClientRect().height) }; });
  check("the ask box is a plain text field (what Scribble writes into)", input.type === "text" && input.auto === "off", JSON.stringify(input));
  await wait(900); // let the board save

  // ---- 4. upright ----
  await page.setViewport({ width: 820, height: 1180, deviceScaleFactor: 2, hasTouch: true }); await wait(700);
  await page.evaluate(() => { [...document.querySelectorAll("button")].find((b) => b.textContent.trim().toLowerCase().startsWith("due"))?.click(); });
  await page.evaluate(() => window.moreganize.canvas.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.7, maxZoom: 1 })); await wait(300);
  const c2 = await page.evaluate(() => { const c = document.querySelector("canvas.interactive").getBoundingClientRect(); const s = window.moreganize.canvas.getAppState(); return { x: c.left + s.width / 2, y: c.top + s.height / 2 }; });
  await page.mouse.click(c2.x + 100, c2.y - 30); await wait(500);
  const boxes = await page.evaluate(() => {
    const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { sel, l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const all = [".top.own", ".excalidraw .App-toolbar", ".panel.left", ".panel.right", ".ask", ".excalidraw .main-menu-trigger", ".excalidraw .layer-ui__wrapper__footer-left"].map(box).filter(Boolean);
    const hits = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j]; if (a.sel === ".top.own" && b.sel.startsWith(".panel")) { if (b.t < a.b - 1) hits.push(a.sel + " x " + b.sel); continue; } if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) hits.push(a.sel + " x " + b.sel); }
    return { hits, seen: all.map((a) => a.sel), wide: document.documentElement.scrollWidth, off: all.filter((a) => a.r > innerWidth + 1 || a.b > innerHeight + 1 || a.l < -1).map((a) => a.sel) };
  });
  check("held upright (820x1180): bars and panels do not cover each other or run off the screen", boxes.hits.length === 0 && boxes.off.length === 0 && boxes.seen.length >= 5, JSON.stringify(boxes));
  await shot("i3-portrait");
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().toLowerCase() === "scan")?.click()); await wait(500);
  await shot("i4-portrait-scan");
  await page.evaluate(() => [...document.querySelectorAll(".scanner button")].find((b) => b.textContent === "Close")?.click());
  await page.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true }); await wait(400);

  // ---- 5. no network ----
  const kept = await page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 300 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100)); const k = await caches.keys(); const c = await caches.open(k[0]); return { caches: k.length, files: (await c.keys()).length, controlled: !!navigator.serviceWorker.controller }; });
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: "load" }); await wait(1500);
  const off = await page.evaluate(async () => {
    const m = window.moreganize;
    const ui = { board: !!document.querySelector(".excalidraw canvas.interactive"), things: m ? m.now().state.nodes.size : 0, cards: m ? m.canvas.getSceneElements().filter((e) => e.customData?.node).length : 0, strokes: m ? m.canvas.getSceneElements().filter((e) => e.type === "freedraw").length : 0,
      fonts: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")).filter((v, i, a) => a.indexOf(v) === i).slice(0, 6).join(", ") };
    // reading a picture with no network: the recogniser, its data and the scanner all have to come from the device
    const c = document.createElement("canvas"); c.width = 900; c.height = 220; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 900, 220); g.fillStyle = "#111"; g.font = "48px Helvetica, Arial"; g.fillText("Photosynthesis review sheet", 40, 120);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
    const id = await m.bringFile(new File([blob], "offline test.png", { type: "image/png" }));
    return { ...ui, read: m.now().state.nodes.get(id).text };
  });
  check("everything the app needs is kept on the device", kept.controlled && kept.files >= 180, JSON.stringify(kept));
  check("with the network off, a reload still shows the board, the cards and the ink", off.board && off.things >= 5 && off.cards >= 5 && off.strokes === 1, `${off.things} things, ${off.cards} card parts, ${off.strokes} stroke; fonts: ${off.fonts}`);
  check("with the network off, a picture's words are still read", /photosynthesis/i.test(off.read), off.read);
  await shot("i5-offline");
  await page.setOfflineMode(false);
  console.log(results.join("\n"));
}
