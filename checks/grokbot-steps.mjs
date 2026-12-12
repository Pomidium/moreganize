// The app's side of the moreganize bot in Grok Bot, in a browser: its code pasted, its day's reading filed, a question
// sent to its webhook and its sealed reply opened. Grok Bot and the gist are stood in for; the bot's own tool
// (public/grokbot.mjs) makes what is left, and the sealing and opening are the real ones.
//   node checks/shot.mjs checks/grokbot-steps.mjs
import { toRead, toAnswer, seal, newKey, FILE } from "../public/grokbot.mjs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const check = (name, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const key = newKey(), gist = "0123456789abcdef0123456789abcdef", code = `mg1.${gist}.${key}`, hook = "https://hooks.grokbot.example/r/abc", asked = [], bodies = [];
  const left = toRead({ classes: [{ name: "Biology P3" }], assignments: [{ class: "Biology P3", title: "Cell diagram", due: "2026-12-15T23:59-05:00", details: "Label the organelles." }],
    mail: [{ from: "Ms Rivera", email: "rivera@school.org", subject: "Lab moved", firstLines: "Bring goggles on Friday", date: "2026-12-11T15:14-05:00" }] }, Date.now() - 2 * 3_600_000);
  const answers = new Map();
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type" };
  await page.setRequestInterception(true);
  page.on("request", async (req) => {
    const u = new URL(req.url());
    if (u.host === "api.github.com") { asked.push("GET the day"); return req.respond({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ files: { [FILE]: { content: await seal(key, left) } } }) }); }
    if (u.host === "hooks.grokbot.example") {
      if (req.method() === "OPTIONS") return req.respond({ status: 204, headers: cors });
      const ask = JSON.parse(req.postData()).moreganize; bodies.push({ ...ask, auth: req.headers().authorization }); asked.push("POST the hook");
      // the stand-in Bot: a moment later its reply lies sealed in the gist
      const guard = /^You check one reply/.test(ask.system), ready = /single word: ready/.test(ask.system);
      setTimeout(async () => answers.set(ask.id, await seal(key, toAnswer(ask.id, guard ? "OK" : ready ? "ready" : "Cell diagram is due Tuesday; Ms Rivera moved the lab."))), 1500);
      return req.respond({ status: 200, contentType: "application/json", headers: cors, body: "{}" });
    }
    if (u.host === "gist.githubusercontent.com") {
      const id = /^\/raw\/0123456789abcdef0123456789abcdef\/answer-([\w-]+)\.txt$/.exec(u.pathname)?.[1]; asked.push("GET a reply");
      return answers.has(id) ? req.respond({ status: 200, contentType: "text/plain", headers: cors, body: answers.get(id) }) : req.respond({ status: 404, contentType: "text/plain", headers: cors, body: "404: Not Found" });
    }
    req.continue();
  });
  const tool = await page.evaluate(async () => { const r = await fetch("grokbot.mjs"); return r.status + " " + (await r.text()).includes("grokbot.mjs leave check.json"); });
  check("the bot's tool is served with the app", tool === "200 true", tool);
  await page.click(".main-menu-trigger"); await wait(300);
  await page.evaluate(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Settings"))?.click()); await wait(400);
  await page.evaluate(() => [...document.querySelectorAll(".connect .ways button")].find((b) => b.textContent === "Grok Bot").click()); await wait(400);
  const steps = await page.evaluate(() => ({ n: document.querySelectorAll(".connect ol li").length, on: [...document.querySelectorAll(".connect .ways .on")].map((b) => b.textContent).join(), local: document.querySelector(".connect ol .problem")?.textContent ?? "" }));
  check("Grok Bot is a way of its own, with its five steps; opened from this Mac, it says the Bot cannot fetch its tool from here", steps.n === 5 && steps.on === "Grok Bot" && /web address/.test(steps.local), JSON.stringify(steps));
  await page.type('.connect input[aria-label="bot code"]', code); await wait(200);
  await page.evaluate(() => [...document.querySelectorAll(".connect button")].find((b) => b.textContent === "Check and sync").click()); await wait(1500);
  const a = await page.evaluate(() => { const s = window.moreganize.now().state; return { said: document.querySelector(".connect .row .hint")?.textContent, kinds: [...s.nodes.values()].map((n) => n.kind + ":" + n.title).filter((k) => /^(assignment|email):/.test(k)).sort(), line: document.querySelector('[data-line="google"] .say')?.textContent }; });
  await shot("g0-grokbot");
  check("the code pasted: what the Bot left is fetched, opened and filed, and its age said", a.kinds.join() === "assignment:Cell diagram,email:Lab moved" && /Read 2 hours ago/.test(a.said ?? "") && /your moreganize Bot in Grok Bot/.test(a.line ?? ""), JSON.stringify(a));
  // asking: the Bot as the AI provider (its webhook's address and key)
  await page.select("select.field", "grokbot"); await wait(200);
  const hint = await page.evaluate(() => [...document.querySelectorAll(".hint")].some((h) => /webhook URL of its/.test(h.textContent)));
  await page.evaluate((hook) => { const s = window.moreganize.settings(); window.moreganize.saveSettings({ ...s, baseUrl: hook, key: "whk_secret" }); }, hook);
  const t0 = Date.now();
  const out = await page.evaluate(() => window.moreganize.ask("what is due and what is new?").then((o) => o.status, (e) => "ERROR " + e.message));
  check("asked in the app, the Bot's sealed reply is what the app says", out === "Cell diagram is due Tuesday; Ms Rivera moved the lab." && hint, out + ` after ${Math.round((Date.now() - t0) / 1000)}s`);
  const b = bodies[0] ?? {};
  check("the webhook got the question with its key, the app's instructions and tools, and no other address was asked", b.auth === "Bearer whk_secret" && b.tools?.length > 3 && b.messages?.at(-1)?.text === "what is due and what is new?" && bodies.length === 2 && /^You check one reply/.test(bodies[1].system) && new Set(asked).size === 3, [...new Set(asked)].join(" / ") + ` ${bodies.length} runs`);
  const other = await page.evaluate(async (gist) => { const tries = [["https://gist.githubusercontent.com/raw/ffffffffffffffffffffffffffffffff/answer-abcdef123.txt?t=1", {}], [`https://gist.githubusercontent.com/raw/${gist}/moreganize.txt`, {}], ["https://hooks.other.example/r/abc", { method: "POST", body: "{}" }]]; const out = []; for (const [u, i] of tries) try { await window.moreganize.request(u, i); out.push("SENT"); } catch (e) { out.push(e.message.slice(0, 27)); } return out; }, gist);
  check("another gist, another file there, another webhook: refused", other.every((x) => x === "moreganize does not do this"), other.join(" / "));
}
