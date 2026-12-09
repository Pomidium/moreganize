// The reader: on the user's own Mac, in a browser signed in to the school account, it looks at Classroom and the
// inbox as the user would, and leaves what it read, sealed, for the app. It only loads pages and reads them: it
// types nothing, opens no mail (that would mark it read), and presses nothing but "show more" on a list.
//   node reader/read.ts connect   sign in (once), read, start the half-hourly schedule, show the code for the app
//   node reader/read.ts read      one reading (what the schedule runs)
//   node reader/read.ts stop      end the schedule, forget the sign-in, delete what was left
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, appendFileSync, mkdtempSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { seal, newKey, makeCode, FILE, type Read } from "../src/sources/reader.ts";
import * as P from "./pages.ts";

const HOME = process.env.MG_READER_HOME ?? join(homedir(), "Library/Application Support/moreganize-reader");
const CLASSROOM = process.env.MG_CLASSROOM ?? "https://classroom.google.com";
const MAIL = process.env.MG_MAIL ?? "https://mail.google.com";
const CHROME = "Google Chrome";
const LABEL = "net.moreganize.reader", PLIST = join(homedir(), "Library/LaunchAgents", LABEL + ".plist");
const PROFILE = join(HOME, "chrome");
mkdirSync(HOME, { recursive: true });

