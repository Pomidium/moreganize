import { review } from "../kernel/learn.ts";
import { samples } from "../kernel/semantic.ts";
import type { State } from "../kernel/log.ts";
self.onmessage = ({ data }: MessageEvent<{ state: State; semantic: boolean }>) => {
  const result = review(data.state);
  self.postMessage({ ...result, items: data.semantic ? samples(data.state) : [] });
};
