import {autoEnabled,enableAuto,useWritingStatus} from "./autoInk.ts";
import { useState } from "react";
import type { State } from "../kernel/log.ts";
import { titleOf } from "../kernel/find.ts";
import { slug } from "../kernel/sort.ts";
import { HOME, notebookId, notebookParent, workspaceOps, boardPaper, papers, type Paper } from "./agent.ts";
import { commit, settings } from "./store.ts";
import { world } from "./world.ts";

const fields = { check: "Checkbox", count: "Counter", text: "Text field" };
type Part = { kind: keyof typeof fields; label: string };
const blank = (): Part => ({ kind: "check", label: "" });

function PaperPicker({ value, change }: { value: Paper; change(p: Paper): void }) {
  return <div className="papers">{(Object.keys(papers) as Paper[]).map(p =>
    <button type="button" key={p} aria-pressed={value === p} onClick={() => change(p)}>
      <span className={"dots paper-" + p} />{papers[p]}
    </button>)}</div>;
}

export function Tools({ state, board, close, calculator, open, account, indexInk }: {
  indexInk?:()=>void;
  state: State; board: string; account(): void; close(): void; calculator(): void; open(id: string, onBoard?:boolean): void;
}) {
  const nb = state.nodes.get(board)?.meta.notebook;
  const target = nb || board;
  const status=useWritingStatus(nb||'');
  const [auto,setAuto]=useState(()=>!!nb&&autoEnabled(nb));
  const current = boardPaper(state,board);
  const [mode, setMode] = useState<"library" | "notebook" | "board" | "widget">("library");
  const [name, setName] = useState("");
  const [paper, setPaper] = useState<Paper>("lined");
  const [parts, setParts] = useState<Part[]>([blank()]);
  const title = name.trim();
  const id = mode === "notebook" ? notebookId(title) : mode + ":" + slug(title);
  const duplicate = state.nodes.has(id) || id === HOME;
  const ready = !!slug(title) && !duplicate && (mode !== "widget" || parts.every(p => p.label.trim()));
  const saved = [...state.nodes.values()].filter(n => (n.kind === "board" && !n.meta.notebook && n.id !== HOME) || ["notebook", "widget", "template", "sticker"].includes(n.kind));
  const create = (onBoard=false) => {
    if (!ready) return;
    if (mode === "board") {
      const parent = notebookParent(state, board);
      commit('user',workspaceOps('board',id,title,paper,world));
      if(onBoard){open(parent===board?id:parent,parent===board);return;}
      open(id, false);
      return;
    }
    if (mode === "notebook") {
      commit('user',workspaceOps(mode,id,title,paper));
    } else {
      commit("user", [{ op: "add", node: { id, kind: "widget", title, text: "", meta: { parts: JSON.stringify(parts) } } },
        { op: "tag", node: id, tag: "kind/widget" }]);
    }
    open(id,onBoard);
  };
  const update = (i: number, patch: Partial<Part>) => setParts(parts.map((p,j) => i === j ? { ...p, ...patch } : p));
  return <div className="sheet" onClick={close} onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <div className="box tools" role="dialog" aria-label="Tools" onClick={e => e.stopPropagation()}>
      <div className="row spread"><h2>{mode === "library" ? "Tools & notebooks" : mode === "notebook" ? "New notebook" : mode === "board" ? "New board" : "Create an entity"}</h2>
        <button className="btn plain" autoFocus onClick={close}>Close</button></div>
      {mode === "library" ? <>
        <div className="row tool-actions">
          <button className="btn go" onClick={() => {setPaper("lined"); setMode("notebook");}}>New notebook</button>
          <button className="btn" onClick={calculator}>Calculator</button>
          <button className="btn" onClick={() => {setPaper("dots"); setMode("board");}}>New board</button>
          <button className="btn" onClick={() => setMode("widget")}>Create entity</button>
        </div>
        {indexInk&&<button className="btn index-writing" onClick={indexInk}>Index handwriting</button>}
        {nb&&indexInk&&<section className="auto-writing">
          <label className="row"><input type="checkbox" checked={auto} disabled={!auto&&(!settings().key||!settings().model)} onChange={e=>{enableAuto(nb,e.target.checked);setAuto(e.target.checked);}}/> Auto-index this notebook</label>
          <div className="hint">{!settings().key||!settings().model?'Set up an AI provider first. ':''}After 15 seconds without edits, sends all freehand strokes on the edited page to your AI provider. May cost money. Saves searchable text automatically. Only on this device while the app is open.</div>
          {status&&<div role="status">{status}</div>}
        </section>}
        <div className="label">Paper · {nb ? "Entire notebook" : "Current board"}</div>
        <PaperPicker value={current} change={value => commit("user", [{ op: "set", node: target, field: "paper", value }])} />
        <div className="row spread"><div className="label">Library</div><button className="btn plain" onClick={account}>Account & backup →</button></div>
        <button className="library-item" onClick={() => open(HOME)}>Home board <span>→</span></button>
        {saved.map(n => <button className="library-item" key={n.id} onClick={() => open(n.id)}>{titleOf(state,n)}<span>{n.kind === "widget" ? "Tool" : n.kind} →</span></button>)}
        {!saved.length && <p className="hint">Your notebooks and custom tools will appear here. Create an entity to combine checkboxes, counters and text fields.</p>}
      </> : <form onSubmit={e => { e.preventDefault(); create(); }}>
        <label>Name<input autoFocus className="field" value={name} maxLength={60} placeholder={mode === "notebook" ? "Chemistry" : mode === "board" ? "Exam week" : "Study tracker"} onChange={e => setName(e.target.value)} /></label>
        {duplicate && <p role="alert">That name is taken. Choose another or open it from the library.</p>}
        {title && !slug(title) && <p role="alert">Include a letter A–Z or a number in the name.</p>}
        {mode !== "widget" && <p className="hint">{mode === "board" ? "Draw in the center to enter this board. Hold at the edge to return." : "A notebook on your board. Turn past the last page for a fresh sheet."}</p>}
        {mode !== "widget" ? <PaperPicker value={paper} change={setPaper} /> : <>
          <p>Build your own tool. Give each field a label. Your entries are saved automatically.</p>
          {parts.map((part,i) => <div className="row part" key={i}>
            <select className="field" aria-label="Field type" value={part.kind} onChange={e => update(i,{kind:e.target.value as Part["kind"]})}>
              {Object.entries(fields).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <input className="field" aria-label="Field label" maxLength={60} value={part.label} placeholder={{check:"Review notes", count:"Pages read", text:"Next topic"}[part.kind]} onChange={e => update(i,{label:e.target.value})} />
            <button type="button" className="btn plain" disabled={parts.length === 1} aria-label="Remove field" onClick={() => setParts(parts.filter((_,j) => j !== i))}>×</button>
          </div>)}
          <button type="button" className="btn" disabled={parts.length >= 30} onClick={() => setParts([...parts,blank()])}>+ Field</button>
        </>}
        <div className="row spread tool-actions"><button type="button" className="btn plain" onClick={() => setMode("library")}>Back</button>
          {((mode === "notebook" && !nb) || mode === "board") && <button type="button" className="btn" disabled={!ready} onClick={() => create(true)}>Create on board</button>}
          <button className="btn go" disabled={!ready}>{mode==='notebook' && !nb ? 'Open full page' : 'Create & open'}</button></div>
      </form>}
    </div>
  </div>;
}

/** User-built tools contain data only. No generated code or network is needed. */
export function CustomTool({ id, state, close }: { id: string; state: State; close(): void }) {
  const node = state.nodes.get(id)!;
  let parts: Part[] = [];
  try {
    const saved = JSON.parse(node.meta.parts);
    if (Array.isArray(saved)) parts = saved.filter(p => p && typeof p.label === "string" && Object.hasOwn(fields,p.kind));
  } catch { /* keep the panel closable for an unreadable imported definition */ }
  return <aside className="panel widget custom-tool">
    <div className="row spread"><h2>{titleOf(state,node)}</h2><button className="btn plain" onClick={close}>Close</button></div>
    {!parts.length && <p>Could not read this tool’s fields.</p>}
    {parts.map(({kind,label},i) => {
      const field = "part:" + i;
      const value = state.fields.get(id)?.get(field) ?? "";
      const set = (value:string) => commit("user", [{ op:"set", node:id, field, value }]);
      if (kind === "check") return <label className="row" key={i}><input type="checkbox" checked={value === "1"} onChange={e => set(e.target.checked ? "1" : "")} />{label}</label>;
      if (kind === "text") return <label key={i}>{label}<input className="field" value={value} onChange={e => set(e.target.value)} /></label>;
      return <div className="row spread" key={i}>{label}<span className="row"><button className="btn" aria-label={"Decrease " + label} onClick={() => set(String(Number(value)-1))}>−</button><output>{Number(value)}</output><button className="btn" aria-label={"Increase " + label} onClick={() => set(String(Number(value)+1))}>+</button></span></div>;
    })}
  </aside>;
}
