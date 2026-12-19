// Offline local browser regression runner against the already-built dist/.
// Usage: npm run verify [-- <group|check> ...] [--jobs=N] [--list]
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";

// Tests default to a returning user. First launch is explicit, never inherited.
const firstLaunch = new Set(['guide', 'signup', 'setup', 'onboard-school', 'reset']);
function checks(...names) {
  return names.map(name => ({
    name, script: `checks/${name}-steps.mjs`,
    env: firstLaunch.has(name) ? { FIRST: '1' } : name === 'tablet' ? { DEVICE: '1' } : {},
  }));
}
const GROUPS = {
  onboarding: checks('radius', 'models', 'guide', 'guide-ai', 'signup', 'setup', 'direct-setup', 'onboard-school', 'reset'),
  data: checks('offline-day', 'account', 'merge-day', 'restore-day', 'semester-restore', 'attachment-recovery', 'storage-scale', 'tablet', 'recovery'),
  board: checks('ink', 'notebook', 'board-perf', 'binder', 'draw', 'ask-pad'),
  papers: checks('stack', 'library', 'paper-desk', 'paper-advice', 'recall', 'paper-note', 'paper-learning', 'portals'),
  organizer: checks('context', 'organizer', 'organizer-power', 'organizer-stress', 'limits'),
};

const ALL_CHECKS = Object.entries(GROUPS).flatMap(([group, items]) =>
  items.map((item) => ({ ...item, group })),
);
const CHECK_BY_NAME = new Map(ALL_CHECKS.map((item) => [item.name, item]));
const DEFAULT_CONCURRENCY = Math.min(4, Math.max(1, Math.floor(cpus().length / 2)));
const TIMEOUT_MS = 120_000;
const STRIPPED_ENV = ["FIRST", "DEVICE", "JOURNEY", "KEY", "PORT", "CAMERA"];

function usage() {
  console.log("Usage: npm run verify [-- <group|check> ...] [--jobs=N] [--list]");
  console.log(`Groups: ${Object.keys(GROUPS).join(", ")}`);
  console.log(`Default concurrency: ${DEFAULT_CONCURRENCY} (override with --jobs=N or VERIFY_CONCURRENCY=N)`);
}

function listChecks() {
  for (const [group, items] of Object.entries(GROUPS)) {
    console.log(`${group}: ${items.map((i) => i.name).join(", ")}`);
  }
}

function parseArgs(argv) {
  const targets = [];
  let jobs = process.env.VERIFY_CONCURRENCY ? Number(process.env.VERIFY_CONCURRENCY) : DEFAULT_CONCURRENCY;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (arg === "--list") {
      listChecks();
      process.exit(0);
    }
    if (arg === "--jobs" || arg === "-j") {
      jobs = Number(argv[++i]);
      continue;
    }
    if (arg.startsWith("--jobs=")) {
      jobs = Number(arg.slice("--jobs=".length));
      continue;
    }
    if (arg.startsWith("-")) {
      console.error(`Unknown option: ${arg}`);
      usage();
      process.exit(2);
    }
    targets.push(arg);
  }
  if (!Number.isInteger(jobs) || jobs < 1) {
    console.error(`Invalid concurrency: ${jobs}`);
    process.exit(2);
  }
  const selected = [];
  const seen = new Set();
  const add = (item) => {
    if (!seen.has(item.name)) {
      seen.add(item.name);
      selected.push(item);
    }
  };
  if (targets.length === 0) {
    for (const item of ALL_CHECKS) add(item);
  } else {
    for (const target of targets) {
      if (Object.hasOwn(GROUPS, target)) {
        for (const item of GROUPS[target]) add(CHECK_BY_NAME.get(item.name));
      } else if (CHECK_BY_NAME.has(target)) {
        add(CHECK_BY_NAME.get(target));
      } else {
        console.error(`Unknown group or check: ${target}`);
        listChecks();
        process.exit(2);
      }
    }
  }
  return { selected, jobs };
}

function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of STRIPPED_ENV) delete env[key];
  return { ...env, PORT: "0", ...extra };
}

function formatSeconds(ms) {
  return `${(ms / 1000).toFixed(1)}s`;
}

const activeChildren = new Set();
function terminateChildren() {
  for (const child of activeChildren) {
    try { child.kill("SIGTERM"); } catch { /* already exited */ }
  }
}
process.on("SIGINT", () => { terminateChildren(); process.exit(130); });
process.on("SIGTERM", () => { terminateChildren(); process.exit(143); });

function runCheck(check) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, ["checks/shot.mjs", check.script], {
      cwd: process.cwd(),
      env: cleanEnv(check.env),
      stdio: ["ignore", "pipe", "pipe"],
    });
    activeChildren.add(child);
    let output = "";
    let timedOut = false;
    const append = (chunk) => {
      output += chunk.toString();
      if (output.length > 32_000) output = output.slice(-32_000);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill("SIGTERM"); } catch { /* ignore */ }
    }, TIMEOUT_MS);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      activeChildren.delete(child);
      const ms = Date.now() - started;
      const ok = !timedOut && code === 0;
      const reason = timedOut
        ? `timed out after ${TIMEOUT_MS / 1000}s`
        : signal ? `signal ${signal}` : `exit ${code}`;
      done({ check, ok, ms, reason, output: output.trim() });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      activeChildren.delete(child);
      done({ check, ok: false, ms: Date.now() - started, reason: err.message, output: output.trim() });
    });
  });
}

async function main() {
  const { selected, jobs } = parseArgs(process.argv.slice(2));
  if (!existsSync(resolve(process.cwd(), "dist/index.html"))) {
    console.error("dist/index.html not found. Build dist before running npm run verify.");
    process.exit(1);
  }
  const concurrency = Math.min(jobs, selected.length);
  console.log(`verify: running ${selected.length} check${selected.length === 1 ? "" : "s"} (concurrency ${concurrency})`);
  const started = Date.now();
  const queue = [...selected];
  const results = [];

  const worker = async () => {
    while (queue.length > 0) {
      const check = queue.shift();
      const result = await runCheck(check);
      results.push(result);
      const tag = result.ok ? "PASS" : "FAIL";
      const extra = result.ok ? "" : `  ${result.reason}`;
      console.log(`${tag}  ${check.group}/${check.name}  (${formatSeconds(result.ms)})${extra}`);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));
  const totalMs = Date.now() - started;
  const failed = results.filter((r) => !r.ok);

  if (failed.length > 0) {
    console.log("");
    for (const item of failed) {
      console.log(`--- FAIL ${item.check.group}/${item.check.name} (${item.reason}) ---`);
      const lines = item.output.split("\n").slice(-30).join("\n");
      console.log(lines || "(no output)");
    }
    const names = failed.map((f) => `${f.check.group}/${f.check.name}`).join(", ");
    console.log(`\nverify: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed (${names}) in ${formatSeconds(totalMs)}`);
    process.exit(1);
  }

  console.log(`verify: ${results.length}/${results.length} passed in ${formatSeconds(totalMs)}`);
}

await main();
