// The live camera path, with Chrome's stand-in camera: CAMERA=1 node scripts/shot.mjs scripts/camera-steps.mjs
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, shot) {
  const click = (label) => page.evaluate((l) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().toLowerCase().startsWith(l))?.click(), label);
  await click("scan");
  await page.waitForSelector(".scanner video", { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector(".scanner video").videoWidth > 0, { timeout: 10000 });
  await wait(300); await shot("c1-live");
  await page.evaluate(() => document.querySelector(".scanner .shutter").click());
  await page.waitForSelector(".scanner .handle", { timeout: 15000 });
  const label = await page.evaluate(() => document.querySelector(".scanner header .label").textContent);
  await click("+ another"); await wait(300);
  const kept = await page.evaluate(() => document.querySelector(".scanner header .label").textContent);
  const back = !!(await page.$(".scanner video"));
  console.log(`PASS  live preview shows, Take captures a frame (${label}); "${kept}", camera back: ${back}`);
}
