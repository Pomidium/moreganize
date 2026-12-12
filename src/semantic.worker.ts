import { createStore, getMany, setMany, delMany, keys } from "idb-keyval";
import vocab from "../assets/minilm/vocab.txt?raw";
import wasm from "../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import mjs from "../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import { encoder } from "./minilm.ts";
import { localWeights } from "./gate.ts";
import { enrich, type Sample } from "../kernel/semantic.ts";
import type { Related } from "../kernel/sort.ts";

type Job = { generation: number; items: Sample[]; matches: Map<string, Related[]> };
type Entry = { digest: string; value: Float32Array };
const cache = createStore("moreganize-minilm-v1", "vectors");
let encode: ReturnType<typeof encoder> | undefined;
let latest = 0;
let queue = Promise.resolve();

// Cache only the current representation, not a second copy of the text. The
// digest invalidates old vectors after a correction or source edit, even offline.
async function run({ generation, items, matches }: Job) {
  if (generation !== latest) return;
  const ids = new Set(items.map((n) => n.id));
  const obsolete = (await keys<string>(cache).catch(() => [])).filter((k) => !ids.has(k));
  if (obsolete.length) await delMany(obsolete, cache).catch(() => {});
  const vectors: Float32Array[] = [];
  for (let start = 0; start < items.length; start += 16) {
    const batch = items.slice(start, start + 16);
    const stored = await getMany<Entry>(
      batch.map((n) => n.id),
      cache,
    ).catch(() => []);
    const updates: [string, Entry][] = [];
    for (const [i, n] of batch.entries()) {
      if (generation !== latest) return;
      const digest = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(n.text))),
      ).join(".");
      const entry = stored[i];
      if (entry?.digest === digest && entry.value instanceof Float32Array && entry.value.length === 384) {
        vectors.push(entry.value);
      } else {
        encode ??= localWeights().then((bytes) =>
          encoder(bytes, vocab, {
            wasm: new URL(wasm, self.location.href).href,
            mjs: new URL(mjs, self.location.href).href,
          }),
        );
        const value = await (await encode)(n.text);
        updates.push([n.id, { digest, value }]);
        vectors.push(value);
      }
    }
    if (updates.length) await setMany(updates, cache).catch(() => {});
  }
  if (generation === latest) self.postMessage({ generation, matches: enrich(items, matches, vectors) });
}
self.onmessage = ({ data }: MessageEvent<Job>) => {
  latest = data.generation;
  queue = queue
    .then(() => run(data))
    .catch((error) => {
      console.warn("Local model unavailable", String(error));
      encode = undefined;
      self.postMessage({ generation: data.generation, failed: true });
    });
};
