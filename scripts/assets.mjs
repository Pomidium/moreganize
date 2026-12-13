// Copies what the app serves itself (so nothing is fetched from another site) out of node_modules into public/.
import { cpSync, mkdirSync, existsSync } from "node:fs";
const pairs = [
  ["node_modules/tesseract.js/dist/worker.min.js", "public/ocr/worker.min.js"],
  ["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "public/ocr/tesseract-core-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "public/ocr/tesseract-core-simd-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "public/ocr/tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "public/ocr/eng.traineddata.gz"],
];
mkdirSync("public/ocr", { recursive: true });
for (const [from, to] of pairs) if (!existsSync(to)) cpSync(from, to);

// Only the Mac helper's public sources. Never zip the project, local state or account files.
import { zipSync } from 'fflate';
import { readFileSync,writeFileSync } from 'node:fs';
const setupFiles=['Connect Composio.command','Sign in to Composio For You.command','composio/setup.html','composio/setup.mjs','composio/personal.mjs','composio/relay.ts','composio/relay.jsonc','composio/worker.ts','composio/collect.ts','src/sources/parse.ts'];
const bundle=Object.fromEntries(setupFiles.map(file=>['Moreganize Setup/'+file,[readFileSync(file),{os:3,attrs:(file.endsWith('.command')?0o100755:0o100644)<<16}]]));
writeFileSync('public/Moreganize-Mac-Setup.zip',zipSync(bundle));
