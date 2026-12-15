import {AIUsage,StorageHealth} from "./Safekeeping.tsx";
import {deadlineChanges,type DeadlineHint,type Material} from "../kernel/assignments.ts";
import { useEffect, useRef, useState } from "react";
import { pair, untagOp, type Op, type State } from "../kernel/log.ts";
import { reminders, snooze, type Bucket } from "../kernel/rules.ts";
import { readSuggestion, acceptOps, reminderOps, type Suggestion } from "./agent.ts";
import { isBook, isTextBook, isImageFile } from "./pages.ts";
import { slug } from "../kernel/sort.ts";
import { day, titleOf, aboutOf } from "../kernel/find.ts";
import { describe, userFiled } from "./world.ts";
import { semanticEnabled, enableSemantic, commit, getBlob, exportDatabase, now, settings, saveSettings, mergeIn, request, keyCheck, tried } from "./store.ts";
import { complete, modelFor, modelList, radiusProblem, PRESETS, thinkingLabels, thinkingLevels, type Settings, type Tier } from "./providers.ts";
import { when } from "./cards.ts";
import { request as providerRequest } from "./gate.ts";
import { ConnectGoogle, HandIn } from "./Google.tsx";
import { useGoogle, signedIn } from "./sources/google.ts";
import { checklist, keySig, type Line, type Mark } from "./setup.ts";

const tagName = (t: string) => t.toLowerCase().trim().replace(/^#/, "").split("/").map(slug).filter(Boolean).join("/");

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
  const r = dueNow(props.state);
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
      {!props.hints.length && !changes.length && !adding && total === 0 && sugg.length === 0 && <p className="empty">Nothing due. Add a reminder here or connect your school account in Settings.</p>}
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
    </aside>
  );
}

/** Where setup stands now, read from the device: the settings, the provider's last answer, Google's last sync. */
export function setupNow(s: Settings = settings(), google: { state: "off" | "out" | "syncing" | "ok" | "trouble"; problems: string[] } = { state: "off", problems: [] }): Line[] {
  const touch = navigator.maxTouchPoints > 1 && /iPad|iPhone|Macintosh/.test(navigator.userAgent);
  const home = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  let things = 0;
  for (const n of now().state.nodes.values()) if (n.kind === 'file' || n.kind === 'scan' || n.kind === 'notebook' || (n.kind === 'board' && !n.meta.notebook && n.id!=='board:home')) things++;
  return checklist({ s, key: keyCheck(), google, signedIn: signedIn(), things, ios: touch, home });
}
const GLYPH: Record<Mark, string> = { done: "✓", todo: "○", trouble: "!", skipped: "–" };
const SAID: Record<Mark, string> = { done: "done", todo: "not yet", trouble: "needs a look", skipped: "skipped" };

