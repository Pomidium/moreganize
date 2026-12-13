// Drive the built app in Chrome at iPad size and save pictures. node checks/shot.mjs
import puppeteer from "puppeteer-core";
import { preview } from "vite";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
mkdirSync("/tmp/mg", { recursive: true }); // where the pictures go
import { tmpdir } from "node:os";
import { join } from "node:path";
const accountsDir = mkdtempSync(join(tmpdir(), "mg-test-accounts-"));
process.env.MOREGANIZE_ACCOUNTS_DIR = accountsDir;
process.on("exit", () => rmSync(accountsDir, { recursive:true, force:true }));
const host = process.env.DEVICE ? '127.0.0.1' : 'localhost';
const server = await preview({ preview: { host, port: 4517, strictPort: true }, logLevel: "silent" });
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", ...(process.env.CAMERA ? ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] : [])], userDataDir: mkdtempSync(join(tmpdir(), "mg-chrome-")) });
const page = await browser.newPage();
await page.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("requestfailed", (r) => errors.push("failed: " + r.url()));
const offsite = new Set();
page.on("request", (r) => { const u = new URL(r.url()); if (u.host !== host + ":4517" && !["data:", "blob:"].includes(u.protocol)) offsite.add(u.host); });
// The welcome that comes up on a first open would cover the board: only checks/setup-steps.mjs (FIRST=1) starts with it.
if (!process.env.FIRST) await page.evaluateOnNewDocument(() => { try { localStorage.setItem("mg.setup.seen", "1"); } catch { /* a page with no storage */ } });
await page.goto(`http://${host}:4517/`, { waitUntil: "networkidle0" });
const steps = (await import(process.argv[2] ? new URL(process.argv[2], "file://" + process.cwd() + "/").href : "./shot-steps.mjs")).default;
await steps(page, (name) => page.screenshot({ path: `/tmp/mg/${name}.png` }));
console.log(JSON.stringify({ errors, offsite: [...offsite] }, null, 1));
await browser.close();
server.httpServer.close();
process.exit(0);
