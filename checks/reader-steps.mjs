// The app's side of the reader on a Mac, in a browser: the code pasted, what the reader left fetched, opened and filed.
// The place it is left (a gist) is stood in for; the sealing and opening are the real ones.
//   node checks/shot.mjs checks/reader-steps.mjs
import { seal, newKey, makeCode, FILE } from "../src/sources/reader.ts";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const check = (name, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  const key = newKey(), gist = "0123456789abcdef0123456789abcdef", code = makeCode(gist, key), asked = [];
  let left = { read: Date.now() - 20 * 60_000, errors: {}, events: [], courses: [{ id: "617", name: "Biology P3" }],
    work: { 617: [{ id: "733", courseId: "617", title: "Cell diagram", description: "Label the organelles.", alternateLink: "https://classroom.google.com/c/x/a/y/details", dueDate: { year: 2026, month: 12, day: 12 }, dueTime: { hours: 13, minutes: 0 } }] },
    posts: { 617: [] }, submissions: { 617: [] }, mailIds: [{ id: "19abc" }],
    mail: [{ id: "19abc", threadId: "19abc", internalDate: String(Date.now()), snippet: "Bring goggles on Friday", payload: { headers: [{ name: "From", value: "Ms Rivera <rivera@school.org>" }, { name: "Subject", value: "Lab moved" }] } }] };
  await page.setRequestInterception(true);
  page.on("request", async (req) => {
    const u = new URL(req.url());
    if (u.host !== "api.github.com") return req.continue();
    asked.push(req.method() + " " + u.pathname);
    req.respond({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ files: { [FILE]: { content: await seal(key, left) } } }) });
  });
  await page.click(".main-menu-trigger"); await wait(300);
  await page.evaluate(() => [...document.querySelectorAll(".dropdown-menu-item")].find((b) => b.textContent.includes("Settings"))?.click()); await wait(400);
  await page.evaluate(() => [...document.querySelectorAll(".connect .ways button")].find((b) => b.textContent === "Reader on a Mac").click()); await wait(400);
  await page.type('.connect input[aria-label="reader code"]', code.slice(0, 20)); await wait(200);
  const half = await page.evaluate(() => document.querySelector(".connect .problem")?.textContent ?? "");
  await page.type('.connect input[aria-label="reader code"]', code.slice(20)); await wait(200);
  const sync = async () => { await page.evaluate(() => [...document.querySelectorAll(".connect button")].find((b) => b.textContent === "Check and sync").click()); await wait(1200); return page.evaluate(() => { const s = window.moreganize.now().state; return { said: document.querySelector(".connect .row .hint")?.textContent, kinds: [...s.nodes.values()].map((n) => n.kind + ":" + n.title).filter((k) => /^(assignment|email)/.test(k)).sort(), due: [...s.nodes.values()].find((n) => n.kind === "assignment")?.meta.due, problems: [...document.querySelectorAll(".connect .problem")].map((p) => p.textContent), size: window.moreganize.now().log.size }; }); };
  const a = await sync();
  await shot("r0-reader");
  check("half a code is said to be half a code", /not a whole code/.test(half), half);
  check("the code pasted: what the Mac left is fetched once, opened and filed, and how old it is is said", a.kinds.join() === "assignment:Cell diagram,email:Lab moved" && Number(a.due) === Date.UTC(2026, 11, 12, 13, 0) && a.problems.length === 0 && /Read 20 minutes ago/.test(a.said ?? "") && asked.join() === "GET /gists/" + gist, JSON.stringify(a) + " | " + asked.join());
  const b = await sync();
  check("again: nothing written", b.size === a.size, `${a.size} then ${b.size}`);
  left = { ...left, read: Date.now() - 3 * 86_400_000 };
  const old = await sync();
  check("a Mac that has not read for days: said, with what is here kept", old.problems.some((p) => /last ran 3 days ago/.test(p)) && old.kinds.length === 2, old.problems.join(" | "));
  left = { read: Date.now(), error: "it is signed out of the school account. On the Mac, double-click Connect school account." };
  const out = await sync();
  check("signed out on the Mac: said, in words that say what to do", out.problems.some((p) => /signed out.*Connect school account/.test(p)), out.problems.join(" | "));
  const other = await page.evaluate(async () => { const tries = [["https://api.github.com/gists/ffffffffffffffffffffffffffffffff", {}], ["https://api.github.com/user", {}]]; const out = []; for (const [u, i] of tries) try { await window.moreganize.request(u, i); out.push("SENT"); } catch (e) { out.push(e.message.slice(0, 27)); } return out; });
  const patch = await page.evaluate(async (u) => { try { await window.moreganize.request(u, { method: "PATCH", body: "{}" }); return "SENT"; } catch (e) { return e.message.slice(0, 27); } }, "https://api.github.com/gists/" + gist);
  check("only that one address may be asked, and only asked", [...other, patch].every((x) => x === "moreganize does not do this"), [...other, patch].join(" / "));
}
