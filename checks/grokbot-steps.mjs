// The app's side of the moreganize bot in Grok Bot, in a browser: its code pasted and its day's reading filed.
// The gist is stood in for; the bot's own tool (public/grokbot.mjs) makes what is left, and the sealing and
// opening are the real ones. The bot only brings things in: the app does not ask it.
//   node checks/shot.mjs checks/grokbot-steps.mjs
import { toRead, seal, newKey, FILE } from "../public/grokbot.mjs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const check = (name, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const key = newKey(), gist = "0123456789abcdef0123456789abcdef", code = `mg1.${gist}.${key}`, asked = [];
  const left = toRead({ classes: [{ name: "Biology P3" }], assignments: [{ class: "Biology P3", title: "Cell diagram", due: "2026-12-15T23:59-05:00", details: "Label the organelles." }],
    mail: [{ from: "Ms Rivera", email: "rivera@school.org", subject: "Lab moved", firstLines: "Bring goggles on Friday", date: "2026-12-11T15:14-05:00" }] }, Date.now() - 2 * 3_600_000);
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type" };
  await page.setRequestInterception(true);
  page.on("request", async (req) => {
    const u = new URL(req.url());
    if (u.host === "api.github.com") { asked.push("GET the day"); return req.respond({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ files: { [FILE]: { content: await seal(key, left) } } }) }); }
    req.continue();
  });
  const tool = await page.evaluate(async () => { const r = await fetch("grokbot.mjs"); return r.status + " " + (await r.text()).includes("grokbot.mjs leave check.json"); });
  check("the bot's tool is served with the app", tool === "200 true", tool);
  await page.click(".main-menu-trigger"); await wait(300);
  await page.evaluate(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Settings"))?.click()); await wait(400);
  await page.evaluate(() => [...document.querySelectorAll(".connect .ways button")].find((b) => b.textContent === "Grok Bot").click()); await wait(400);
  await page.evaluate(() => { window.__copied = ""; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
  await page.evaluate(() => [...document.querySelectorAll(".connect ol button")].find((b) => /first message/.test(b.textContent)).click()); await wait(300);
  const steps = await page.evaluate(() => ({ n: document.querySelectorAll(".connect ol li").length, on: [...document.querySelectorAll(".connect .ways .on")].map((b) => b.textContent).join(), stuck: document.querySelector(".connect ol .problem")?.textContent ?? "",
    next: document.querySelector(".connect ol li:nth-child(2)")?.textContent ?? "", tool: /Download (\S+) to/.exec(window.__copied)?.[1] ?? "", links: [...document.querySelectorAll(".connect ol a")].map((a) => new URL(a.href).host).join() }));
  check("Grok Bot is a way of its own, with four steps and no dead end: opened on this Mac, the first message still copies, naming the tool where the app is published, and says what to do next", steps.n === 4 && steps.on === "Grok Bot" && !steps.stuck && /^https:\/\/[\w-]+\.github\.io\/moreganize\/grokbot\.mjs$/.test(steps.tool) && /Copied.*Now paste it into the Bot's chat/.test(steps.next) && steps.links === "grok.com,github.com", JSON.stringify(steps));
  // pasted the way the Bot says it, inside a sentence: kept clean, and synced with nothing else pressed
  await page.evaluate((text) => { const i = document.querySelector('.connect input[aria-label="bot code"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, text); i.dispatchEvent(new Event("input", { bubbles: true })); }, `Paste this into moreganize: \`${code}\`.`);
  await wait(1700);
  const kept = await page.evaluate(() => document.querySelector('.connect input[aria-label="bot code"]').value);
  check("the code pasted inside the Bot's sentence is kept clean, and syncs by itself", kept === code, kept.slice(0, 12) + "…");
  const a = await page.evaluate(() => { const s = window.moreganize.now().state; return { said: document.querySelector(".connect .row .hint")?.textContent, kinds: [...s.nodes.values()].map((n) => n.kind + ":" + n.title).filter((k) => /^(assignment|email):/.test(k)).sort(), line: document.querySelector('[data-line="google"] .say')?.textContent }; });
  await shot("g0-grokbot");
  check("the code pasted: what the Bot left is fetched, opened and filed, and its age said", a.kinds.join() === "assignment:Cell diagram,email:Lab moved" && /Read 2 hours ago/.test(a.said ?? "") && /your moreganize Bot in Grok Bot/.test(a.line ?? ""), JSON.stringify(a));
  const ai = await page.evaluate(() => ({ providers: [...document.querySelectorAll("select.field option")].map((o) => o.value).join(), asked: null }));
  check("the Bot is not offered as what the app asks, and only the day's reading was fetched", ai.providers === "radius,openai,anthropic" && new Set(asked).size === 1, ai.providers + " / " + [...new Set(asked)].join());
  const other = await page.evaluate(async (gist) => { const tries = [["https://gist.githubusercontent.com/raw/" + gist + "/answer-abcdef123.txt?t=1", {}], ["https://hooks.grokbot.example/r/abc", { method: "POST", body: "{}" }]]; const out = []; for (const [u, i] of tries) try { await window.moreganize.request(u, i); out.push("SENT"); } catch (e) { out.push(e.message.slice(0, 27)); } return out; }, gist);
  check("nothing is sent to a Bot's webhook, and nothing else is fetched from the gist", other.every((x) => x === "moreganize does not do this"), other.join(" / "));
}
