// The setup checklist: what the app can be given by its user, and where each stands.
// Every line is read from what is so (the settings, the provider's last answer, Google's last sync), never from a tick.
import { modelFor, PRESETS, type Settings, type Tier } from "./providers.ts";
import { isScriptUrl } from "./sources/appsScript.ts";
import { pairing, selectedWay, type DeliveryReport } from "./sources/composio.ts";
import { parseCode } from "./sources/reader.ts";

/** done: it works. todo: not yet. trouble: tried, and it failed. skipped: the user chose not to. */
export type Mark = "done" | "todo" | "trouble" | "skipped";
export type Part = { title: string; mark: Mark; say: string };
/** `to` is where the line leads; `act` names the one thing to press next, when there is one. Optional lines are never counted as left. */
export type Line = Part & { id: "key" | "google" | "first" | "home"; to: "key" | "google" | "add" | "home"; act?: "try"; optional?: boolean; parts?: Part[] };

/** The provider's last word on a key, kept with the settings it was asked with: change any of them and it is unknown again. */
export type KeyCheck = { sig: string; ok: boolean; note: string };
export const keySig = (s: Settings) => {
  let h = 5381;
  for (const c of s.key) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return [s.provider, s.baseUrl, s.model, ...(s.provider==='radius'?['radius-v2']:[]), ...(s.thinking ? [s.thinking] : []), s.key.length, h.toString(36)].join("|");
};

export type SavedCheck =
  | { status: "untested" }
  | { status: "verified"; check: KeyCheck }
  | { status: "refused"; check: KeyCheck };

/** One shared rule for whether a saved key check still applies to the current settings and tier. */
export function savedModelCheck(s: Settings, check: KeyCheck | null, tier: Tier = "strong"): SavedCheck {
  const model = tier === "fast" ? s.fastModel?.trim() : s.model.trim();
  if (!s.key || !model || !check) return { status: "untested" };
  if (check.sig !== keySig(modelFor(s, tier))) return { status: "untested" };
  return check.ok ? { status: "verified", check } : { status: "refused", check };
}

export type Facts = {
  s: Settings;
  key: KeyCheck | null;
  google: { state: "off" | "out" | "syncing" | "ok" | "trouble"; problems: string[]; report?: DeliveryReport };
  signedIn: boolean; // the Google Cloud way: is there a sign-in that has not run out
  things: number; // what the user has on the app, boards aside
  ios: boolean; home: boolean; // on an iPad or iPhone; opened from the Home Screen
};

const SERVICES: [title: string, named: RegExp][] = [["Mail", /gmail|mail/i], ["Classroom", /classroom/i], ["Calendar", /calendar/i]];
const worst = (parts: Part[]): Mark => (parts.some((p) => p.mark === "trouble") ? "trouble" : parts.some((p) => p.mark === "todo") ? "todo" : "done");

function keyLine(f: Facts): Line {
  const s = f.s, base = { id: "key", title: "AI key", to: "key" } as const;
  if (!s.key) return { ...base, mark: "todo", say: "Not added. Until it is, asking is a plain word search and handwriting is not read." };
  if (!s.model) return { ...base, mark: "todo", say: "Key added. Choose your Strong model." };
  const saved = savedModelCheck(s, f.key, "strong");
  if (saved.status === "untested") return { ...base, mark: "todo", say: "Key added, not tried yet.", act: "try" };
  if (saved.status === "refused") return { ...base, mark: "trouble", say: "Previous check: " + saved.check.note, act: "try" };
  return { ...base, mark: "done", say: `Strong works: ${PRESETS[s.provider].label.split(" (")[0]}, ${s.model}.` };
}

/** Each of Google's services stands by itself: a school may allow the calendar and refuse Classroom. */
function services(f: Facts, reached: boolean, list: [string, RegExp][]): { parts: Part[]; rest: string[] } {
  const g = f.google, mine = (r: RegExp) => g.problems.filter((p) => r.test(p));
  const rest = g.problems.filter((p) => !list.some(([, r]) => r.test(p))); // a problem that names no service is about the connection itself
  const answered = reached && (g.state === "ok" || g.state === "trouble") && rest.length === 0;
  const parts = list.map(([title, r]): Part => {
    const bad = mine(r);
    if (reached && bad.length) return { title, mark: "trouble", say: bad[0].replace(/^[a-z]+: /, "") };
    if (answered) return { title, mark: "done", say: "Arriving." };
    return { title, mark: "todo", say: g.state === "syncing" ? "Asking Google…" : "Not known until Google answers." };
  });
  return { parts, rest };
}