// Shared connection controls: the guided flow renders only its current step.
export function useConnections() {
  const [s, setS] = useState<Settings>(settings());
  const [notes, setNotes] = useState<Partial<Record<Tier,string>>>({});
  const [models,setModels] = useState<string[]>([]);
  const [catalogNote,setCatalogNote] = useState("");
  const revision = useRef(0);
  const g = useGoogle();
  const lines = setupNow(s, g);
  const up = (patch: Partial<Settings>) => {
    if ("key" in patch || "baseUrl" in patch || "provider" in patch) { patch.autoFileAI=false;patch.scanAI=false;revision.current++; setModels([]); setCatalogNote(""); }
    if (Object.keys(patch).some(k=>["key","baseUrl","provider","model","thinking","fastModel","fastThinking"].includes(k))) setNotes({});
    const next = { ...settings(), ...patch }; saveSettings(next); setS(next);return next;
  };
  const loadModels = async (config = s, save?: Partial<Settings>) => {
    const id = ++revision.current;
    setCatalogNote("Loading…");
    try {
      // A new provider is still a draft: only request its catalog. Never
      // replace an existing configuration when the provider rejects a key.
      const list = await modelList(config, save ? (url,init)=>providerRequest(new URL(config.baseUrl).host,url,init) : request);
      if (revision.current !== id) return;
      if(save)up(save);
      setModels(list); setCatalogNote(''); return list;
    } catch (e) {
      if (revision.current !== id) return;
      if(config.provider==='radius'){
        const known=e instanceof Error && /^(Radius |Key not accepted)/.test(e.message);
        setCatalogNote(known?e.message:'Couldn’t reach Radius. Check your connection and try again.');return;
      }
      if(e instanceof Error && e.message==='Key refused') {
        setCatalogNote('Key not accepted. Check the provider and paste the key again.');
        return;
      }
      setCatalogNote('No model list available. Enter the model name yourself and test it.');
    }
  };
  const test = async (tier: Tier = "strong") => {
    const config = modelFor(s,tier);
    const note = (value:string) => {
      if (keySig(config) === keySig(modelFor(settings(),tier))) setNotes(old => ({...old,[tier]:value}));
    };
    note("Asking…");
    try {
      const r = await tried(s, complete({ tier, system: "Reply with the single word: ready", tools: [], messages: [{ role: "user", text: "ready?" }], maxTokens: s.provider==="radius" ? 1024 : 20 }, s, request).then(reply=>{
        if(!reply.text.trim())throw Error(s.provider==='radius'?'Radius returned no text. Try another model or use Model default for thinking.':'No text returned. Check model support.');
        return reply;
      }),tier);
      note(r.text ? "Reply: " + r.text.slice(0,60) : "No text returned. Check model support.");
    } catch (e) {
      const msg=e instanceof Error ? e.message : String(e);
      if(s.provider!=='radius')note(msg);
      else if(/^The AI provider answered \d+: /.test(msg))note(msg.replace(/^The AI provider answered \d+: /,''));
      else if(msg.startsWith('The AI provider failed:')){
        if(/billing|insufficient (credit|balance)|payment required|\b402\b/i.test(msg))note(radiusProblem(402));
        else if(/rate limit|\b429\b/i.test(msg))note(radiusProblem(429));
        else if(/forbidden|permission denied|\b403\b/i.test(msg))note(radiusProblem(403));
        else note('Radius could not run this model. Try another from the list or check your Radius account.');
      }
      else if(/^(Daily AI limit|AI requests disabled|Could not check the daily|Radius returned no text|Radius stopped before)/.test(msg))note(msg);
      else if(e instanceof TypeError || (e instanceof Error && e.name==='TimeoutError'))note('Couldn’t reach Radius. Check your connection and retry.');
      else note('Radius could not finish this request. Reload the available models and test another one.');
    }
  };
  const modelRow = (tier: Tier) => {
    const fast = tier === "fast", label = fast ? "Fast" : "Strong";
    const value = fast ? s.fastModel || "" : s.model;
    const change = (model:string) => up(fast ? { fastModel:model.trim() } : { model:model.trim() });
    const check = keyCheck(tier);
    const tested = check && check.sig === keySig(modelFor(s,tier)) && value;
    return <section className="model-row">
      <div className="row spread"><b>{label} model</b>
        <button className="btn" disabled={!s.key || !value || notes[tier] === "Asking…"} onClick={()=>void test(tier)}>Test {label}</button>
      </div>
      <div className="hint">{fast ? "Bulk filing, reminder suggestions and reading scans. Leave blank to use Strong." : "Your requests, handwriting, follow-ups and creating entities."}</div>
      {models.length > 0 && <select className="field" aria-label={label + " choices"} value={models.includes(value) ? value : ""} onChange={e=>{if(e.target.value) change(e.target.value);}}>
        <option value="">Choose a model…</option>{models.map(id=><option value={id} key={id}>{id}</option>)}
      </select>}
      <input className="field" aria-label={label + " model"} value={value} onChange={e=>change(e.target.value)} placeholder={fast ? "Same as Strong" : "Enter a model ID"} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {(!fast || value) && <label className="effort"><span>Thinking level</span>
        <select className="field" aria-label={fast ? "Fast thinking level" : "Thinking level"} value={(fast ? s.fastThinking : s.thinking) ?? ""} onChange={e=>{
          const thinking = (e.target.value || undefined) as Settings["thinking"];
          up(fast ? {fastThinking:thinking} : {thinking});
        }}>
          <option value="">Model default</option>
          {thinkingLevels(s.provider).map(level => <option key={level} value={level}>{thinkingLabels[level]}</option>)}
        </select></label>}
      <div role="status" className="hint">{notes[tier] || (tested ? check.ok ? "Connected" : check.note : "")}</div>
    </section>;
  };
  const providerFields = <>
        <div className="hint" data-part="key">Your key is stored on this device and sent only to the provider you choose.</div>
        <label><span className="label">AI provider</span>
          <select className="field" value={s.provider} onChange={(e) => { const p = e.target.value as Settings["provider"]; up({ provider: p, key:"", thinking: undefined, fastModel: undefined, fastThinking: undefined, baseUrl: PRESETS[p].baseUrl, model: PRESETS[p].model }); }}>
            {Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select></label>
        <label><span className="label">API key</span><input className="field" type="password" value={s.key} onChange={(e) => up({ key: e.target.value.trim() })} placeholder="paste your key" autoComplete="off" /></label>
        <label><span className="label">Address</span><input className="field" value={s.baseUrl} onChange={(e) => up({ baseUrl: e.target.value.trim() })} autoCapitalize="none" /></label>
        <div className="row model-actions">
          <button className="btn" disabled={!s.key || !s.baseUrl || catalogNote === "Loading…"} onClick={()=>void loadModels()}>Load models</button>
          {s.provider === "radius" && models.includes("claude-sonnet-5-5") && models.includes("claude-haiku-5-5") && <button className="btn" onClick={()=>up({model:"claude-sonnet-5-5",fastModel:"claude-haiku-5-5",thinking:undefined,fastThinking:undefined})}>Use Sonnet + Haiku</button>}
        </div>
        {catalogNote && <div role="status" className="hint">{catalogNote}</div>}
  </>;
  const googleFields = <ConnectGoogle s={s} up={up} />;
  return {s, up, lines, modelRow, test, providerFields, googleFields, models, loadModels, catalogNote, notes};
}

export function SettingsSheet(props: { updates: ReturnType<typeof import('./updates.ts').useUpdates>; onAccount(): void; onClose(): void }) {
  const {s, up, lines, modelRow, test, providerFields, googleFields} = useConnections();
  const box = useRef<HTMLDivElement>(null);
  const [dataNote, setDataNote] = useState("");
  let accepted = 0, rejected = 0;
  for (const f of now().state.fields.values()) for (const [key,value] of f) {
    if (key.startsWith("review:")) { if (value === "kept") accepted++; else rejected++; }
  }
  const go = (l: Line) => {
    if (l.act === "try") void test();
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-part="${l.to}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const save = async (database = false) => {
    let blob:Blob;
    try {blob=database ? await exportDatabase() : new Blob([JSON.stringify([...now().log.values()])], { type: "application/json" });}
    catch(e){setDataNote(e instanceof Error?e.message:'Could not export the database.');return;}
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "moreganize-" + new Date().toISOString().slice(0, 10) + (database ? ".db" : ".json"); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  const open = async (file?: File) => {
    if (!file) return;
    try { const n = mergeIn(JSON.parse(await file.text())); setDataNote(`Merged: ${n} new events.`); } catch { setDataNote("That file is not a moreganize copy."); }
  };
  return (
    <div className="sheet" onClick={props.onClose}>
      <div className="box" ref={box} onClick={(e) => e.stopPropagation()}>
        <div className="row spread"><h2>Settings</h2><button className="btn plain" onClick={props.onClose}>Close</button></div>
        <button className="btn" onClick={props.onAccount}>Account & backup</button>
        <div className="update-check">
          <button className="btn" disabled={props.updates.saving} onClick={props.updates.ready ? props.updates.refresh : props.updates.check}>{props.updates.ready?'Refresh to update':'Check for updates'}</button>
          <span role="status">{props.updates.message}</span>
        </div>
        <section className="setup" aria-label="Connection status">
          <div className="label">Connections</div>
          {lines.filter(l=>l.id==='key'||l.id==='google').map((l) => (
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
        {providerFields}
        {modelRow("strong")}
        {modelRow("fast")}
        <p className="hint">Both use the provider and key above. Higher thinking levels can cost more. Choose Model default if unsupported. The Ask bar can switch to Fast for one request.</p>
        <AIUsage s={s} up={up}/>
        <div data-part="google"><h3>Automatically organize Gmail and Google Classroom</h3><p className="hint">Connect Google below to import messages and schoolwork. Moreganize checks every five minutes while open, files items by subject and links related work. Originals stay in Google. Choose Not connected to stop imports on this device.</p>{googleFields}</div>
        <label className="row"><input type="checkbox" checked={semanticEnabled()} onChange={e=>enableSemantic(e.target.checked)} /> Find related items by meaning</label>
        <div className="hint">MiniLM runs on this device. It suggests links, not tags. Turning it off clears its local index. {({pending:"Indexing…",ready:"Ready.",idle:"",off:"Off.",unavailable:"Model unavailable. Word matching is still on."})[now().neural]}</div>
        {accepted + rejected > 0 && <div className="hint">Filing feedback · {accepted} kept, {rejected} rejected ({Math.round(100*accepted/(accepted+rejected))}% kept among reviewed tags only).</div>}
        <StorageHealth/>
        <label><span className="label">Your data · {now().state.nodes.size} things, {now().log.size} events</span></label>
        <div className="hint">JSON copies contain changes, not files. The database includes files but cannot be merged here.</div>
        <div className="row" style={{ marginTop: 6, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => void save()}>Save a copy</button>
          <button className="btn" onClick={() => void save(true).catch(() => setDataNote("Could not save the database."))}>Save Alabaster (.db)</button>
          <label className="btn" style={{ margin: 0 }}>Merge a copy<input type="file" accept="application/json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} /></label>
        </div>
        <div role="status" className="hint">{dataNote}</div>
        <a className="btn plain" href="?reset=1">Reset Moreganize…</a>

      </div>
    </div>
  );
}
