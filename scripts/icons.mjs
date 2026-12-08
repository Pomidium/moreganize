// Makes public/icon-180.png and icon-512.png from public/icon.svg. node scripts/icons.mjs
import puppeteer from "puppeteer-core";
import { readFileSync } from "node:fs";
const svg = readFileSync("public/icon.svg", "utf8");
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new" });
const page = await browser.newPage();
for (const size of [180, 512]) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  // iOS rounds the corners itself: the home-screen icon is a full square
  await page.setContent(`<body style="margin:0;background:#141414">${svg.replace('rx="96"', 'rx="0"').replace("<svg ", `<svg width="${size}" height="${size}" `)}</body>`);
  await page.screenshot({ path: `public/icon-${size}.png` });
}
await browser.close();
