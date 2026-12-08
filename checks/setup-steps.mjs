// The first open and the setup checklist, against a stand-in AI provider and a stand-in Google.
// FIRST=1 node checks/shot.mjs checks/setup-steps.mjs
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const { scriptFor } = await import("../src/sources/appsScript.ts");
  const { runScript } = await import("../src/sources/fixtures.ts");
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const school = { blocked: true }; // a school that refuses Classroom, until it is switched off below
  let secret = "", aiAsked = 0;
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const u = new URL(req.url());
    if (u.host === "ai.test") { // the AI provider, standing in: one key is good, any other is refused as a real one refuses
      if (req.method() === "OPTIONS") return req.respond({ status: 204, headers: cors });
      aiAsked++;
      const good = req.headers().authorization === "Bearer good-key";
      return req.respond({ status: good ? 200 : 401, contentType: "application/json", headers: cors, body: JSON.stringify(good ? { choices: [{ message: { content: "ready" } }] } : { error: { message: "Incorrect API key provided." } }) });
    }
    if (u.host === "script.google.com") return req.respond({ status: 200, contentType: "application/json", headers: cors, body: runScript(scriptFor(secret), Object.fromEntries(u.searchParams), school) });
    req.continue();
  });
  // what the checklist shows: each line's mark and words, and under Google each part's mark
  const list = () => page.evaluate(() => {
    const out = { title: document.querySelector(".sheet h2")?.textContent ?? null, head: document.querySelector(".setup > .label")?.textContent ?? "" };
    for (const l of document.querySelectorAll(".setup .line")) {
      out[l.dataset.line] = l.dataset.mark; out[l.dataset.line + ":say"] = l.querySelector(".say").textContent;
      for (const p of l.querySelectorAll("li")) out[p.querySelector("b").textContent.split(/[ ,:]/)[0]] = p.dataset.mark;
    }
    return out;
  });
  const menuSays = async () => {
    await page.click(".main-menu-trigger"); await wait(300);
    const t = await page.evaluate(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Settings"))?.textContent ?? "");
    await page.keyboard.press("Escape"); await wait(200);
    return t;
  };
  const openSettings = async () => { await page.click(".main-menu-trigger"); await wait(300); await page.evaluate(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Settings"))?.click()); await wait(400); };
  const fill = async (sel, text) => { await page.focus(sel); await page.evaluate((q) => document.querySelector(q).select(), sel); await page.keyboard.press("Backspace"); if (text) await page.type(sel, text); await wait(150); };
  const press = (sel, text) => page.evaluate((s, t) => [...document.querySelectorAll(s)].find((b) => b.textContent.trim().startsWith(t))?.click(), sel, text);

  // 1. the first open
  await wait(500);
  const a = await list();
  await shot("s1-welcome");
  check("the first open is the welcome, with the checklist: nothing ticked, two things to do", a.title === "Welcome to moreganize" && a.key === "todo" && a.google === "todo" && a.first === "todo" && /2 to do/.test(a.head), JSON.stringify(a));
  await press(".sheet button", "Later"); await wait(300);
  await page.reload({ waitUntil: "networkidle0" }); await wait(600);
  const again = await page.evaluate(() => !!document.querySelector(".sheet"));
  const menu1 = await menuSays();
  check("it comes up by itself once only; afterwards the menu says what is left", !again && /Settings · 2 to set up/.test(menu1), `sheet after reload: ${again} | menu: "${menu1}"`);

  // 2. the AI key: typed is not working
  await openSettings();
  await page.select(".sheet select.field", "openai");
  await fill('.sheet input[placeholder="a small, fast model is enough"]', "small-model");
  await page.evaluate(() => { const m = window.moreganize; m.saveSettings({ ...m.settings(), baseUrl: "https://ai.test/v1" }); }); // the stand-in's address
  await press(".sheet button", "Close"); await openSettings();
  const noKey = await list();
  await fill('.sheet input[type="password"]', "bad-key");
  const typed = await list();
  await press('.setup [data-line="key"] button', ""); await wait(700);
  const refused = await list();
  await shot("s2-refused");
  await fill('.sheet input[type="password"]', "good-key");
  const retyped = await list();
  await press('.setup [data-line="key"] button', ""); await wait(700);
  const works = await list();
  check("a key is not ticked for being typed: untried, then refused with the provider's own words, then working",
    noKey.key === "todo" && typed.key === "todo" && /not tried/.test(typed["key:say"]) && refused.key === "trouble" && /401/.test(refused["key:say"]) && retyped.key === "todo" && works.key === "done" && /small-model/.test(works["key:say"]) && aiAsked === 2,
    JSON.stringify({ typed: typed["key:say"], refused: refused["key:say"], retyped: retyped.key, works: works["key:say"], aiAsked }));
  const kept = await page.evaluate(() => localStorage.getItem("mg.key.check"));
  check("what is remembered about the key does not hold the key", !!kept && !kept.includes("good-key"), kept);

  // 3. Google: not connecting is a choice
  await press(".connect .ways button", "Not connected"); await wait(300);
  const off = await list();
  check("choosing Not connected is skipped, not left to do", off.google === "skipped" && /all set/.test(off.head), JSON.stringify({ google: off.google, head: off.head }));

  // 4. Google by the user's own script, at a school that refuses Classroom
  await press(".connect .ways button", "Your own script"); await wait(400);
  secret = await page.evaluate(() => window.moreganize.settings().googleSecret ?? "");
  const chosen = await list();
  await fill('.connect input[aria-label="script address"]', "https://script.google.com/macros/s/AKfycbxSTANDIN/exec");
  await press(".connect button", "Check and sync");
  await page.waitForFunction(() => /Synced/.test(document.querySelector(".connect")?.innerText ?? ""), { timeout: 8000 }); await wait(300);
  const blocked = await list();
  await page.evaluate(() => document.querySelector(".sheet .box").scrollTo(0, 0)); await wait(200);
  await shot("s3-school");
  check("each Google service stands by itself: a school that refuses Classroom leaves mail and calendar ticked",
    chosen.google === "todo" && chosen.Your === "todo" && blocked.google === "trouble" && blocked.Your === "done" && blocked.The === "done" && blocked.Mail === "done" && blocked.Classroom === "trouble" && blocked.Calendar === "done",
    JSON.stringify({ chosen: [chosen.Your, chosen.The], blocked: [blocked.Your, blocked.The, blocked.Mail, blocked.Classroom, blocked.Calendar], say: blocked["google:say"] }));
  school.blocked = false;
  await press(".connect button", "Check and sync"); await wait(1500);
  const all = await list();
  await page.evaluate(() => document.querySelector(".sheet .box").scrollTo(0, 0)); await wait(200);
  await shot("s4-set");
  check("when everything answers the list says so, and what arrived ticks the first thing", all.google === "done" && all.key === "done" && all.first === "done" && off.first === "todo" && /all set/.test(all.head), JSON.stringify({ google: all["google:say"], first: all["first:say"], head: all.head }));
  await press(".sheet button", "Close"); await wait(300);
  const menu2 = await menuSays();
  check("with nothing left the menu says only Settings", menu2.trim() === "Settings", `"${menu2}"`);

  // 5. reality afterwards: a key that stops working is found by use, not only by Test
  await page.evaluate(() => { const m = window.moreganize; m.saveSettings({ ...m.settings(), key: "expired-key" }); });
  await page.type('.ask input[type="text"]', "find my lab"); await page.keyboard.press("Enter"); await wait(900);
  const menu3 = await menuSays();
  await openSettings();
  const later = await list();
  check("a key the provider later refuses in ordinary use shows as needing a look", later.key === "trouble" && /1 to set up/.test(menu3), JSON.stringify({ key: later.key, say: later["key:say"], menu: menu3 }));
  console.log(results.join("\n"));
}