type Config = { gist?: string; key?: string; gh?: string };
const load = <T>(name: string, or: T): T => { try { return JSON.parse(readFileSync(join(HOME, name), "utf8")); } catch { return or; } };
const save = (name: string, v: unknown) => writeFileSync(join(HOME, name), JSON.stringify(v, null, 1), { mode: 0o600 });
const say = (s: string) => { console.log(s); try { appendFileSync(join(HOME, "log.txt"), new Date().toISOString() + " " + s + "\n"); } catch { /* the log is a convenience */ } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Chrome on the reader's own profile, with no window at all, answering this program. */
async function browser(): Promise<Browser> {
  const portFile = join(PROFILE, "DevToolsActivePort");
  rmSync(portFile, { force: true });
  const chrome = spawn(`/Applications/${CHROME}.app/Contents/MacOS/${CHROME}`, ["--headless=new", `--user-data-dir=${PROFILE}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--window-size=1280,1600", "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await wait(200);
  if (!existsSync(portFile)) { chrome.kill(); throw new Error("Chrome did not start for the reader."); }
  const b = await puppeteer.connect({ browserURL: "http://127.0.0.1:" + readFileSync(portFile, "utf8").split("\n")[0], defaultViewport: null });
  b.on("disconnected", () => chrome.kill());
  return b;
}

/** A page's links and words, once it has settled. `want` is what a loaded page has. */
async function look(page: Page, url: string, want: string): Promise<{ at: string; links: P.Link[]; text: string; heading: string }> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForSelector(want, { timeout: 12_000 }).catch(() => {});
  await wait(1200);
  // a list folded shut shows nothing: unfold what is folded inside the page's main part
  await page.evaluate(() => { for (const b of document.querySelectorAll<HTMLElement>('main [aria-expanded="false"], [role="main"] [aria-expanded="false"]')) if (!b.closest("[role=menu],[role=menubar],[aria-haspopup]") && !b.hasAttribute("aria-haspopup")) b.click(); }).catch(() => {});
  await wait(600);
  return page.evaluate(() => {
    const main = document.querySelector<HTMLElement>("main, [role=main]") ?? document.body;
    return { at: location.href, heading: (main.querySelector("h1") ?? document.querySelector("h1"))?.textContent?.trim() ?? "", text: main.innerText,
      links: [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => ({ href: a.href, text: a.innerText || a.getAttribute("aria-label") || "" })) };
  });
}
const signedOut = (at: string) => /accounts\.google\.|\/ServiceLogin|edu\.google\.com|workspace\.google\.com|\/signin/i.test(at);
const OUT = "it is signed out of the school account. On the Mac, double-click Connect school account.";

type Kept = { work: Record<string, { w: P.Work; at: number }> };

async function classroom(page: Page, r: Read, now: number): Promise<void> {
  const home = await look(page, CLASSROOM + "/u/0/h", 'a[href*="/c/"]');
  if (signedOut(home.at)) throw new Error(OUT);
  const names = new Map(P.courses(home.links).map((c) => [c.id, c.name]));
  const kept = load<Kept>("state.json", { work: {} });
  const open = new Map<string, string>(), done = new Map<string, string>();
  for (const [list, into] of [["not-turned-in", open], ["missing", open], ["turned-in", done]] as const) {
    const p = await look(page, `${CLASSROOM}/u/0/a/${list}/all`, 'a[href*="/a/"]');
    for (const l of p.links) { const id = P.workIds(l.href); if (id) into.set(`${id.course}:${id.work}`, l.href.split("?")[0]); }
  }
  // each assignment's own page has its due date and words; read at most 15 a run, and again when half a day old
  let visits = 0;
  for (const [key, href] of open) {
    const had = kept.work[key];
    if (had && (now - had.at < 12 * 3_600_000 || visits >= 15)) continue;
    if (visits++ >= 15) continue;
    const p = await look(page, href, "h1");
    const w = P.work(href, p.heading, p.text, now);
    if (w) kept.work[key] = { w, at: now };
  }
  for (const key of Object.keys(kept.work)) if (!open.has(key) && !done.has(key)) delete kept.work[key];
  save("state.json", kept);
  const ids = new Set([...Object.values(kept.work).map((k) => k.w.courseId), ...names.keys()]);
  r.courses = [...ids].map((id) => ({ id, name: names.get(id) ?? "Class" }));
  r.work = {}; r.posts = {}; r.submissions = {};
  for (const id of ids) { r.work[id] = Object.values(kept.work).filter((k) => k.w.courseId === id).map((k) => k.w); r.posts[id] = []; r.submissions[id] = []; }
  for (const key of done.keys()) { const [c, w] = key.split(":"); (r.submissions[c] ??= []).push({ courseId: c, courseWorkId: w, state: "TURNED_IN" }); }
  say(`Classroom: ${names.size} classes, ${open.size} to do (${visits} read now), ${done.size} turned in.`);
}

async function inbox(page: Page, r: Read, now: number): Promise<void> {
  await page.goto(MAIL + "/mail/u/0/#inbox", { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForSelector("tr.zA", { timeout: 20_000 }).catch(() => {});
  if (signedOut(page.url())) throw new Error(OUT);
  const rows: P.Row[] = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("tr.zA")].slice(0, 25).map((tr) => {
    const who = tr.querySelector<HTMLElement>(".yW [email], [email]"), when = tr.querySelector<HTMLElement>("td.xW span[title], span[title]");
    return { id: tr.querySelector<HTMLElement>("[data-legacy-thread-id]")?.dataset.legacyThreadId ?? "", name: who?.getAttribute("name") || who?.innerText || "", email: who?.getAttribute("email") ?? "",
      subject: tr.querySelector<HTMLElement>(".bog")?.innerText ?? "", snippet: tr.querySelector<HTMLElement>(".y2")?.innerText ?? "", date: when?.getAttribute("title") ?? "" };
  }));
  const good = rows.filter((x) => x.id && (x.subject || x.snippet));
  if (!good.length && rows.length) throw new Error("the inbox was there but could not be read (Gmail's page has changed).");
  r.mail = good.map((x) => P.mail(x, now));
  r.mailIds = r.mail.map((m) => ({ id: m.id }));
  say(`Mail: ${good.length} in the inbox.`);
}

async function read(): Promise<Read> {
  const now = Date.now(), r: Read = { read: now, errors: {}, events: [] };
  if (!existsSync(join(PROFILE, "Default")) && !process.env.MG_CLASSROOM) return { read: now, error: OUT };
  const b = await browser();
  try {
    const page = await b.newPage();
    try { await classroom(page, r, now); } catch (e) { r.errors!.classroom = e instanceof Error ? e.message : String(e); }
    try { await inbox(page, r, now); } catch (e) { r.errors!.gmail = e instanceof Error ? e.message : String(e); }
    if (r.errors!.classroom === OUT && r.errors!.gmail === OUT) return { read: now, error: OUT };
    for (const [k, v] of Object.entries(r.errors!)) say(`${k}: ${v}`);
    return r;
  } finally { await b.close().catch(() => {}); }
}

/** Leave it, sealed, where the app fetches it (a secret gist of the user's own GitHub account). */
async function leave(r: Read): Promise<string> {
  const c = load<Config>("config.json", {});
  c.gh ??= execFileSync("/bin/zsh", ["-lc", "command -v gh"], { encoding: "utf8" }).trim();
  c.key ??= newKey();
  const content = await seal(c.key, r);
  if (!c.gist) {
    const dir = mkdtempSync(join(tmpdir(), "mg-")); writeFileSync(join(dir, FILE), content);
    c.gist = execFileSync(c.gh, ["gist", "create", "-d", "moreganize: sealed, opens only with the code in the app", join(dir, FILE)], { encoding: "utf8" }).trim().split("/").pop()!;
    rmSync(dir, { recursive: true });
  } else execFileSync(c.gh, ["api", "-X", "PATCH", "gists/" + c.gist, "--input", "-", "--silent"], { input: JSON.stringify({ files: { [FILE]: { content } } }) });
  save("config.json", c);
  return makeCode(c.gist, c.key);
}

const uid = () => String(process.getuid!());
function schedule(on: boolean) {
  try { execFileSync("launchctl", ["bootout", `gui/${uid()}/${LABEL}`], { stdio: "ignore" }); } catch { /* was not running */ }
  if (!on) return rmSync(PLIST, { force: true });
  const args = [process.execPath, import.meta.filename, "read"].map((a) => `<string>${a.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</string>`).join("");
  writeFileSync(PLIST, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>${LABEL}</string><key>ProgramArguments</key><array>${args}</array><key>StartInterval</key><integer>1800</integer><key>StandardErrorPath</key><string>${join(HOME, "errors.txt")}</string></dict></plist>\n`);
  execFileSync("launchctl", ["bootstrap", "gui/" + uid(), PLIST]);
}

const what = process.argv[2];
if (what === "connect") {
  console.log("\nA browser window is opening. Sign in to your SCHOOL account there until you see your classes.\nThen quit that browser (Cmd-Q) and come back to this window.\n");
  await new Promise((done) => spawn("open", ["-n", "-W", "-a", CHROME, "--args", `--user-data-dir=${PROFILE}`, "--no-first-run", "--no-default-browser-check", CLASSROOM, MAIL]).on("exit", done));
  console.log("Reading once (about a minute)…");
  const r = await read();
  if (r.error) { console.log("\nNot connected: the reader says " + r.error + "\n"); process.exit(1); }
  const code = await leave(r);
  schedule(true);
  try { execFileSync("pbcopy", { input: code }); } catch { /* shown below anyway */ }
  console.log(`\nConnected. It reads every half hour while this Mac is awake.\n\nThe code for the app (copied; paste it in Settings → Google → Reader on a Mac, on each device):\n\n  ${code}\n`);
} else if (what === "read") {
  const r = await read();
  if (process.argv[3] === "--show") console.log(JSON.stringify(r, null, 1)); else await leave(r);
} else if (what === "stop") {
  schedule(false);
  const c = load<Config>("config.json", {});
  if (c.gist && c.gh) try { execFileSync(c.gh, ["gist", "delete", c.gist, "--yes"]); } catch { /* already gone */ }
  rmSync(HOME, { recursive: true, force: true });
  console.log("Stopped: no schedule, no sign-in kept, nothing left online. In the app, choose Not connected.");
} else console.log("connect | read | stop");
