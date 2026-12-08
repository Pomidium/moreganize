import { useEffect, useState } from "react";
import type { State } from "../kernel/log.ts";
import { untagOp } from "../kernel/log.ts";
import { reminders, DAY, type Bucket } from "../kernel/rules.ts";
import { slug } from "../kernel/sort.ts";
import { commit, getBlob, now, settings, saveSettings, mergeIn, request } from "./store.ts";
import { complete, PRESETS, type Settings } from "./providers.ts";
import { when } from "./cards.ts";
import { ConnectGoogle, HandIn } from "./Google.tsx";

const tagName = (t: string) => t.toLowerCase().trim().replace(/^#/, "").split("/").map(slug).filter(Boolean).join("/");

/** One thing, opened: what it is, how it is filed, and the controls that are the user's alone. */
export function Detail(props: { id: string; state: State; onClose(): void; onShow(id: string): void }) {
  const { id, state } = props;
  const n = state.nodes.get(id);
  const [url, setUrl] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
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
  const add = (t: string) => { const tag = tagName(t); if (tag) commit("user", [{ op: "tag", node: id, tag }]); };
  const settle = (t: string, yes: boolean) => {
    const rest = asks.filter((x) => x !== t).join(" ");
    commit("user", [...(yes ? [{ op: "tag" as const, node: id, tag: t }] : [untagOp(now().log, id, t)]), { op: "set", node: id, field: "ask", value: rest }]);
  };
  return (
    <aside className="panel right">
      <div className="row spread"><span className="label">{n.kind}{Number.isFinite(due) ? " · " + when(due) : ""}</span><button className="btn plain" onClick={props.onClose}>Close</button></div>
      <h2>{n.title || "(untitled)"}</h2>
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
      {n.text && <section><div className="label">Text</div><div className="excerpt">{n.text.slice(0, 1500)}</div></section>}
      {Object.keys(n.meta).filter((k) => !["link", "due"].includes(k)).length > 0 && (
        <section><div className="label">Details</div><div className="excerpt">{Object.entries(n.meta).filter(([k]) => !["link", "due"].includes(k)).map(([k, v]) => `${k}: ${v}`).join("\n")}</div></section>
      )}
    </aside>
  );
}

const NAMES: [Bucket, string][] = [["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["later", "Later"]];
export function dueNow(state: State) {
  const t = new Date(); const end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).getTime() - 1;
  return reminders(state, t.getTime(), end);
}

/** React: what the user has to get done, worked out from what is stored, each time it is looked at. */
export function Due(props: { state: State; onClose(): void; onShow(id: string): void }) {
  const r = dueNow(props.state);
  const total = NAMES.reduce((n, [b]) => n + r[b].length, 0);
  const dueOf = (id: string) => Number(props.state.fields.get(id)?.get("due") ?? props.state.nodes.get(id)!.meta.due);
  return (
    <aside className="panel left">
      <div className="row spread"><span className="label">To get done</span><button className="btn plain" onClick={props.onClose}>Close</button></div>
      {total === 0 && <p className="empty">Nothing is due. Things with a due date appear here on their own.</p>}
      {NAMES.map(([b, name]) => r[b].length > 0 && (
        <section key={b}>
          <div className="label" style={b === "overdue" ? { color: "var(--error)" } : undefined}>{name} · {r[b].length}</div>
          {r[b].sort((x, y) => dueOf(x) - dueOf(y)).map((id) => (
            <div className="item" key={id}>
              <input type="checkbox" aria-label="done" onChange={() => commit("user", [{ op: "set", node: id, field: "done", value: "1" }])} />
              <div onClick={() => props.onShow(id)} style={{ flex: 1 }}>
                <div>{props.state.nodes.get(id)!.title}</div>
                <div className="sub">{when(dueOf(id))}{Math.abs(dueOf(id) - Date.now()) < DAY ? "" : ""}</div>
              </div>
            </div>
          ))}
        </section>
      ))}
    </aside>
  );
}

export function SettingsSheet(props: { onClose(): void }) {
  const [s, setS] = useState<Settings>(settings());
  const [note, setNote] = useState("");
  const up = (patch: Partial<Settings>) => { const next = { ...s, ...patch }; setS(next); saveSettings(next); };
  const test = async () => {
    setNote("Asking…");
    try { const r = await complete({ system: "Reply with the single word: ready", tools: [], messages: [{ role: "user", text: "ready?" }], maxTokens: 20 }, s, request); setNote("It answered: " + (r.text || "(nothing)").slice(0, 60)); }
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
      <div className="box" onClick={(e) => e.stopPropagation()}>
        <div className="row spread"><h2>Settings</h2><button className="btn plain" onClick={props.onClose}>Close</button></div>
        <div className="hint">Keys stay on this device. They are never synced or copied anywhere.</div>
        <label><span className="label">AI provider</span>
          <select className="field" value={s.provider} onChange={(e) => { const p = e.target.value as Settings["provider"]; up({ provider: p, baseUrl: PRESETS[p].baseUrl, model: PRESETS[p].model }); }}>
            {Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select></label>
        <label><span className="label">API key</span><input className="field" type="password" value={s.key} onChange={(e) => up({ key: e.target.value.trim() })} placeholder="paste your key" autoComplete="off" /></label>
        <label><span className="label">Model</span><input className="field" value={s.model} onChange={(e) => up({ model: e.target.value.trim() })} placeholder="a small, fast model is enough" autoCapitalize="none" /></label>
        <label><span className="label">Address</span><input className="field" value={s.baseUrl} onChange={(e) => up({ baseUrl: e.target.value.trim() })} autoCapitalize="none" /></label>
        <div className="row" style={{ marginTop: 14 }}><button className="btn" onClick={test} disabled={!s.key}>Test</button><span className="hint" style={{ margin: 0 }}>{note}</span></div>
        <ConnectGoogle clientId={s.googleClientId} onClientId={(v) => up({ googleClientId: v })} />
        <label><span className="label">Your data · {now().state.nodes.size} things, {now().log.size} events</span></label>
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn" onClick={save}>Save a copy</button>
          <label className="btn" style={{ margin: 0 }}>Merge a copy<input type="file" accept="application/json" hidden onChange={(e) => void open(e.target.files?.[0])} /></label>
        </div>
      </div>
    </div>
  );
}
