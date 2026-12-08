// The scanner core (OSS-DocumentScanner's C++, compiled to WebAssembly) behind three functions.
export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };
export type Corners = [number, number][]; // top-left, top-right, bottom-right, bottom-left

type Core = {
  _malloc(n: number): number; _free(p: number): void;
  _mg_detect(p: number, w: number, h: number, out: number): number;
  _mg_crop(p: number, w: number, h: number, corners: number, ow: number, oh: number, clean: number): number;
  HEAPU8: Uint8Array; HEAP32: Int32Array; HEAPF32: Float32Array;
};
let core: Promise<Core> | null = null;

/** `wasmUrl` is where core.wasm is served from (the app passes its own copy; Node finds it beside core.js). */
export function loadCore(wasmUrl?: string): Promise<Core> {
  core ??= import("./core.js").then((m) => (m.default as (o: object) => Promise<Core>)(wasmUrl ? { locateFile: () => wasmUrl } : {}));
  return core;
}

const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The size of the flattened page: the longer of each pair of opposite edges, no side above `max`. */
export function pageSize(c: Corners, max = 2000): { width: number; height: number } {
  let w = Math.max(dist(c[0], c[1]), dist(c[3], c[2])), h = Math.max(dist(c[0], c[3]), dist(c[1], c[2]));
  const k = Math.min(1, max / Math.max(w, h, 1));
  w = Math.max(8, Math.round(w * k)); h = Math.max(8, Math.round(h * k));
  return { width: w, height: h };
}

/** When no sheet is found: the whole picture, a little inside its edges. */
export function wholePicture(width: number, height: number): Corners {
  const m = Math.round(Math.min(width, height) * 0.04);
  return [[m, m], [width - m, m], [width - m, height - m], [m, height - m]];
}

export async function detect(img: Pixels, wasmUrl?: string): Promise<Corners | null> {
  const c = await loadCore(wasmUrl);
  const p = c._malloc(img.data.length), out = c._malloc(32);
  try {
    c.HEAPU8.set(img.data, p);
    if (!c._mg_detect(p, img.width, img.height, out)) return null;
    const v = c.HEAP32.subarray(out >> 2, (out >> 2) + 8);
    return [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]], [v[6], v[7]]];
  } finally { c._free(p); c._free(out); }
}

export async function crop(img: Pixels, corners: Corners, clean: boolean, wasmUrl?: string): Promise<Pixels> {
  const c = await loadCore(wasmUrl);
  const { width, height } = pageSize(corners);
  const p = c._malloc(img.data.length), pts = c._malloc(32);
  try {
    c.HEAPU8.set(img.data, p);
    c.HEAPF32.set(corners.flat(), pts >> 2);
    const out = c._mg_crop(p, img.width, img.height, pts, width, height, clean ? 1 : 0);
    if (!out) throw new Error("The page could not be flattened.");
    const data = new Uint8ClampedArray(c.HEAPU8.slice(out, out + width * height * 4));
    c._free(out);
    return { data, width, height };
  } finally { c._free(p); c._free(pts); }
}
