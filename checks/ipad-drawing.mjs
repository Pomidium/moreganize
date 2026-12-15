// Exercise the same Chrome drawing checks against the built LearnHarness companion.
// Usage: node checks/ipad-drawing.mjs /path/to/ipad-drawing [pencil-steps.mjs]
import { mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const directory = join(realpathSync(process.argv[2]), 'dist');
const { activate } = createRequire(import.meta.url)(join(directory,'backend.cjs'));
const dataDirectory = mkdtempSync(join(tmpdir(),'drawing-fixture-'));
const handlers = new Map();
const dispose = activate({ directory, dataDirectory, signal:new AbortController().signal,
  handle(name,fn) { handlers.set(name,fn); return ()=>handlers.delete(name); },
  events:{emit(){},on(){return ()=>{}}}, cleanup(){} });
let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless:true });
  const page = await browser.newPage();
  await page.setViewport({width:1180,height:820,deviceScaleFactor:2,hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.evaluateOnNewDocument(()=>Object.defineProperty(window,'moreganize',{get:()=>window.__lh}));
  const url=new URL(handlers.get('get-status')().urls[0]);
  url.hostname='127.0.0.1';
  await page.goto(url.href,{waitUntil:'networkidle2'});
  await page.waitForSelector('canvas.interactive');
  const run = (await import('./'+(process.argv[3] || 'hold-pixels.mjs'))).default;
  await run(page);
  assert.ok(handlers.get('take')()?.data, 'a PNG must reach LearnHarness');
  assert.deepEqual(errors,[]);
  console.log('LearnHarness drawing and PNG delivery passed');
} finally {
  await browser?.close();
  dispose();
  rmSync(dataDirectory,{recursive:true,force:true});
}
