import { useEffect, useRef, useState } from "react";
import { untagOp, type State } from "../kernel/log.ts";
import { reminders, snooze, type Bucket } from "../kernel/rules.ts";
import { readSuggestion, acceptOps, type Suggestion } from "./agent.ts";
import { slug } from "../kernel/sort.ts";
import { titleOf, aboutOf } from "../kernel/find.ts";
import { describe, userFiled } from "./world.ts";
import { commit, getBlob, now, settings, saveSettings, mergeIn, request, keyCheck, tried } from "./store.ts";
import { complete, PRESETS, type Settings } from "./providers.ts";
import { when } from "./cards.ts";
import { ConnectGoogle, HandIn } from "./Google.tsx";
import { useGoogle, signedIn } from "./sources/google.ts";
import { checklist, left, type Line, type Mark } from "./setup.ts";

const tagName = (t: string) => t.toLowerCase().trim().replace(/^#/, "").split("/").map(slug).filter(Boolean).join("/");

/** One thing, opened: what it is, how it is filed, and the controls that are the user's alone. */
export function Detail(props: { id: string; state: State; onClose(): void; onShow(id: string): void; onOpenNotebook?(id: string): void; onOpenWidget?(id: string): void; onMoved?(moved: number, batch: string): void }) {
  const { id, state } = props;
  const n = state.nodes.get(id);
  const [url, setUrl] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [what, setWhat] = useState("");
  useEffect(() => { const node = state.nodes.get(id); setWhat(node ? aboutOf(state, node) : ""); }, [id]);
  useEffect(() => {
    let made: string | null = null;
    setUrl(null);
    void getBlob(id).then((b) => { if (b instanceof Blob && b.type.startsWith("image/")) { made = URL.createObjectURL(b); setUrl(made); } });
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [id]);
  if (!n) return null;
  const f = state.fields.get(id);
  const tags = [...(state.tags.get(id) ?? [])].sort();
  const asks = (f?.get("ask") ?? "").split(" ").filter(Boolean);
  const due = Number(f?.get("due") ?? n.meta.due);
  const links = state.edges.filter((e) => e.from === id || e.to === id);
  // filing something yourself may show that things like it were guessed wrongly: they follow, and it can be undone
  const filed = () => { const r = userFiled(id); if (r.moved) props.onMoved?.(r.moved, r.batch); };
  const add = (t: string) => { const tag = tagName(t); if (tag) { commit("user", [{ op: "tag", node: id, tag }]); filed(); } };
  const settle = (t: string, yes: boolean) => {
    const rest = asks.filter((x) => x !== t).join(" ");
    commit("user", [...(yes ? [{ op: "tag" as const, node: id, tag: t }] : [untagOp(now().log, id, t)]), { op: "set", node: id, field: "ask", value: rest }]);
    if (yes) filed();
  };
  return (
    <aside className="panel right">
      <div className="row spread"><span className="label">{n.kind}{Number.isFinite(due) ? " · " + when(due) : ""}</span><button className="btn plain" onClick={props.onClose}>Close</button></div>
      <h2>{titleOf(state, n) || "(untitled)"}</h2>
      {n.kind === "notebook" && <button className="btn go" onClick={() => props.onOpenNotebook?.(id)}>Open the notebook</button>}
      {n.kind === "widget" && <button className="btn go" onClick={() => props.onOpenWidget?.(id)}>Open</button>}
      {!["notebook", "board", "extension", "reminder", "template", "sticker", "widget"].includes(n.kind) && (
        <form onSubmit={(e) => { e.preventDefault(); describe(id, what); (document.activeElement as HTMLElement | null)?.blur(); }}>
          <input className="field" value={what} onChange={(e) => setWhat(e.target.value)} onBlur={() => { if (what.trim() !== aboutOf(state, n)) describe(id, what); }} placeholder="what is it? type or write" autoComplete="off" aria-label="what it is" />
        </form>
      )}
      {Number.isFinite(due) && (
        <label className="row"><input type="checkbox" checked={f?.get("done") === "1"} onChange={(e) => commit("user", [{ op: "set", node: id, field: "done", value: e.target.checked ? "1" : "" }])} /> Done</label>
      )}
      <section>
        <div className="label">Tags</div>
        <div className="chips">
          {tags.map((t) => <span className="chip" key={t}>#{t}<button aria-label={"remove " + t} onClick={() => commit("user", [untagOp(now().log, id, t)])}>×</button></span>)}
          {asks.map((t) => <span className="chip ask" key={t} title="Suggested: keep or drop">#{t}?<button onClick={() => settle(t, true)}>✓</button><button onClick={() => settle(t, false)}>×</button></span>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); add(draft); setDraft(""); }} style={{ marginTop: 8 }}>
          <input className="field" placeholder="add a tag" value={draft} onChange={(e) => setDraft(e.target.value)} autoCapitalize="none" autoCorrect="off" />
        </form>
      </section>
      {links.length > 0 && (
        <section>
          <div className="label">Linked</div>
          {links.map((e, i) => { const other = e.from === id ? e.to : e.from; return (
            <div className="item" key={i} onClick={() => props.onShow(other)}><div><div>{state.nodes.get(other)?.title ?? other}</div><div className="sub">{e.label}</div></div></div>
          ); })}
        </section>
      )}
      {url && <img className="preview" src={url} alt="" />}
      {n.kind === "assignment" && /^https:\/\/classroom\.google\.com\//.test(n.meta.link ?? "") && <HandIn node={n} />}
      {n.meta.link && n.kind !== "assignment" && <section><a className="btn" href={n.meta.link} target="_blank" rel="noreferrer">Open the original</a></section>}
      {n.text && !["template", "sticker", "widget", "extension"].includes(n.kind) && <section><div className="label">Text</div><div className="excerpt">{n.text.slice(0, 1500)}</div></section>}
      {Object.keys(n.meta).filter((k) => !["link", "due", "about", "paper"].includes(k)).length > 0 && (
        <section><div className="label">Details</div><div className="excerpt">{Object.entries(n.meta).filter(([k]) => !["link", "due", "about", "paper"].includes(k)).map(([k, v]) => `${k}: ${v}`).join("\n")}</div></section>
      )}
    </aside>
  );
}

const NAMES: [Bucket, string][] = [["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["later", "Later"]];
export function dueNow(state: State) {
  const t = new Date(); const end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).getTime() - 1;
  return reminders(state, t.getTime(), end);
}

export function suggestions(state: State): { id: string; sg: Suggestion }[] {
  const out: { id: string; sg: Suggestion }[] = [];
  for (const [id, f] of state.fields) { const sg = readSuggestion(f.get("suggest")); if (sg && state.nodes.has(id) && sg.due > Date.now()) out.push({ id, sg }); }
  return out.sort((x, y) => x.sg.due - y.sg.due);
}

/** React: what the user has to get done, worked out from what is stored, each time it is looked at. */
export function Due(props: { state: State; onClose(): void; onShow(id: string): void }) {
  const r = dueNow(props.state);
  const sugg = suggestions(props.state);
  const total = NAMES.reduce((n, [b]) => n + r[b].length, 0);
  const dueOf = (id: string) => Number(props.state.fields.get(id)?.get("due") ?? props.state.nodes.get(id)!.meta.due);
  const set = (id: string, name: string, value: string) => commit("user", [{ op: "set", node: id, field: name, value }]);
  return (
    <aside className="panel left due">
      <div className="row spread"><span className="label">To get done</span><button className="btn plain" onClick={props.onClose}>Close</button></div>
      {total === 0 && sugg.length === 0 && <p className="empty">Nothing is due. Things with a due date appear here on their own.</p>}
      {sugg.length > 0 && (
        <section>
          <div className="label" style={{ color: "var(--mark)" }}>Suggested · {sugg.length}</div>
          {sugg.map(({ id, sg }) => (
            <div className="item col" key={id}>
              <div onClick={() => props.onShow(id)}>
                <div>{sg.title}</div>
                <div className="sub">{when(sg.due)} · from “{sg.quote}” in {props.state.nodes.get(id)!.title}</div>
              </div>
              <div className="acts"><button className="btn" onClick={() => commit("user", acceptOps(id, sg))}>Add reminder</button><button className="btn plain" onClick={() => set(id, "suggest", "")}>Drop</button></div>
            </div>
          ))}
        </section>
      )}
      {NAMES.map(([b, name]) => r[b].length > 0 && (
        <section key={b}>
          <div className="label" style={b === "overdue" ? { color: "var(--error)" } : undefined}>{name} · {r[b].length}</div>
          {r[b].sort((x, y) => dueOf(x) - dueOf(y)).map((id) => (
            <div className="item col" key={id}>
              <div className="row top">
                <label className="tick"><input type="checkbox" aria-label="done" onChange={() => set(id, "done", "1")} /></label>
                <div onClick={() => props.onShow(id)} style={{ flex: 1 }} title="Put it on the board">
                  <div>{props.state.nodes.get(id)!.title}</div>
                  <div className="sub">{when(dueOf(id))}</div>
                </div>
              </div>
              <div className="acts">
                <button className="btn plain" onClick={() => set(id, "due", String(snooze(dueOf(id), Date.now(), 1)))}>Tomorrow</button>
                <button className="btn plain" onClick={() => set(id, "due", String(snooze(dueOf(id), Date.now(), 7)))}>Next week</button>
                <button className="btn plain" onClick={() => set(id, "dismissed", "1")}>Dismiss</button>
              </div>
            </div>
          ))}
        </section>
      ))}
    </aside>
  );
}

/** Where setup stands now, read from the device: the settings, the provider's last answer, Google's last sync. */
export function setupNow(s: Settings = settings(), google: { state: "off" | "out" | "syncing" | "ok" | "trouble"; problems: string[] } = { state: "off", problems: [] }): Line[] {
  const touch = navigator.maxTouchPoints > 1 && /iPad|iPhone|Macintosh/.test(navigator.userAgent);
  const home = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const things = [...now().state.nodes.values()].filter((n) => n.kind !== "board" && n.kind !== "notebook").length;
  return checklist({ s, key: keyCheck(), google, signedIn: signedIn(), things, ios: touch, home });
}
/** How many setup lines still want something, for the menu. */
export const useSetupLeft = () => left(setupNow(settings(), useGoogle()));

const GLYPH: Record<Mark, string> = { done: "✓", todo: "○", trouble: "!", skipped: "–" };
const SAID: Record<Mark, string> = { done: "done", todo: "not yet", trouble: "needs a look", skipped: "skipped" };

/** `first`: the first time the app is opened, the same sheet is the welcome. `onAdd` closes it and points at Scan and + Add. */
export function SettingsSheet(props: { onClose(): void; first?: boolean; onAdd?(): void }) {
  const [s, setS] = useState<Settings>(settings());
  const [note, setNote] = useState("");
  const g = useGoogle();
  const box = useRef<HTMLDivElement>(null);
  const lines = setupNow(s, g);
  const todo = left(lines);
  const go = (l: Line) => {
    if (l.to === "add") return (props.onAdd ?? props.onClose)();
    if (l.act === "try") void test();
    const part = box.current?.querySelector<HTMLElement>(`[data-part="${l.to}"]`);
    part?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const up = (patch: Partial<Settings>) => { const next = { ...s, ...patch }; setS(next); saveSettings(next); };
  const test = async () => {
    setNote("Asking…");
    try { const r = await tried(s, complete({ system: "Reply with the single word: ready", tools: [], messages: [{ role: "user", text: "ready?" }], maxTokens: 20 }, s, request)); setNote("It answered: " + (r.text || "(nothing)").slice(0, 60)); }
    catch (e) { setNote(e instanceof Error ? e.message : String(e)); }
  };
  const save = () => {
    const blob = new Blob([JSON.stringify([...now().log.values()])], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "moreganize-" + new Date().toISOString().slice(0, 10) + ".json"; a.click();
  };
  const open = async (file?: File) => {
    if (!file) return;
    try { const n = mergeIn(JSON.parse(await file.text())); setNote(`Merged: ${n} new events.`); } catch { setNote("That file is not a moreganize copy."); }
  };
  return (
    <div className="sheet" onClick={props.onClose}>
      <div className="box" ref={box} onClick={(e) => e.stopPropagation()}>
        <div className="row spread"><h2>{props.first ? "Welcome to moreganize" : "Settings"}</h2><button className="btn plain" onClick={props.onClose}>{props.first ? "Later" : "Close"}</button></div>
        {props.first && <div className="hint">A whiteboard for school. You can scan, add and find things straight away; the first two lines below make it do more. This list stays at the top of Settings.</div>}
        <section className="setup" aria-label="setup checklist">
          <div className="label">Setup · {todo ? `${todo} to do` : "all set"}</div>
          {lines.map((l) => (
            <div className={"line " + l.mark} key={l.id} data-line={l.id} data-mark={l.mark}>
              <button className="head" onClick={() => go(l)} disabled={l.to === "home"}>
                <span className="mark" aria-label={SAID[l.mark]}>{GLYPH[l.mark]}</span>
                <span className="what"><b>{l.title}</b>{l.optional && <span className="opt"> optional</span>}<span className="say">{l.say}</span></span>
                {l.to !== "home" && <span className="go">{l.act === "try" ? "Try it" : l.to === "add" ? "Add" : l.mark === "done" ? "See" : l.mark === "trouble" ? "Look" : "Set up"}</span>}
              </button>
              {l.parts && l.mark !== "done" && (
                <ul>{l.parts.map((p) => <li className={p.mark} key={p.title} data-mark={p.mark}><span className="mark" aria-label={SAID[p.mark]}>{GLYPH[p.mark]}</span><span><b>{p.title}</b>{p.mark !== "done" && <span className="say">{p.say}</span>}</span></li>)}</ul>
              )}
            </div>
          ))}
        </section>
        <div className="hint" data-part="key">Keys stay on this device. They are never synced or copied anywhere.</div>
        <label><span className="label">AI provider</span>
          <select className="field" value={s.provider} onChange={(e) => { const p = e.target.value as Settings["provider"]; up({ provider: p, baseUrl: PRESETS[p].baseUrl, model: PRESETS[p].model }); }}>
            {Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select></label>
        <label><span className="label">API key</span><input className="field" type="password" value={s.key} onChange={(e) => up({ key: e.target.value.trim() })} placeholder="paste your key" autoComplete="off" /></label>
        <label><span className="label">Model</span><input className="field" value={s.model} onChange={(e) => up({ model: e.target.value.trim() })} placeholder="a small, fast model is enough" autoCapitalize="none" /></label>
        <label><span className="label">Address</span><input className="field" value={s.baseUrl} onChange={(e) => up({ baseUrl: e.target.value.trim() })} autoCapitalize="none" /></label>
        {s.provider === "grokbot" && <div className="hint">Asking goes to your moreganize Bot. <b>Address</b> is the webhook URL of its “moreganize app” routine and <b>API key</b> is that webhook's key; set the Bot up first, under Google → Grok Bot. Each step of an answer is a run of the Bot, so answers take a minute or more, and it cannot read handwriting.</div>}
        <div className="row" style={{ marginTop: 14 }}><button className="btn" onClick={test} disabled={!s.key}>Test</button><span className="hint" style={{ margin: 0 }}>{note}</span></div>
        <div data-part="google"><ConnectGoogle s={s} up={up} /></div>
        <label><span className="label">Your data · {now().state.nodes.size} things, {now().log.size} events</span></label>
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn" onClick={save}>Save a copy</button>
          <label className="btn" style={{ margin: 0 }}>Merge a copy<input type="file" accept="application/json" hidden onChange={(e) => void open(e.target.files?.[0])} /></label>
        </div>
      </div>
    </div>
  );
}
