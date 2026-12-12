// all-MiniLM-L6-v2: uncased BERT WordPiece, attention-masked mean, L2 normalization.
// One input at a time, so there is no padding and every token participates in pooling.
import { InferenceSession, Tensor, env } from "onnxruntime-web/wasm";

export async function encoder(model: Uint8Array, vocab: string, paths?: { wasm: string; mjs: string }) {
  env.wasm.numThreads = 1;
  if (paths) env.wasm.wasmPaths = paths;
  const session = await InferenceSession.create(model, { executionProviders: ["wasm"] });
  const dictionary = new Map(
    vocab
      .trimEnd()
      .split(/\r?\n/)
      .map((word, i) => [word, i]),
  );
  function tokenize(text: string) {
    const ids = [101]; // CLS
    const normalized = text
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Mn}/gu, "");
    for (const word of normalized.match(/[\p{L}\p{N}]+|[^\s\p{C}]/gu) ?? []) {
      const start = ids.length;
      let pos = 0;
      while (pos < word.length) {
        let end = word.length,
          id;
        if (end <= 100)
          while (end > pos) {
            id = dictionary.get((pos ? "##" : "") + word.slice(pos, end));
            if (id !== undefined) break;
            end--;
          }
        if (id === undefined) {
          ids.length = start;
          ids.push(100);
          break;
        }
        ids.push(id);
        pos = end;
      }
      if (ids.length >= 127) {
        ids.length = 127;
        break;
      }
    }
    return [...ids, 102]; // SEP
  }
  return async (text: string) => {
    const ids = tokenize(text),
      dims = [1, ids.length];
    const input = new Tensor("int64", BigInt64Array.from(ids, BigInt), dims);
    const mask = new Tensor("int64", new BigInt64Array(ids.length).fill(1n), dims);
    const types = new Tensor("int64", new BigInt64Array(ids.length), dims);
    const result = await session.run({ input_ids: input, attention_mask: mask, token_type_ids: types });
    const data = result.last_hidden_state.data as Float32Array;
    const vector = new Float32Array(384);
    for (let i = 0; i < data.length; i++) vector[i % 384] += data[i];
    const norm = Math.hypot(...vector);
    if (!Number.isFinite(norm) || norm === 0) throw Error("Invalid MiniLM output");
    return vector.map((x) => x / norm);
  };
}
