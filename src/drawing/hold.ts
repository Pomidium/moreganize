// All coordinates are local to the stroke. Gesture thresholds are in screen pixels.
type Point = readonly [number, number];
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a: Point, b: Point, t: number): Point => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
const length = (p: Point[]) => p.reduce((sum, b, i) => i ? sum + distance(p[i - 1], b) : 0, 0);

// Sample by distance, so a slow corner doesn't count more than a fast edge.
function samples(p: Point[], perimeter: number) {
  const out: Point[] = [];
  let walked = 0;
  for (let i = 1; i < p.length; i++) {
    const d = distance(p[i - 1], p[i]);
    while (out.length < 80 && out.length * perimeter / 80 < walked + d) {
      out.push(mix(p[i - 1], p[i], (out.length * perimeter / 80 - walked) / d));
    }
    walked += d;
  }
  return out;
}

function line(end: Point) {
  const angle = Math.atan2(end[1], end[0]);
  const nearest = Math.round(angle / (Math.PI / 4)) * Math.PI / 4;
  // A small magnetic zone for horizontal, vertical and diagonal rules.
  if (Math.abs(angle - nearest) < Math.PI / 45) {
    const d = Math.hypot(...end);
    end = [Math.cos(nearest) * d, Math.sin(nearest) * d];
  }
  return [[0, 0], mix([0, 0], end, 0.5), end] as Point[];
}

function polygon(...vertices: Point[]) {
  // The freehand renderer follows ~58% of the distance to each sample.
  // Dwell at each vertex before turning so all corners meet, not just
  // the start/end corner. This also keeps the sample budget fixed.
  return [...vertices.flatMap((a, i) => Array.from({ length: 12 }, (_, j) =>
    mix(a, vertices[(i + 1) % vertices.length], Math.min(j / 4, 1)))), vertices[0]];
}

// A match returns a live preview function, not a new board object. Resizing
// always starts with the original fit, never a previous rounded preview.
export function recognize(points: readonly Point[], zoom: number) {
  if (points.length < 2) return;
  const tip = points.at(-1)!;
  const span = Math.hypot(...tip);
  const path: Point[] = [points[0]];
  for (const p of points) if (distance(path.at(-1)!, p) * zoom >= 2) path.push(p);
  path.push(tip);
  const total = length(path);
  if (span * zoom >= 36 && total <= span * 1.18 && path.every(([x, y]) =>
    Math.abs(x * tip[1] - y * tip[0]) / span <= Math.max(5 / zoom, span * 0.09))) {
    return { kind: 'line', preview: line };
  }
  if (total * zoom < 105 || span > total * 0.09) return;
  path.push(path[0]);
  const perimeter = total + span, trace = samples(path, perimeter);
  const xs = trace.map(p => p[0]), ys = trace.map(p => p[1]);
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
  const center: Point = [(l + r) / 2, (t + b) / 2];
  const w = r - l, h = b - t;
  if (Math.min(w, h) * zoom < 26 || Math.max(w, h) * zoom < 44) return;
  const ellipse = Array.from({ length: 80 }, (_, i): Point => [center[0] + w / 2 * Math.cos(i * Math.PI / 40), center[1] + h / 2 * Math.sin(i * Math.PI / 40)]);
  ellipse.push(ellipse[0]);
  // For a triangle, two opposite extremes and the point farthest from their line.
  const far = (p: Point) => trace.reduce((a, b) => distance(a, p) > distance(b, p) ? a : b);
  const a = far(center), c = far(a);
  const area = ([x,y]: Point) => Math.abs((x-a[0])*(c[1]-a[1]) - (y-a[1])*(c[0]-a[0]));
  const third = trace.reduce((u,v) => area(u) > area(v) ? u : v);
  const candidates = { rectangle: polygon([l,t], [r,t], [r,b], [l,b]), ellipse, triangle: polygon(a, c, third) };
  let best = 0.058, match: { kind: string; outline: Point[] } | undefined;
  for (const [kind, outline] of Object.entries(candidates)) {
    const size = length(outline);
    if (perimeter > size * 1.24 || perimeter < size * 0.85) continue;
    const model = samples(outline, size);
    // Require coverage in both directions: a partial outline or scribble isn't a shape.
    const error = (from: Point[], to: Point[]) => from.reduce((sum, p) => sum + Math.min(...to.map(q => distance(p, q))) ** 2, 0) / from.length;
    const score = Math.sqrt((error(trace, model) + error(model, trace)) / 2) / Math.min(w, h);
    if (score < best) { best = score; match = { kind, outline }; }
  }
  if (!match) return;
  const { kind, outline } = match;
  // Make near-equal sides exact without squaring off deliberate oblongs.
  const regular = kind !== 'triangle' && Math.abs(w - h) < Math.max(w, h) * 0.08;
  const fitted = regular ? outline.map(([x, y]): Point => [
    center[0] + (x - center[0]) * (w + h) / (2 * w),
    center[1] + (y - center[1]) * (w + h) / (2 * h),
  ]) : outline;
  return { kind, preview: (end: Point) => {
    const scale = Math.max(0.2, distance(center, end) / Math.max(distance(center, tip), 1 / zoom));
    return fitted.map(p => mix(center, p, scale));
  } };
}