function googleLine(f: Facts): Line {
  const s = f.s, g = f.google, base = { id: "google", title: "Automatically organize Gmail and Google Classroom", to: "google" } as const;
  const way = selectedWay(s);
  if (way === "off") return { ...base, mark: "skipped", say: "Not connected, by your choice. Things come in by Scan and + Add." };
  const parts: Part[] = [];
  if (way === "composio") {
    const code=s.composioCode ?? "", valid=!!pairing(code);
    const sv=services(f,valid,SERVICES.slice(0,2));
    const mark:Mark = !valid ? code ? 'trouble' : 'todo' : g.state==='trouble' && !g.report ? 'trouble' : g.report && g.state!=='syncing' ? 'done' : 'todo';
    const first=!valid ? code?'Check the pairing code.':'Start the Mac helper or paste your existing pairing code.' : sv.rest[0] || (mark==='done'?'Paired.':'Tap Check and sync.');
    parts.push({title:g.report?.collector==='cloud'?'Cloud connector':'Mac setup & pairing',mark,say:first});
    for(const [i,part] of sv.parts.entries()){
      const evidence=g.report?.[i===0?'gmail':'classroom'];
      if(part.mark==='done'){
        if(!evidence?.checked)parts.push({...part,mark:'todo',say:'Waiting for a successful check.'});
        else if(!evidence.received)parts.push({...part,mark:'todo',say:'Checked. No items received from this connection yet.'});
        else parts.push({...part,say:'Items received.'});
      }else parts.push(part);
    }
  } else if (way === "script") {
    const url = s.googleScript ?? "", valid = isScriptUrl(url);
    parts.push({ title: "Your script, deployed, and its address pasted here", mark: valid ? "done" : url ? "trouble" : "todo",
      say: valid ? "Pasted." : url ? "That is not a web app address." : "Follow the six steps below, then paste the address." });
    const sv = services(f, valid, SERVICES);
    parts.push({ title: "The script answers", ...(!valid || g.state === "off" ? { mark: "todo", say: valid ? "Not asked yet: tap Check and sync." : "Not asked yet." }
      : g.state === "syncing" ? { mark: "todo", say: "Asking…" } : sv.rest.length ? { mark: "trouble", say: sv.rest[0] } : { mark: "done", say: "It answered." }) } as Part, ...sv.parts);
  } else if (way === "reader") {
    const code = s.googleReader ?? "", valid = !!parseCode(code);
    parts.push({ title: "The reader's code pasted here", mark: valid ? "done" : code ? "trouble" : "todo",
      say: valid ? "Pasted." : code ? "That is not a whole code." : "On the Mac, double-click Connect school account, then paste the code it shows." });
    const sv = services(f, valid, SERVICES.slice(0, 2)); // the reader does not read the calendar
    parts.push({ title: "What the reader left opens", ...(!valid || g.state === "off" ? { mark: "todo", say: valid ? "Not asked yet: tap Check and sync." : "Not asked yet." }
      : g.state === "syncing" ? { mark: "todo", say: "Asking…" } : sv.rest.length ? { mark: "trouble", say: sv.rest[0] } : { mark: "done", say: "It opened." }) } as Part, ...sv.parts);
  } else {
    const id = !!s.googleClientId, on = id && f.signedIn;
    parts.push({ title: "Client ID pasted here", mark: id ? "done" : "todo", say: id ? "Pasted." : "Follow the five steps below, then paste the ID." });
    const sv = services(f, on, SERVICES);
    parts.push({ title: "Signed in to Google", ...(!id ? { mark: "todo", say: "Needs the client ID first." }
      : sv.rest.length && g.state === "trouble" ? { mark: "trouble", say: sv.rest[0] }
      : on ? { mark: "done", say: "Signed in. Google asks again each hour; your next tap renews it." } : { mark: "todo", say: "Not signed in: tap Connect." }) } as Part, ...sv.parts);
  }
  const mark = worst(parts), open = parts.find((p) => p.mark === mark)!;
  const n = parts.filter((p) => p.mark === "done").length;
  return { ...base, ...(way === "composio" ? {title:"Google: mail and Classroom"} : {}), mark, parts, say: mark === "done" ? `Connected, by ${way === "script" ? "your own script" : way === "reader" ? "the reader on your Mac" : way === "composio" ? "Composio" : "your Google Cloud ID"}.` : mark === "trouble" ? `${n} of ${parts.length} working. Needs a look: ${open.title}.` : `${n} of ${parts.length} done. Next: ${open.title[0].toLowerCase() + open.title.slice(1)}.` };
}

/** The whole list, in the order it is worth doing. */
export function checklist(f: Facts): Line[] {
  const lines: Line[] = [keyLine(f), googleLine(f),
    { id: "first", title: "Your first thing", to: "add", optional: true, ...(f.things > 0 ? { mark: "done", say: `${f.things} thing${f.things === 1 ? "" : "s"} here.` } : { mark: "todo", say: "Nothing here yet: Scan a page, or + Add a file." }) } as Line];
  if (f.ios) lines.push({ id: "home", title: "On your Home Screen", to: "home", optional: true, ...(f.home ? { mark: "done", say: "Opened from the Home Screen; it opens with no network." }
    : { mark: "todo", say: "In Safari: tap Share, then Add to Home Screen. It then opens full screen, with no network." }) } as Line);
  return lines;
}

/** How many lines still want something from the user: not done, not skipped, not optional. */
export const left = (lines: Line[]) => lines.filter((l) => !l.optional && (l.mark === "todo" || l.mark === "trouble")).length;
