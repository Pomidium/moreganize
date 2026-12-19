import {deadlineChanges,type DeadlineHint,type Material} from "../kernel/assignments.ts";
import { deadlineContext } from "../kernel/context.ts";
import { useEffect, useState } from "react";
import { pair, untagOp, type Op, type State } from "../kernel/log.ts";
import { reminders, snooze, type Bucket } from "../kernel/rules.ts";
import { readSuggestion, acceptOps, reminderOps, type Suggestion } from "./agent.ts";
import { isBook, isTextBook, isImageFile } from "./pages.ts";
import { slug } from "../kernel/sort.ts";
import { day, titleOf, aboutOf } from "../kernel/find.ts";
import { describe, userFiled } from "./world.ts";
import { commit, getBlob, now } from "./store.ts";
import { when } from "./cards.ts";
import { HandIn } from "./Google.tsx";

const tagName = (t: string) => t.toLowerCase().trim().replace(/^#/, "").split("/").map(slug).filter(Boolean).join("/");
const notCurrentLabel = (title: string, known: string, unknown: string) =>
  /\bproject\b/i.test(`${title} ${known} ${unknown}`) ? "Previous project" : "Not current";
const labelLine = (prefix: "Known" | "Unknown", text: string) =>
  new RegExp(`^${prefix}:`, "i").test(text) ? text : `${prefix}: ${text}`;

/** One thing, opened: what it is, how it is filed, and the controls that are the user's alone. */
export function Detail(props: { id: string; state: State; onClose(): void; onShow(id: string): void; onWriting?():void; onBook?(): void; onOpenNotebook?(id: string): void; onOpenWidget?(id: string): void; onMoved?(moved: number, batch: string): void; onCorrection?(batch:string):void }) {
  const { id, state } = props;
  const n = state.nodes.get(id);
  const [url, setUrl] = useState<string | null>(null);
  const [picture, setPicture] = useState(false);
  const [draft, setDraft] = useState("");
  const [what, setWhat] = useState("");
  useEffect(() => { const node = state.nodes.get(id); setWhat(node ? aboutOf(state, node) : ""); }, [id, state.fields.get(id)?.get("about")]);
  useEffect(() => {
    if (n?.kind !== "file" && n?.kind !== "scan") return;
    let live = true, made: string | undefined;
    void getBlob(id).then(blob => {
      if (!live || !(blob instanceof Blob)) return;
      made = URL.createObjectURL(blob);
      setPicture(blob.type.startsWith("image/"));
      setUrl(made);
    }).catch(() => { if (live) setUrl(null); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [id, n?.kind]);
  if (!n) return null;
  const f = state.fields.get(id);
  const tags = [...(state.tags.get(id) ?? [])].sort();
  const learned = now().associations;
  const groups = learned?.questions.get(id) ?? [];
  const asks = learned ? groups.map(g => g.tag) : (f?.get("ask") ?? "").split(" ").filter(t => t && !aboutOf(state,n) && !tags.includes(t) && !state.userUntagged.has(pair(id,t)));
  const matches = (learned?.matches.get(id) ?? []).filter(m => f?.get("dismiss:"+m.id) !== "1" && state.fields.get(m.id)?.get("dismiss:"+id) !== "1");
  const due = Number(f?.get("due") ?? n.meta.due);
  const ctx = Number.isFinite(due) ? deadlineContext(state, id, Date.now()) : null;
  const links = state.edges.filter((e) => e.from === id || e.to === id);
  // filing something yourself may show that things like it were guessed wrongly: they follow, and it can be undone
  const filed = () => { const r = userFiled(id); if (r.moved) props.onMoved?.(r.moved, r.batch); };
  const editTags = (ops: Op[], tag: string, added: boolean) => {
    const linked = tag.startsWith("course/") && links.some(e => e.label === "page-of" || e.label === "attached-to");
    const batch = linked ? "reorg:" + crypto.randomUUID() : undefined;
    commit("user", ops, batch);
    if (batch) props.onCorrection?.(batch); // the worker recomputes the chain, including on Undo
    else if (added) filed();
  };
  const saveDescription = () => {
    const batch = describe(id, what);
    if (batch) props.onCorrection?.(batch);
  };
  const add = (t: string) => { const tag = tagName(t); if (tag) editTags([{op:"tag",node:id,tag}],tag,true); };
  const feedback = (node:string, t:string, yes:boolean): Op[] => [
    yes ? {op:"tag",node,tag:t} : untagOp(now().log,node,t),
    {op:"set",node,field:"review:"+t,value:yes ? "kept" : "rejected"},
  ];
  const settle = (t: string, yes: boolean) => {
    const rest = asks.filter((x) => x !== t).join(" ");
    editTags([...feedback(id,t,yes), { op: "set", node: id, field: "ask", value: rest }], t, yes);
  };
  return (
    <aside className="panel right">
      <div className="row spread"><span className="label">{n.kind}{Number.isFinite(due) ? " · " + when(due) : ""}</span><button className="btn plain" onClick={props.onClose}>Close</button></div>
      <h2>{titleOf(state, n) || "(untitled)"}</h2>
      {n.kind==='handwriting'&&<button className="btn go original-writing" onClick={props.onWriting}>Go to handwriting</button>}
      {isImageFile(n) && <button className="btn go" onClick={props.onBook}>Mark up image</button>}
      {isTextBook(n) && <button className="btn go" onClick={props.onBook}>Read as book</button>}
      {isBook(n) && <button className="btn go" onClick={props.onBook}>Open PDF{n.meta.pages ? ` · ${n.meta.pages} pages` : ""}</button>}
      {n.kind === "notebook" && <button className="btn go" onClick={() => props.onOpenNotebook?.(id)}>Open the notebook</button>}
      {n.kind === "widget" && <button className="btn go" onClick={() => props.onOpenWidget?.(id)}>Open</button>}
      {!["notebook", "board", "extension", "reminder", "template", "sticker", "widget"].includes(n.kind) && (
        <form onSubmit={(e) => { e.preventDefault(); saveDescription(); (document.activeElement as HTMLElement | null)?.blur(); }}>
          <input className="field" value={what} onChange={(e) => setWhat(e.target.value)} onBlur={() => { if (what.trim() !== aboutOf(state, n)) saveDescription(); }} placeholder="what is it? type or write" autoComplete="off" aria-label="what it is" />
          <div className="sub">{aboutOf(state,n) ? "Your description takes priority. Tags you added stay until you remove them." : "Describe this item to correct automatic filing."}</div>
        </form>
      )}
      {Number.isFinite(due) && (
        <label className="row"><input type="checkbox" checked={f?.get("done") === "1"} onChange={(e) => commit("user", [{ op: "set", node: id, field: "done", value: e.target.checked ? "1" : "" }])} /> Done</label>
      )}
      {Number.isFinite(due) && f?.get("dismissed") === "1" && (
        <div className="row spread">
          <span className="sub">Hidden from Due (not marked done).</span>
          <button className="btn plain" onClick={() => commit("user", [{ op: "set", node: id, field: "dismissed", value: "" }])}>Restore to Due</button>
        </div>
      )}
      {Number.isFinite(due) && ctx?.uncertain && f?.get("done") !== "1" && f?.get("dismissed") !== "1" && (
        <section className="needs-context">
          <div className="label">Needs context</div>
          {ctx.known && <div className="sub">{labelLine("Known", ctx.known)}</div>}
          {ctx.unknown && <div className="sub">{labelLine("Unknown", ctx.unknown)}</div>}
          <div className="row" style={{ flexWrap: "wrap", marginTop: 6 }}>
            <button className="btn plain" onClick={() => commit("user", [{ op: "set", node: id, field: "deadlineConfirmed", value: String(due) }])}>Still due</button>
            <button className="btn plain" onClick={() => commit("user", [{ op: "set", node: id, field: "dismissed", value: "1" }])}>{notCurrentLabel(titleOf(state, n), ctx.known, ctx.unknown)}</button>
          </div>
        </section>
      )}
      <section>
        <div className="label">Tags</div>
        <div className="chips">
          {tags.map(t => {
            const automatic = state.automatic.has(pair(id,t)) && !state.userTagged.has(pair(id,t));
            return <span className="chip" key={t}>#{t}
              {automatic && <button aria-label={"confirm " + t} onClick={() => settle(t,true)}>✓</button>}
              <button aria-label={"remove " + t} onClick={() => automatic ? settle(t,false) : editTags([untagOp(now().log,id,t)],t,false)}>×</button>
            </span>;
          })}
          {asks.map((t) => <span className="chip ask" key={t} title="Suggested: keep or drop">#{t}?<button onClick={() => settle(t, true)}>✓</button><button onClick={() => settle(t, false)}>×</button></span>)}
        </div>
        {[...tags,...asks].map(t => {
          const p = learned?.reasons.get(pair(id,t));
          return p && !t.startsWith("kind/") && <div className="sub" key={t}>#{t} · {p.why}{p.sure ? ` · match ${p.sure}/100` : ""}</div>;
        })}
        {groups.filter(g => g.ids.length > 1).map(g => <button className="btn" key={g.tag} onClick={() => {
          commit("user",g.ids.flatMap(node=>feedback(node,g.tag,true)));
        }}>Apply #{g.tag} to all {g.ids.length} suggestions from {n.meta.sender}</button>)}
        <form onSubmit={(e) => { e.preventDefault(); add(draft); setDraft(""); }} style={{ marginTop: 8 }}>
          <input className="field" placeholder="add a tag" value={draft} onChange={(e) => setDraft(e.target.value)} autoCapitalize="none" autoCorrect="off" />
        </form>
      </section>
      {matches.length > 0 && <section>
        <div className="label">Possibly related</div>
        {matches.map(m => <div key={m.id} className="row spread">
          <button className="btn plain" style={{textAlign:"left",whiteSpace:"normal"}} onClick={() => props.onShow(m.id)}>
            {titleOf(state,state.nodes.get(m.id)!)}<div className="sub">{m.why} · match {m.score}/100</div>
          </button>
          <button className="btn plain" aria-label="Not related" onClick={() => commit("user",[{op:"set",node:id,field:"dismiss:"+m.id,value:"1"}])}>×</button>
        </div>)}
      </section>}
      {links.length > 0 && (
        <section>
          <div className="label">Linked</div>
          {links.map((e, i) => { const other = e.from === id ? e.to : e.from; return (
            <div className="item" key={i} onClick={() => props.onShow(other)}><div><div>{state.nodes.get(other)?.title ?? other}</div><div className="sub">{e.label}</div></div></div>
          ); })}
        </section>
      )}
      {url && <section><a className="btn" href={url} download={n.meta.name || n.title}>Download original</a></section>}
      {url && picture && <img className="preview" src={url} alt="" />}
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
export function Due(props: { state: State; hints:DeadlineHint[]; materials?:Map<string,Material[]>; nextDay:string[]; read(id:string,title:string):void; onChange(text: string, batch: string): void; onClose(): void; onShow(id: string): void }) {
  const nowMs = Date.now();
  const r = dueNow(props.state);
  const contextIds = r.context ?? [];
  const sugg = suggestions(props.state);
  const changes=deadlineChanges(props.state);
  const tomorrowIds=new Set(props.nextDay);
  const sections=NAMES.flatMap(([b,name]):[string,string[],string][]=>b==='week'?
    [['tomorrow',props.nextDay,'Tomorrow'],[b,r[b].filter(id=>!tomorrowIds.has(id)),name]]:[[b,r[b],name]]);
  const total = NAMES.reduce((n, [b]) => n + r[b].length, 0);
  const dueOf = (id: string) => Number(props.state.fields.get(id)?.get("due") ?? props.state.nodes.get(id)!.meta.due);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const change = (ops: Op[], message: string) => {
    const batch = crypto.randomUUID();
    commit("user", ops, batch);
    props.onChange(message, batch);
  };
  const set = (id: string, name: string, value: string) => change([{ op: "set", node: id, field: name, value }],
    name === "due" ? "Moved to " + when(Number(value)) : name === "done" ? "Marked done." : "Dismissed.");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return (
    <aside className="panel left due">
      <div className="row spread"><span className="label">To get done</span><button className="btn plain" onClick={props.onClose}>Close</button></div>
      {adding ? <form className="new-reminder" onSubmit={e => {
        e.preventDefault();
        const due = Date.parse(String(new FormData(e.currentTarget).get("due")));
        if (!title.trim() || !Number.isFinite(due)) return;
        change(reminderOps("r:" + crypto.randomUUID(), title.trim(), due), "Reminder added for " + when(due) + ".");
        setTitle(""); setAdding(false);
      }}>
        <input className="field" autoFocus required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} aria-label="Reminder title" placeholder="What needs doing?" />
        <label>Due date and time<input className="field" type="datetime-local" name="due" required defaultValue={day(tomorrow.getTime()) + "T09:00"} /></label>
        <div className="row"><button className="btn go" disabled={!title.trim()}>Add reminder</button>
          <button type="button" className="btn plain" onClick={() => { setAdding(false); setTitle(""); }}>Cancel</button></div>
      </form> : <button className="btn" onClick={() => setAdding(true)}>+ Reminder</button>}
      {changes.length>0 && <section className="deadline-changes">
        <div className="label">Classroom updates · {changes.length}</div>
        {changes.map(({id,title,before,after,local})=><div className="item col" key={id}>
          <button className="btn plain" style={{whiteSpace:'normal',height:'auto',textAlign:'left'}} onClick={()=>props.onShow(id)}>{title}</button>
          <div>{!before?'Deadline added':!after?'Deadline removed':'Deadline changed'}</div>
          {before&&<div className="sub">Was {when(Number(before))}</div>}
          {after&&<strong>Now {when(Number(after))}</strong>}
          {local&&local!==after&&<div className="sub">Your reminder is still set for {when(Number(local))}.</div>}
          <button className="btn" onClick={()=>change([{op:'set',node:id,field:'deadlineChange',value:''}], 'Update acknowledged.')}>Got it</button>
        </div>)}
      </section>}
      {props.hints.length>0&&<section className="deadline-changes">
        <div className="label">Possible changes · verify</div>
        {props.hints.map(h=><div className="item col" key={h.task+':'+h.source}>
          <strong>{titleOf(props.state,props.state.nodes.get(h.task)!)}</strong>
          <div>“{h.quote}”</div>
          <div className="sub">{h.suggested?'Possible match. ':''}No deadline changed from this message.</div>
          <div className="acts"><button className="btn" onClick={()=>props.onShow(h.source)}>Read source</button>
            <button className="btn plain" onClick={()=>change([{op:'set',node:h.task,field:'seenUpdate:'+h.source,value:h.quote}], 'Message reviewed.')}>Reviewed</button></div>
        </div>)}
      </section>}
      {!props.hints.length && !changes.length && !adding && total === 0 && contextIds.length === 0 && sugg.length === 0 && <p className="empty">Nothing due. Add a reminder here or connect your school account in Settings.</p>}
      {sugg.length > 0 && (
        <section>
          <div className="label" style={{ color: "var(--mark)" }}>Suggested · {sugg.length}</div>
          {sugg.map(({ id, sg }) => (
            <div className="item col" key={id}>
              <div onClick={() => props.onShow(id)}>
                <div>{sg.title}</div>
                <div className="sub">{when(sg.due)} · from “{sg.quote}” in {titleOf(props.state, props.state.nodes.get(id)!)}</div>
              </div>
              <div className="acts"><button className="btn" onClick={() => change(acceptOps(id, sg), "Reminder added.")}>Add reminder</button><button className="btn plain" onClick={() => set(id, "suggest", "")}>Drop</button></div>
            </div>
          ))}
        </section>
      )}
      {sections.map(([b, ids, name]) => ids.length > 0 && (
        <section key={b}>
          <div className="label" style={b === "overdue" ? { color: "var(--error)" } : undefined}>{name} · {ids.length}</div>
          {[...ids].sort((x, y) => dueOf(x) - dueOf(y)).map((id) => {
            const task=props.state.nodes.get(id)!;
            const materials=props.materials?.get(id)??[];
            const personal=task.kind==='assignment'&&props.state.fields.get(id)?.has('due')&&String(dueOf(id))!==task.meta.due;
            return (
            <div className="item col" key={id}>
              <div className="row top">
                <label className="tick"><input type="checkbox" aria-label="done" onChange={() => set(id, "done", "1")} /></label>
                <div onClick={() => props.onShow(id)} style={{ flex: 1 }} title="Put it on the board">
                  <div>{titleOf(props.state,task)}</div>
                  <div className="sub">{personal?'Your reminder · ':''}{when(dueOf(id))}</div>
                  {personal&&<div className="source-date">{task.meta.due?'School deadline · '+when(Number(task.meta.due)):'No school deadline'}</div>}
                </div>
              </div>
              {materials.length>0&&<details className="due-materials">
                <summary>Materials · {materials.length}</summary>
                {materials.map(m=>{
                  const n=props.state.nodes.get(m.id);if(!n)return null;
                  const title=titleOf(props.state,n);
                  return <button key={m.id} onClick={()=>isBook(n)||isImageFile(n)||isTextBook(n)?props.read(n.id,title):props.onShow(n.id)}>
                    <small>{m.suggested?'Possible match':m.why} · {n.kind}</small>{title} ↗
                  </button>;
                })}
              </details>}
              <div className="acts">
                <button className="btn plain" onClick={() => set(id, "due", String(snooze(dueOf(id), Date.now(), 1)))}>Tomorrow</button>
                <button className="btn plain" onClick={() => set(id, "due", String(snooze(dueOf(id), Date.now(), 7)))}>Next week</button>
                <button className="btn plain" onClick={() => set(id, "dismissed", "1")}>Dismiss</button>
              </div>
            </div>
          );})}
        </section>
      ))}
      {contextIds.length > 0 && (
        <section className="needs-context">
          <div className="label">Needs context · {contextIds.length}</div>
          {[...contextIds].sort((x, y) => dueOf(y) - dueOf(x)).map((id) => {
            const task = props.state.nodes.get(id);
            if (!task) return null;
            const due = dueOf(id);
            const title = titleOf(props.state, task);
            const ctx = deadlineContext(props.state, id, nowMs);
            const materials = props.materials?.get(id) ?? [];
            const dismissLabel = notCurrentLabel(title, ctx.known, ctx.unknown);
            return (
              <div className="item col" key={id}>
                <div className="row top" onClick={() => props.onShow(id)} title="Put it on the board">
                  <div style={{ flex: 1 }}>
                    <div>{title}</div>
                    <div className="sub">{when(due)}</div>
                    {ctx.known && <div className="sub">{labelLine("Known", ctx.known)}</div>}
                    {ctx.unknown && <div className="sub">{labelLine("Unknown", ctx.unknown)}</div>}
                  </div>
                </div>
                {materials.length > 0 && <details className="due-materials" style={{ paddingLeft: 0 }}>
                  <summary>Materials · {materials.length}</summary>
                  {materials.map(m => {
                    const n = props.state.nodes.get(m.id); if (!n) return null;
                    const mTitle = titleOf(props.state, n);
                    return <button key={m.id} onClick={() => isBook(n) || isImageFile(n) || isTextBook(n) ? props.read(n.id, mTitle) : props.onShow(n.id)}>
                      <small>{m.suggested ? "Possible match" : m.why} · {n.kind}</small>{mTitle} ↗
                    </button>;
                  })}
                </details>}
                <div className="acts" style={{ paddingLeft: 0 }}>
                  <button className="btn plain" onClick={() => change([{ op: "set", node: id, field: "deadlineConfirmed", value: String(due) }], "Marked still due.")}>Still due</button>
                  <button className="btn plain" onClick={() => change([{ op: "set", node: id, field: "dismissed", value: "1" }], dismissLabel === "Previous project" ? "Marked as previous project." : "Marked as not current.")}>{dismissLabel}</button>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </aside>
  );
}
