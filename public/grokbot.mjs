#!/usr/bin/env node
// The moreganize bot's tool. The bot (a Bot named "moreganize" in Grok Bot) runs this on its own computer.
// It turns what the bot read into the shapes the moreganize app files, seals it (AES-256-GCM) and leaves it in a
// secret gist; only the app, holding the code, can open it. Node 20 or newer, nothing to install.
//   node grokbot.mjs leave check.json        leave today's Classroom and inbox for the app; prints the app's code
//   node grokbot.mjs answer <id> reply.json  leave the reply to one question the app asked
//   node grokbot.mjs code                    print the app's code again
// The GitHub token (Gists: read and write, nothing else) is read from MOREGANIZE_GITHUB_TOKEN, or the file `token`
// beside the settings in ~/moreganize.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const FILE = "moreganize.txt";
const clip = (v, n) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\r/g, "").trim().slice(0, n);
/** A short, stable name for something that came with no id of its own. */
export const nameOf = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return "b" + h.toString(36); };
// Classroom writes ids into its addresses as base64 of the number its API uses: read back, both ways give one id.
const plain = (s) => { try { const d = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return /^\d{6,}$/.test(d) ? d : s; } catch { return s; } };
const idsIn = (link) => { const m = /classroom\.google\.com\/(?:u\/\d+\/)?c\/([\w-]+)\/(?:a|sa|mc|sp)\/([\w-]+)/.exec(link); return m ? { course: plain(m[1]), work: plain(m[2]) } : null; };
/** A moment the bot wrote ("2026-12-15T23:59-05:00"; a bare day means the end of that day), or null. */
const moment = (v) => { const s = clip(v, 40); if (!s) return null; const t = Date.parse(/^\d{4}-\d\d-\d\d$/.test(s) ? s + "T23:59:00" : s); return Number.isFinite(t) ? t : null; };

/**
 * What the bot wrote down (check.json) as what the app expects: Google's own API shapes, as the app's other ways give.
 * A part the bot did not write is said to be missing, never taken as "nothing there"; an empty list is nothing there.
 */
export function toRead(check, now) {
  const c = check && typeof check === "object" ? check : {};
  const said = c.problems && typeof c.problems === "object" ? c.problems : {};
  const r = { read: now, errors: {}, events: [] };
  if (said.classroom) r.errors.classroom = "the bot says: " + clip(said.classroom, 200);
  else if (!Array.isArray(c.assignments)) r.errors.classroom = "the bot did not read Classroom this time.";
  else {
    const names = new Map(); r.work = {}; r.posts = {}; r.submissions = {};
    const course = (id, name) => { if (!names.has(id)) { names.set(id, name || "Class"); r.work[id] = []; r.posts[id] = []; r.submissions[id] = []; } };
    for (const k of Array.isArray(c.classes) ? c.classes.slice(0, 60) : []) { const name = clip(k?.name ?? k, 120); if (name) course(nameOf("class " + name.toLowerCase()), name); }
    for (const a of c.assignments.slice(0, 200)) {
      const title = clip(a?.title, 300), link = clip(a?.link, 500), cls = clip(a?.class, 120);
      if (!title) continue;
      const ids = idsIn(link);
      // one class, one id: the name the bot gave decides, so an assignment with a link and one without land together
      const courseId = cls ? nameOf("class " + cls.toLowerCase()) : ids?.course ?? nameOf("class");
      course(courseId, cls);
      const w = { id: ids?.work ?? nameOf(cls.toLowerCase() + " " + title.toLowerCase()), courseId, title, description: clip(a.details, 6000), alternateLink: ids ? link.split("?")[0] : "" };
      const due = moment(a.due);
      if (due !== null) { const u = new Date(due); w.dueDate = { year: u.getUTCFullYear(), month: u.getUTCMonth() + 1, day: u.getUTCDate() }; w.dueTime = { hours: u.getUTCHours(), minutes: u.getUTCMinutes() }; }
      if (Number.isFinite(Number(a.points)) && a.points !== "" && a.points != null) w.maxPoints = Number(a.points);
      r.work[courseId].push(w);
      if (a.turnedIn === true) r.submissions[courseId].push({ courseId, courseWorkId: w.id, state: "TURNED_IN" });
    }
    r.courses = [...names].map(([id, name]) => ({ id, name }));
  }
  if (said.mail) r.errors.gmail = "the bot says: " + clip(said.mail, 200);
  else if (!Array.isArray(c.mail)) r.errors.gmail = "the bot did not read the inbox this time.";
  else {
    r.mail = c.mail.slice(0, 50).map((m) => {
      const from = clip(m?.from, 120), email = clip(m?.email, 200), subject = clip(m?.subject, 300), at = moment(m?.date) ?? now;
      const id = clip(m?.id, 80) || nameOf([from, email, subject, clip(m?.date, 40)].join("|").toLowerCase());
      return { id, threadId: id, internalDate: String(at), snippet: clip(m?.firstLines, 600), payload: { headers: [{ name: "From", value: email ? `${from} <${email}>` : from }, { name: "Subject", value: subject }] } };
    }).filter((m) => m.snippet || m.payload.headers[1].value);
    r.mailIds = r.mail.map((m) => ({ id: m.id }));
  }
  if (r.errors.classroom && r.errors.gmail) return { read: now, error: `nothing could be read (Classroom: ${r.errors.classroom} Mail: ${r.errors.gmail})` };
  return r;
}

