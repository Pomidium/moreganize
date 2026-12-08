// The calculator's arithmetic: a small parser, no eval. The user types; this works it out.
export type Calc = { ok: true; value: number } | { ok: false; error: string };

const FUNCS: Record<string, (x: number, deg: boolean) => number> = {
  sqrt: (x) => Math.sqrt(x), abs: (x) => Math.abs(x), ln: (x) => Math.log(x), log: (x) => Math.log10(x), exp: (x) => Math.exp(x), round: (x) => Math.round(x),
  sin: (x, d) => Math.sin(d ? (x * Math.PI) / 180 : x), cos: (x, d) => Math.cos(d ? (x * Math.PI) / 180 : x), tan: (x, d) => Math.tan(d ? (x * Math.PI) / 180 : x),
  asin: (x, d) => Math.asin(x) * (d ? 180 / Math.PI : 1), acos: (x, d) => Math.acos(x) * (d ? 180 / Math.PI : 1), atan: (x, d) => Math.atan(x) * (d ? 180 / Math.PI : 1),
};
const CONSTS: Record<string, number> = { pi: Math.PI, "π": Math.PI, e: Math.E };

/** + - * / ^ % ! ( ), sqrt abs ln log exp round sin cos tan asin acos atan, pi and e; 2(3+4) and 2pi multiply. Trig in degrees when `deg`. */
export function calc(input: string, deg = true): Calc {
  const src = input.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/√/g, "sqrt").replace(/,/g, "").toLowerCase();
  const tokens = src.match(/\d+\.?\d*(e[+-]?\d+)?|\.\d+|[a-zπ]+|[-+*/^%!()]|\S/g) ?? [];
  let i = 0;
  const peek = () => tokens[i], next = () => tokens[i++];
  const fail = (m: string): never => { throw new Error(m); };

  function expr(): number {
    let v = term();
    while (peek() === "+" || peek() === "-") v = next() === "+" ? v + term() : v - term();
    return v;
  }
  function term(): number {
    let v = unary();
    for (;;) {
      const t = peek();
      if (t === "*") { next(); v *= unary(); }
      else if (t === "/") { next(); const d = unary(); if (d === 0) fail("cannot divide by zero"); v /= d; }
      else if (t !== undefined && (t === "(" || /^[a-zπ]/.test(t) || /^[\d.]/.test(t))) v *= power(); // 2(3+4), 2pi
      else return v;
    }
  }
  function unary(): number {
    if (peek() === "-") { next(); return -unary(); }
    if (peek() === "+") { next(); return unary(); }
    return power();
  }
  function power(): number {
    const base = postfix();
    if (peek() === "^") { next(); return Math.pow(base, unary()); } // right to left: 2^3^2 = 2^9
    return base;
  }
  function postfix(): number {
    let v = primary();
    for (;;) {
      if (peek() === "%") { next(); v /= 100; }
      else if (peek() === "!") { next(); if (v < 0 || !Number.isInteger(v) || v > 170) fail("factorial needs a whole number from 0 to 170"); let f = 1; for (let k = 2; k <= v; k++) f *= k; v = f; }
      else return v;
    }
  }
  function primary(): number {
    const t = next();
    if (t === undefined) fail("something is missing at the end");
    if (t === "(") { const v = expr(); if (next() !== ")") fail("a bracket is not closed"); return v; }
    if (/^[\d.]/.test(t)) return Number(t);
    if (t in FUNCS) { if (next() !== "(") fail(`${t} needs brackets: ${t}(…)`); const v = expr(); if (next() !== ")") fail("a bracket is not closed"); return FUNCS[t](v, deg); }
    if (t in CONSTS) return CONSTS[t];
    return fail(`"${t}" is not something a calculator knows`);
  }
  try {
    if (!tokens.length) return { ok: false, error: "" };
    const value = expr();
    if (i < tokens.length) fail(`"${tokens[i]}" was not expected there`);
    if (!Number.isFinite(value)) fail("that has no number as its answer");
    return { ok: true, value };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** A number as a calculator shows it: twelve significant digits, no float dust. */
export function shown(value: number): string {
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  const s = Number(value.toPrecision(12));
  return Math.abs(s) >= 1e15 || (Math.abs(s) < 1e-6 && s !== 0) ? s.toExponential().replace("e+", "e") : String(s);
}
