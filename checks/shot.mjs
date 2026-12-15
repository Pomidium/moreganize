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
const scriptArg = process.argv[2] ?? '';
const requestedPort = process.env.PORT !== undefined && process.env.PORT !== ''
  ? Number(process.env.PORT)
  : scriptArg.endsWith('google-steps.mjs') ? 4517 : 0;
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
  throw Error(`Invalid PORT: ${process.env.PORT}`);
}
const server = await preview({ preview: { host, port: requestedPort, strictPort: requestedPort !== 0 }, logLevel: "silent" });
const bound = server.httpServer.address();
if (!bound || typeof bound !== "object") throw Error("Preview server did not bind to a TCP port");
const port = bound.port;
const profile=mkdtempSync(join(tmpdir(),"mg-chrome-"));
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", ...(process.env.CAMERA ? ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] : [])], userDataDir: profile });
try {
const page = await browser.newPage();
await page.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("requestfailed", (r) => errors.push("failed: " + r.url()));
const offsite = new Set();
page.on("request", (r) => { const u = new URL(r.url()); if (u.host !== host + ":" + port && !["data:", "blob:"].includes(u.protocol)) offsite.add(u.host); });
// The welcome that comes up on a first open would cover the board: use FIRST=1 for onboarding checks.
if (!process.env.FIRST) await page.evaluateOnNewDocument(() => { try { localStorage.setItem("mg.setup.seen", "2"); } catch { /* a page with no storage */ } });
await page.goto(`http://${host}:${port}/`, { waitUntil: "networkidle0" });
const steps = (await import(process.argv[2] ? new URL(process.argv[2], "file://" + process.cwd() + "/").href : "./shot-steps.mjs")).default;
await steps(page, (name) => page.screenshot({ path: `/tmp/mg/${name}.png` }));
console.log(JSON.stringify({ errors, offsite: [...offsite] }, null, 1));
if(errors.some(message=>message.startsWith('pageerror:')))throw Error('Unexpected browser error');
} finally {
  await browser.close();server.httpServer.close();rmSync(profile,{recursive:true,force:true});
}
process.exit(0);