/** The bot's reply to the app, kept to what the app can use: words, and calls to the tools the app named. */
export function toAnswer(id, reply) {
  const r = typeof reply === "string" ? { text: reply } : reply && typeof reply === "object" ? reply : {};
  const calls = (Array.isArray(r.calls) ? r.calls : []).filter((c) => c && typeof c.name === "string" && c.name).slice(0, 12)
    .map((c, i) => ({ id: `${id}-${i + 1}`, name: c.name, args: c.args && typeof c.args === "object" && !Array.isArray(c.args) ? c.args : {} }));
  return { id, text: clip(r.text, 8000), calls };
}
export const okId = (id) => /^[A-Za-z0-9_-]{6,40}$/.test(id ?? "");
export const answerFile = (id) => `answer-${id}.txt`;

// ---- the seal: the same one the app opens (src/sources/reader.ts) ----
const toB64 = (u) => Buffer.from(u).toString("base64");
const fromB64 = (s) => new Uint8Array(Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64"));
export const newKey = () => toB64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export async function seal(key, what) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), k = await crypto.subtle.importKey("raw", fromB64(key), "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(what))));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return toB64(all);
}

// ---- the gist ----
const HOME = process.env.MOREGANIZE_BOT_HOME ?? join(homedir(), "moreganize");
const GITHUB = process.env.MOREGANIZE_GITHUB_API ?? "https://api.github.com";
const load = () => { try { return JSON.parse(readFileSync(join(HOME, "settings.json"), "utf8")); } catch { return {}; } };
const save = (c) => { mkdirSync(HOME, { recursive: true }); writeFileSync(join(HOME, "settings.json"), JSON.stringify(c, null, 1), { mode: 0o600 }); };
function token() {
  let t = process.env.MOREGANIZE_GITHUB_TOKEN ?? "";
  if (!t) try { t = readFileSync(join(HOME, "token"), "utf8"); } catch { /* said below */ }
  if (!t.trim()) throw new Error(`No GitHub token. Ask the user (with a secure secret card) for a fine-grained GitHub token whose only permission is "Gists: read and write", and keep it in MOREGANIZE_GITHUB_TOKEN or in the file ${join(HOME, "token")}.`);
  return t.trim();
}
async function github(method, path, body) {
  const r = await fetch(GITHUB + path, { method, headers: { authorization: "Bearer " + token(), accept: "application/vnd.github+json", "content-type": "application/json", "user-agent": "moreganize-bot" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} to ${method} ${path}: ${(await r.text()).slice(0, 200)}${r.status === 401 || r.status === 403 ? " (the token is wrong, expired, or lacks Gists: read and write)" : ""}`);
  return r.status === 204 ? {} : r.json();
}
/** Puts sealed files in the gist (making it, and the key, the first time). `drop` names files to remove. */
async function put(files, drop = []) {
  const c = load();
  c.key ??= newKey();
  const sealed = {};
  for (const [name, what] of Object.entries(files)) sealed[name] = { content: await seal(c.key, what) };
  for (const name of drop) sealed[name] = null;
  if (!c.gist) c.gist = (await github("POST", "/gists", { description: "moreganize: sealed, opens only with the code in the app", public: false, files: sealed })).id;
  else await github("PATCH", "/gists/" + c.gist, { files: sealed });
  save(c);
  return c;
}
const codeOf = (c) => `mg1.${c.gist}.${c.key}`;

async function main([what, a, b]) {
  if (what === "leave") {
    if (!a) throw new Error("Say which file: node grokbot.mjs leave check.json");
    let check; try { check = JSON.parse(readFileSync(a, "utf8")); } catch (e) { throw new Error(`${a} is not readable JSON: ${e.message}`); }
    const r = toRead(check, Date.now()), c = await put({ [FILE]: r });
    const n = Object.values(r.work ?? {}).reduce((s, w) => s + w.length, 0);
    console.log(r.error ? `Left for the app, saying: ${r.error}` : `Left for the app: ${n} assignments in ${r.courses?.length ?? 0} classes, ${r.mail?.length ?? 0} mails.` + Object.entries(r.errors).map(([k, v]) => ` Not ${k}: ${v}`).join(""));
    console.log(`The app's code (the user pastes it in moreganize, Settings → Google → Grok Bot): ${codeOf(c)}`);
  } else if (what === "answer") {
    if (!okId(a) || !b) throw new Error("Say which question and which file: node grokbot.mjs answer <id> reply.json (the id is the one in the app's request)");
    const text = readFileSync(b, "utf8");
    let reply; try { reply = JSON.parse(text); } catch { reply = text; } // words alone are an answer too
    const c0 = load();
    const old = c0.gist ? Object.keys((await github("GET", "/gists/" + c0.gist)).files ?? {}).filter((f) => /^answer-.*\.txt$/.test(f) && f !== answerFile(a)) : [];
    await put({ [answerFile(a)]: toAnswer(a, reply) }, old);
    console.log("Answered " + a + ".");
  } else if (what === "code") {
    const c = load();
    console.log(c.gist && c.key ? codeOf(c) : "No code yet: it is made the first time something is left (node grokbot.mjs leave check.json).");
  } else console.log("leave check.json | answer <id> reply.json | code");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
