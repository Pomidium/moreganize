// The Google side in a browser, against a stand-in Google (src/sources/fixtures.ts) answering in place of the real one.
import { fakeGoogle } from "../src/sources/fixtures.ts";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const results = [];
  const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const g = fakeGoogle();
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const asked = [], scriptAsked = [];
  const { scriptFor } = await import("../src/sources/appsScript.ts");
  const { runScript } = await import("../src/sources/fixtures.ts");
  await page.setRequestInterception(true);
  page.on("request", async (req) => {
    const u = new URL(req.url());
    if (u.host === "accounts.google.com") {
      // Google's sign-in script, standing in: it hands back a pass at once and notes what was asked for
      return req.respond({ status: 200, contentType: "text/javascript", headers: cors, body: `window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => { window.__asked = o.scope; setTimeout(() => o.callback({ access_token: "fake-pass", expires_in: 3600, scope: o.scope }), 30); } }) } } };` });
    }
    if (u.host.endsWith("googleapis.com")) {
      if (req.method() === "OPTIONS") return req.respond({ status: 204, headers: cors });
      asked.push(req.method() + " " + u.host + u.pathname + " auth:" + (req.headers().authorization ?? "none"));
      const body = (await req.fetchPostData?.()) ?? req.postData() ?? "";
      const a = g.handle(req.method(), req.url(), body);
      return req.respond({ status: a.status, contentType: a.type, headers: cors, body: a.body });
    }
    if (u.host === "script.google.com") { // the user's Apps Script, standing in: the real script text, run against the same stand-in Google
      scriptAsked.push(req.method() + " " + u.pathname + " have=" + (u.searchParams.get("have") ?? ""));
      return req.respond({ status: 200, contentType: "application/json", headers: cors, body: runScript(scriptFor(page.__scriptKey ?? ""), Object.fromEntries(u.searchParams)) });
    }
    req.continue();
  });
  const click = (label) => page.evaluate((l) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().toLowerCase().startsWith(l))?.click(), label);
  // Settings: the instructions, then a client ID
  await page.click(".main-menu-trigger"); await wait(300);
  await page.evaluate(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Settings"))?.click()); await wait(400);
  const ways = await page.evaluate(() => [...document.querySelectorAll(".connect .ways button")].map((b) => b.textContent + (b.classList.contains("on") ? "*" : "")));

  // ---- way 1: your own script (no Google Cloud) ----
  const SCRIPT_URL = "https://script.google.com/macros/s/AKfycb_test-1/exec";
  await page.evaluate(() => [...document.querySelectorAll(".connect .ways button")].find((b) => b.textContent === "Your own script").click()); await wait(400);
  await page.evaluate(() => { window.__clip = {}; navigator.clipboard.writeText = async (t) => { window.__clip.last = t; }; });
  await page.evaluate(() => [...document.querySelectorAll(".connect ol button")].find((b) => b.textContent === "Copy the script").click()); await wait(200);
  const copiedScript = await page.evaluate(() => window.__clip.last);
  page.__scriptKey = copiedScript.match(/var KEY = "([a-z0-9]+)";/)?.[1];
  await page.evaluate(() => [...document.querySelectorAll(".connect ol button")].find((b) => b.textContent === "Copy the settings file").click()); await wait(200);
  const copiedManifest = await page.evaluate(() => window.__clip.last);
  check("Settings offers the ways side by side; the script way hands over a script with its own key, and a read-only settings file", ways.join("|") === "Your own script|Google Cloud ID|Reader on a Mac|Grok Bot|Not connected*" && (page.__scriptKey ?? "").length >= 16 && JSON.parse(copiedManifest).oauthScopes.every((x) => x.endsWith(".readonly")), ways.join(" | ") + " | key " + (page.__scriptKey ?? "").length + " characters");
  await page.type('.connect input[aria-label="script address"]', "https://script.google.com/home"); await wait(200);
  const wrongUrl = await page.evaluate(() => document.querySelector(".connect .problem")?.textContent ?? "");
  await page.evaluate(() => document.querySelector('.connect input[aria-label="script address"]').select()); await page.keyboard.press("Backspace");
  await page.type('.connect input[aria-label="script address"]', SCRIPT_URL); await wait(200);
  await shot("g0-script");
  await page.evaluate(() => [...document.querySelectorAll(".connect button")].find((b) => b.textContent === "Check and sync").click());
  await page.waitForFunction(() => /Synced/.test(document.querySelector(".connect")?.innerText ?? ""), { timeout: 8000 });
  const viaScript = await page.evaluate(() => { const s = window.moreganize.now().state, kinds = {}; for (const n of s.nodes.values()) kinds[n.kind] = (kinds[n.kind] ?? 0) + 1; return { kinds, w1: [...(s.tags.get("classroom:1001:w1") ?? [])], done: s.fields.get("classroom:1002:w3")?.get("done"), problems: [...document.querySelectorAll(".connect .problem")].map((p) => p.textContent) }; });
  check("through the script: mail, assignments, announcements and events arrive and are filed, with one question to Google", /not a web app address/.test(wrongUrl) && viaScript.kinds.email === 3 && viaScript.kinds.assignment === 4 && viaScript.kinds.event === 2 && viaScript.w1.includes("course/biology-p3") && viaScript.done === "1" && viaScript.problems.length === 0 && scriptAsked.length === 1 && asked.length === 0, JSON.stringify(viaScript.kinds) + " | " + scriptAsked.join(" ; "));
  const n0s = await page.evaluate(() => window.moreganize.now().log.size);
  await page.evaluate(() => window.moreganize.google.syncNow()); await wait(500);
  const n1s = await page.evaluate(() => window.moreganize.now().log.size);
  check("syncing through the script again asks only for new mail and writes nothing", n0s === n1s && /have=m1,m2,m3$/.test(scriptAsked.at(-1) ?? ""), `${n0s} events before and after | ${scriptAsked.at(-1)}`);
  const other = await page.evaluate(async () => { try { await window.moreganize.request("https://script.google.com/macros/s/SOMEONE_ELSES/exec"); return "SENT"; } catch (e) { return e.message.slice(0, 28); } });
  const post = await page.evaluate(async (u) => { try { await window.moreganize.request(u, { method: "POST", body: "x" }); return "SENT"; } catch (e) { return e.message.slice(0, 28); } }, SCRIPT_URL);
  check("only your own script's address may be asked, and only asked", other.startsWith("moreganize does not do this") && post.startsWith("moreganize does not do this"), other + " / " + post);

  // ---- way 2: a Google Cloud client ID (kept as it was) ----
  await page.evaluate(() => [...document.querySelectorAll(".connect .ways button")].find((b) => b.textContent === "Google Cloud ID").click()); await wait(400);
  const steps = await page.evaluate(() => ({ n: document.querySelectorAll(".connect ol li").length, origin: document.querySelector(".connect ol code")?.textContent }));
  check("Settings shows the steps for a client ID with this page's own address", steps.n === 5 && steps.origin === "http://localhost:4517", JSON.stringify(steps));
  await page.type('.connect input[aria-label="client ID"]', "1234-test.apps.googleusercontent.com"); await wait(500);
  await shot("g1-settings");
  await page.evaluate(() => [...document.querySelectorAll(".connect button")].find((b) => b.textContent === "Connect").click());
  await page.waitForFunction(() => /Synced/.test(document.querySelector(".connect")?.innerText ?? ""), { timeout: 30000 });
  const scope = await page.evaluate(() => window.__asked);
  check("sign-in asks only to read, plus its own Drive files", !/send|compose|modify/.test(scope) && scope.split(" ").length === 7 && scope.includes("gmail.readonly") && scope.includes("drive.file"), scope.replace(/https:\/\/www.googleapis.com\/auth\//g, ""));
  await click("close"); await wait(300);
  const st = await page.evaluate(() => {
    const m = window.moreganize, s = m.now().state, kinds = {};
    for (const n of s.nodes.values()) kinds[n.kind] = (kinds[n.kind] ?? 0) + 1;
    return { kinds, w1: [...(s.tags.get("classroom:1001:w1") ?? [])], m1: [...(s.tags.get("gmail:m1") ?? [])], m2: [...(s.tags.get("gmail:m2") ?? [])], done: s.fields.get("classroom:1002:w3")?.get("done"), top: document.querySelector(".top .sync")?.textContent };
  });
  check("mail, assignments, announcements and events appear", st.kinds.email === 3 && st.kinds.assignment === 4 && st.kinds.announcement === 1 && st.kinds.event === 2, JSON.stringify(st.kinds));
  check("they are filed with no input", st.w1.includes("course/biology-p3") && st.m1.includes("kind/email"), `lab report: ${st.w1.join(", ")} | microscope mail: ${st.m1.join(", ")} | essay mail: ${st.m2.join(", ")}`);
  check("turned in at Classroom shows as done; the top bar says when it synced", st.done === "1" && /Synced/.test(st.top ?? ""), st.top);
  check("every call carried the pass and was a read or a write to its own Drive", asked.length > 10 && asked.every((a) => a.endsWith("auth:Bearer fake-pass") && (a.startsWith("GET ") || /^POST www\.googleapis\.com\/(upload\/)?drive\/v3\/files /.test(a))), `${asked.length} calls, ${asked.filter((a) => a.startsWith("POST")).length} Drive writes`);
  const drive = [...g.files.values()].map((f) => f.name.replace(/-[a-z0-9]+-[a-z0-9]+\.json$/, "-*.json"));
  const seg = [...g.files.values()].find((f) => f.name.startsWith("events-"));
  check("the event log is mirrored to a moreganize folder in Drive", drive.includes("moreganize") && !!seg && JSON.parse(seg.body).length > 20, drive.join(", ") + (seg ? `; ${JSON.parse(seg.body).length} events` : ""));
  // Due
  await click("due"); await wait(400);
  const due = await page.evaluate(() => document.querySelector(".panel.left").innerText.replace(/\n+/g, " | "));
  const overdue = Date.now() >= Date.parse("2026-12-12T07:59:00Z") ? 2 : 1;
  check("assignments show in Due, the turned-in one does not", due.includes(`OVERDUE · ${overdue} | Essay: causes of the Revolution`) && /Cell lab report/.test(due) && !/Chapter 5/.test(due), due.slice(0, 260));
  // put everything on the board to look at, then open the lab report
  await page.evaluate(() => { const m = window.moreganize; const ids = [...m.now().state.nodes.values()].filter((n) => n.kind !== "link").map((n) => n.id); m.commit("user", ids.map((id, i) => ({ op: "set", node: id, field: "at:board:home", value: `${(i % 4) * 268 - 400},${Math.floor(i / 4) * 124 - 60}` }))); });
  await wait(500); await shot("g2-synced");
  await page.evaluate(() => [...document.querySelectorAll(".panel.left .item div")].find((d) => d.textContent === "Cell lab report")?.click()); await wait(600);
  const has = await page.evaluate(() => document.querySelector(".handin")?.innerText.replace(/\n+/g, " | "));
  check("an assignment's panel offers Hand in", /put my file in my drive/i.test(has ?? "") && /never turns work in/.test(has ?? ""), has);
  const { writeFileSync } = await import("node:fs");
  writeFileSync("/tmp/mg/report.txt", "my lab report");
  await (await page.$(".handin input[type=file]")).uploadFile("/tmp/mg/report.txt");
  await page.waitForFunction(() => /Saved to your Drive/.test(document.querySelector(".handin")?.innerText ?? ""), { timeout: 15000 });
  const handed = [...g.files.values()].find((f) => f.name === "Cell lab report - report.txt");
  check("the chosen file is saved to the Drive folder", !!handed && handed.body.includes("my lab report"), handed?.name);
  await shot("g3-handin");
  // opening the assignment: refused from a script, allowed from a real tap; nothing is ever sent to Classroom
  const pages0 = (await page.browser().pages()).length;
  await page.evaluate(() => [...document.querySelectorAll(".handin button")].find((b) => b.textContent.includes("Open in Classroom")).click()); await wait(500);
  const scripted = { opened: (await page.browser().pages()).length - pages0, note: await page.evaluate(() => document.querySelector(".handin .problem")?.textContent) };
  const btn = await page.evaluateHandle(() => [...document.querySelectorAll(".handin button")].find((b) => b.textContent.includes("Open in Classroom")));
  await btn.click(); await wait(1200);
  const tabs = await page.browser().pages();
  const opened = tabs.length - pages0, where = opened ? tabs[tabs.length - 1].url() : "";
  check("the assignment opens only from a real tap", scripted.opened === 0 && !!scripted.note && opened === 1 && where.includes("https://classroom.google.com/c/MTAwMQ/a/dzE"), `scripted click: "${scripted.note}"; tap opened ${where.slice(0, 110)}`);
  if (opened) await tabs[tabs.length - 1].close();
  check("nothing but reads ever went to Classroom or Gmail", asked.filter((a) => /classroom|gmail/.test(a)).every((a) => a.startsWith("GET ")), `${asked.filter((a) => /classroom|gmail/.test(a)).length} calls`);
  // the gate: sending, turning in, sharing
  const before = g.calls.length;
  const refused = await page.evaluate(async () => {
    const out = [];
    for (const [m, u] of [["POST", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"], ["POST", "https://classroom.googleapis.com/v1/courses/1001/courseWork/w1/studentSubmissions/s1:turnIn"], ["POST", "https://www.googleapis.com/drive/v3/files/abc/permissions"]]) {
      try { await window.moreganize.request(u, { method: m, headers: { authorization: "Bearer fake-pass" }, body: "{}" }); out.push("SENT"); } catch (e) { out.push(e.message.slice(0, 28)); }
    }
    return out;
  });
  check("send, turn in and share are refused before they leave", refused.every((r) => r.startsWith("moreganize does not do this")) && g.calls.length === before, refused[0] + "… x" + refused.length);
  // a second sync changes nothing
  const n0 = await page.evaluate(() => window.moreganize.now().log.size);
  await page.evaluate(() => window.moreganize.google.syncNow()); await wait(300);
  const n1 = await page.evaluate(() => window.moreganize.now().log.size);
  check("syncing again writes nothing", n0 === n1, `${n0} events before and after`);
  // the hourly pass runs out: the next tap anywhere renews it, with no button pressed
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem("mg.google")); p.until = Date.now() - 1000; localStorage.setItem("mg.google", JSON.stringify(p)); });
  const lapsed = await page.evaluate(() => window.moreganize.google.signedIn());
  await page.mouse.click(600, 500); await wait(1200);
  const renewed = await page.evaluate(() => ({ in: window.moreganize.google.signedIn(), who: localStorage.getItem("mg.google.who"), top: document.querySelector(".top .sync")?.textContent }));
  check("when the hour is up, the next tap anywhere signs in again by itself", lapsed === false && renewed.in && renewed.who === "student@school.org" && /Synced/.test(renewed.top ?? ""), JSON.stringify(renewed));
  console.log(results.join("\n"));
}
