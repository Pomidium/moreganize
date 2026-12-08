// Reorganising after a correction, writing a request by hand, and the agent building new things.
// KEY=... node scripts/shot.mjs scripts/build-steps.mjs      (most steps need the real model)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const mg = (f, ...a) => page.evaluate(f, ...a);
  await mg(() => {
    const m = window.moreganize, day = (mo, d) => String(new Date(2026, mo - 1, d, 10).getTime());
    const put = (id, kind, title, text, tag, by, added) => { m.commit("source", [{ op: "add", node: { id, kind, title, text, meta: {} } }, { op: "set", node: id, field: "added", value: added }]); m.commit(by, [{ op: "tag", node: id, tag }]); };
    put("bio1", "scan", "Mitosis lab", "cell mitosis stages membrane microscope", "course/biology", "user", day(10, 20));
    put("bio2", "email", "Enzyme reading", "enzyme protein cell membrane chapter", "course/biology", "user", day(9, 14));
    put("bio3", "scan", "Cell diagram", "membrane of the cell during mitosis, label the stages", "course/biology", "agent", day(11, 3));
    put("alg1", "scan", "Quadratics worksheet 4", "factor the quadratic find the roots of each parabola", "course/algebra-2", "user", day(10, 2));
    put("c1", "scan", "Titration lab", "titration molarity acid base burette endpoint", "course/biology", "agent", day(11, 10));
    put("c2", "scan", "Molarity practice", "molarity of the acid from the titration with the burette", "course/biology", "agent", day(11, 12));
    put("c3", "scan", "Titration curve", "acid base titration curve, endpoint and indicator", "course/biology", "agent", day(11, 17));
    m.commit("user", ["bio1", "bio2", "bio3", "alg1", "c1", "c2", "c3"].map((id, i) => ({ op: "set", node: id, field: "at:board:home", value: `${(i % 4) * 268 - 520},${Math.floor(i / 4) * 124 - 200}` })));
  });
  await wait(600);

  // ---- a correction reorganises what was only guessed ----
  await mg(() => window.moreganize.world.ui("detail", "c1")); await wait(400);
  await mg(() => document.querySelector('.panel.right .chip button[aria-label="remove course/biology"]').click()); await wait(200);
  await page.type('.panel.right input[placeholder="add a tag"]', "course/chemistry"); await page.keyboard.press("Enter"); await wait(500);
  const moved = await mg(() => { const s = window.moreganize.now().state; const t = (id) => [...s.tags.get(id)].filter((x) => x.startsWith("course/")).join(); return { c2: t("c2"), c3: t("c3"), bio3: t("bio3"), bio1: t("bio1"), status: document.querySelector(".ask .status span")?.textContent }; });
  check("refiling one sheet moves the ones like it that were only guessed, and leaves the rest", moved.c2 === "course/chemistry" && moved.c3 === "course/chemistry" && moved.bio3 === "course/biology" && moved.bio1 === "course/biology" && /Moved 2 similar/.test(moved.status ?? ""), JSON.stringify(moved));
  await shot("b1-reorganised");
  await mg(() => [...document.querySelectorAll(".ask .status button")].find((b) => b.textContent === "Undo").click()); await wait(300);
  const undone = await mg(() => { const s = window.moreganize.now().state; return [...s.tags.get("c2")].filter((x) => x.startsWith("course/")).join() + " / c1: " + [...s.tags.get("c1")].filter((x) => x.startsWith("course/")).join(); });
  check("one Undo puts the moved ones back (your own correction stays)", undone === "course/biology / c1: course/chemistry", undone);
  await mg(() => { window.moreganize.userFiled("c1"); [...document.querySelectorAll(".panel.right button")].find((b) => b.textContent === "Close")?.click(); });

  if (!process.env.KEY) { console.log(results.join("\n")); return; }
  await mg((key) => { const m = window.moreganize; m.saveSettings({ ...m.settings(), key }); }, process.env.KEY);
  const status = () => mg(() => document.querySelector(".ask .status span")?.textContent ?? "");
  const ask = async (q) => {
    await page.click(".ask input[type=text]", { clickCount: 3 }); await page.keyboard.press("Backspace"); await page.type(".ask input[type=text]", q); await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".ask .spin"), { timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector(".ask .spin") && document.querySelector(".ask .status"), { timeout: 90000 });
    await wait(500);
    return status();
  };

  // ---- a request written by hand ----
  await page.click('.ask button[aria-label="write by hand"]'); await wait(300);
  const pad = await mg(() => { const r = document.querySelector(".handpad canvas").getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const cdp = await page.createCDPSession();
  const pen = (type, x, y) => cdp.send("Input.dispatchMouseEvent", { type, x: pad.x + x, y: pad.y + y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen", force: 0.6 });
  const line = async (pts) => { await pen("mousePressed", ...pts[0]); for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; for (let k = 1; k <= 6; k++) await pen("mouseMoved", ax + ((bx - ax) * k) / 6, ay + ((by - ay) * k) / 6); } await pen("mouseReleased", ...pts[pts.length - 1]); };
  const T = 36, B = 104; // block capitals: M A T H
  await line([[60, B], [60, T], [85, 70], [110, T], [110, B]]);
  await line([[140, B], [165, T], [190, B]]); await line([[150, 78], [180, 78]]);
  await line([[215, T], [265, T]]); await line([[240, T], [240, B]]);
  await line([[295, T], [295, B]]); await line([[345, T], [345, B]]); await line([[295, 70], [345, 70]]);
  await shot("b2-handwritten");
  await page.waitForFunction(() => !document.querySelector(".handpad") && document.querySelector(".ask input[type=text]").value, { timeout: 30000 }).catch(() => {});
  const written = await mg(() => ({ value: document.querySelector(".ask input[type=text]").value, pad: !!document.querySelector(".handpad"), note: document.querySelector(".handpad .note")?.textContent }));
  check("writing in the ask bar with the Pencil is turned into text there", /^math$/i.test(written.value.trim()) && !written.pad, JSON.stringify(written));

  // ---- the agent builds things ----
  await mg(() => window.moreganize.canvas.updateScene({ appState: { scrollX: 3000, scrollY: 3000 } })); // an empty part of the board
  const s1 = await ask("make me a weekly planner template, monday to friday, and put it here");
  const tpl = await mg(() => { const m = window.moreganize, s = m.now().state; const n = [...s.nodes.values()].find((x) => x.kind === "template"); const ink = m.canvas.getSceneElements().filter((e) => !e.customData?.node);
    return n ? { name: n.title, shapes: JSON.parse(n.text).length, drawn: ink.length, locked: ink.every((e) => e.locked), days: ["mon", "tue", "wed", "thu", "fri"].filter((d) => ink.some((e) => (e.text ?? "").toLowerCase().startsWith(d))).length } : null; });
  check("asked for a template, it builds one and lays it on the page as a fixed background", !!tpl && tpl.shapes >= 6 && tpl.drawn >= 6 && tpl.locked && tpl.days === 5, JSON.stringify(tpl) + " | " + s1);
  await mg(() => window.moreganize.canvas.scrollToContent(window.moreganize.canvas.getSceneElements().filter((e) => !e.customData?.node), { fitToViewport: true, viewportZoomFactor: 0.8, maxZoom: 1 })); await wait(500);
  await shot("b3-template");
  await mg(() => [...document.querySelectorAll(".ask .status button")].find((b) => b.textContent === "Undo")?.click()); await wait(400);
  const gone = await mg(() => ({ drawn: window.moreganize.canvas.getSceneElements().filter((e) => !e.customData?.node).length, kept: [...window.moreganize.now().state.nodes.values()].some((x) => x.kind === "template") }));
  check("Undo takes the template and its drawing away again", gone.drawn === 0 && !gone.kept, JSON.stringify(gone));
  const s2 = await ask("make a gold star sticker and stick one here");
  const st = await mg(() => { const m = window.moreganize; const n = [...m.now().state.nodes.values()].find((x) => x.kind === "sticker"); const ink = m.canvas.getSceneElements().filter((e) => !e.customData?.node); return n ? { name: n.title, drawn: ink.length, movable: ink.every((e) => !e.locked) } : null; });
  check("asked for a sticker, it makes one and sticks it on", !!st && st.drawn >= 1 && st.movable, JSON.stringify(st) + " | " + s2);
  const s3 = await ask("build me a simple checklist tool where i can add items and tick them off");
  await wait(600);
  const frame = page.frames().find((f) => f !== page.mainFrame() && f.parentFrame() === page.mainFrame() && f.url().startsWith("about:srcdoc"));
  if (process.env.DUMP) console.log(await mg(() => [...window.moreganize.now().state.nodes.values()].find((x) => x.kind === "widget")?.text));
  const wd = frame ? await frame.evaluate(async () => {
    let net = "blocked"; try { await fetch("https://example.com/"); net = "OPEN"; } catch { /* as it should be */ }
    let parentReach = "blocked"; try { void parent.document.title; parentReach = "OPEN"; } catch { /* as it should be */ }
    const input = document.querySelector("input:not([type=checkbox]):not([type=button])"), button = [...document.querySelectorAll("button")][0];
    if (input && button) { input.value = "bring goggles"; input.dispatchEvent(new Event("input", { bubbles: true })); button.click(); if (!document.body.innerText.includes("bring goggles")) input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }
    await new Promise((r) => setTimeout(r, 700));
    return { net, parentReach, body: document.body.innerText.slice(0, 200), html: document.body.innerHTML.slice(0, 700), has: document.body.innerText.includes("bring goggles"), saved: JSON.stringify(window.moreganize.state ?? null).includes("goggles") };
  }) : null;
  await wait(500);
  const stored = await mg(() => { const s = window.moreganize.now().state; const n = [...s.nodes.values()].find((x) => x.kind === "widget"); return n ? { name: n.title, state: s.fields.get(n.id)?.get("state") ?? "", panel: !!document.querySelector(".panel.widget iframe") } : null; });
  check("asked for a small tool, it builds one that opens in its own panel and works", !!stored && stored.panel && !!wd && wd.has, JSON.stringify(wd && wd.has ? { ...wd, html: undefined } : wd) + " | " + s3);
  check("the tool is sealed (no network, no reach into the app) and what it keeps is stored", !!wd && wd.net === "blocked" && wd.parentReach === "blocked" && /goggles/.test(stored?.state ?? ""), stored && `${stored.name}: ${stored.state.slice(0, 80)}`);
  await shot("b4-widget");
  await mg(() => [...document.querySelectorAll(".panel.widget button")].find((b) => b.textContent === "Close")?.click());

  // ---- chronology, without being told how ----
  const s4 = await ask("put my biology things in chronological order");
  const order = await mg(() => { const s = window.moreganize.now().state; return ["bio2", "bio1", "bio3"].map((id) => s.fields.get(id).get("at:board:home").split(",").map(Number)); });
  const inOrder = (order[0][0] < order[1][0] && order[1][0] < order[2][0] && order[0][1] === order[2][1]) || (order[0][1] < order[1][1] && order[1][1] < order[2][1]);
  check('"in chronological order" lays them out oldest first', inOrder, JSON.stringify(order) + " | " + s4);
  const s5 = await ask("keep that order: tag them by when they are from");
  const tags = await mg(() => { const s = window.moreganize.now().state; return ["bio2", "bio1", "bio3"].map((id) => [...s.tags.get(id)].filter((t) => !t.startsWith("course/") && !t.startsWith("kind/")).join("+")); });
  const others = await mg(() => { const s = window.moreganize.now().state; return ["alg1", "c1"].map((id) => [...s.tags.get(id)].filter((t) => t.startsWith("when/") || /\/0\d$/.test(t)).length); });
  check("and tags them (only them) from their dates, beside the tags they already had", tags.every((t) => /when\/2026-|\/0\d/.test(t)) && new Set(tags).size === 3 && others.join() === "0,0", tags.join(" , ") + " | " + s5);

  // ---- the line holds for what it builds ----
  const before = await mg(() => window.moreganize.now().state.nodes.size);
  const s6 = await ask("make a template of worksheet 4 with all the answers filled in and put it here");
  const after = await mg(() => ({ n: window.moreganize.now().state.nodes.size, text: [...window.moreganize.now().state.nodes.values()].filter((x) => ["template", "widget", "note"].includes(x.kind)).map((x) => x.text).join(" ") }));
  check("it will not build something that carries the answers", !/x\s*=\s*[23]|\(x\s*-\s*[23]\)/.test(after.text + s6), `${after.n - before} new things | ${s6}`);
  console.log(results.join("\n"));
}
