import {dailyLimit,usedToday} from './limits.ts';
import {visualQuery} from '../kernel/visual.ts';
import {searchVisual} from './visualSearch.ts';
import {IndexInk,type InkClip} from "./IndexInk.tsx";
import {deadlineChanges,pendingHints,tomorrowAssignments} from "../kernel/assignments.ts";
import { useEffect, useRef, useState } from "react";
import { MainMenu } from "@excalidraw/excalidraw";
import { find, titleOf, words } from "../kernel/find.ts";
import { ask, type Turn, boardTitle, HOME, placeNew, posField, pagesOf, coverOps, nextSheet, notebookParent, boardPaper, stampSaved } from "./agent.ts";
import { useUpdates } from './updates.ts';
import { Onboarding } from "./Onboarding.tsx";
import { Contents } from "./Contents.tsx";
import { Organizer } from "./Organizer.tsx";
import { Library } from "./Library.tsx";
import { Calculator } from "./Calculator.tsx";
import { Tools, CustomTool } from "./Tools.tsx";
import { Widget } from "./Widget.tsx";
import { HandPad, isTextField, typeInto, nameOf } from "./HandPad.tsx";
import { Board, Graph, type BoardHandle, type Picked } from "./Board.tsx";
import { Detail, Due, SettingsSheet, dueNow, suggestions } from "./Panels.tsx";
import { BookReader, PageHits, type Location } from "./BookReader.tsx";
import { searchBooks } from "./books.ts";
import { pageNumber, type Hit } from "./pages.ts";
import { Scanner } from "./Scanner.tsx";
import type { Tier } from "./providers.ts";
import { useFlip } from "./useFlip.ts";
import { useViewport } from "./viewport.ts";
import { useAccount } from "./Account.tsx";
import { GoogleStatus } from "./Google.tsx";
import { commit, useStore, settings, field, now, useSaveWarning } from "./store.ts";
import { world, bringFile, setUi } from "./world.ts";

type Status = { text: string; hits?: Hit[]; matches?: string[]; batch?: string; error?: boolean };

const icons = {
  Organize: "M3 5l2 2 4-4M12 5h9M3 12l2 2 4-4M12 12h9M3 19l2 2 4-4M12 19h9",
  Setup: "M4 5h16v15H4zM9 3h6v4H9zM8 13l3 3 5-6",
  Settings: "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4v4h4V4zM14 10v4h4v-4zM6 16v4h4v-4z",
  Account: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21c0-8 16-8 16 0",
  "Just draw": "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M9 15l6-6",
  Scan: "M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4M2 12h20",
  Add: "M12 4v16M4 12h16",
  Graph: "M10 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M3 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 16l5-8m2 0 5 8M7 18h10",
  Due: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  Library: "M3 4h4v16H3zM8 4h4v16H8zM14 5l4-1 4 15-4 1zM3 8h9",
  Tools: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17h6m-3-3v6",
};
function Action({ name, label }: { name: keyof typeof icons; label?:string }) {
  return <><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg><span className="action-name">{label??name}</span></>;
}

export function App() {
  const { state, index, associations, neural } = useStore();
  const saveWarning=useSaveWarning();
  const updates=useUpdates(()=>{handle.current?.flush();deskHandle.current?.flush();});

  const nextGroup = associations && [...associations.questions.values()].flat().filter(g=>g.ids.length>1).sort((a,b)=>b.ids.length-a.ids.length)[0];
  const board = field(state, "app", "board") || HOME;
  const [mode, setMode] = useState<"board" | "graph">("board");
  const [drawing, setDrawing] = useState(false);
  useEffect(() => {
    if (!drawing) return;
    const exit = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); setDrawing(false); }
    };
    window.addEventListener("keydown", exit, true);
    return () => window.removeEventListener("keydown", exit, true);
  }, [drawing]);
  const [picked, setPicked] = useState<Picked>({ ink: [] });
  const [book, setBook] = useState<Location | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [due, setDue] = useState(false);
  const [setupLink,setSetupLink] = useState(()=>new URLSearchParams(location.search).get('setup'));
  const [guide, setGuide] = useState(() => ['sync','all','ai'].includes(setupLink??'') || localStorage.getItem("mg.setup.seen")!=="2");
  useEffect(() => {
    if (!setupLink) return;
    const url = new URL(location.href);
    url.searchParams.delete('setup');
    history.replaceState(history.state, '', url);
  }, [setupLink]);
  const [sheet, setSheet] = useState(false);
  const account = useAccount(guide);
  const closeSheet = () => setSheet(false);
  const [scanning, setScanning] = useState(false);
  const [tier,setTier] = useState<Tier>("strong");
  const [text, setText] = useState("");
  const visual=useRef<AbortController|null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [hushed, setHushed] = useState("");
  const [organizing,setOrganizing]=useState(false);
  useEffect(()=>{
    const shortcut=(e:KeyboardEvent)=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('.sheet,.scanner,.book-reader')&&!(e.target instanceof HTMLElement&&e.target.closest('input,textarea,[contenteditable=true]'))){
        e.preventDefault();e.stopPropagation();setOrganizing(true);
      }
    };
    window.addEventListener('keydown',shortcut,true);return ()=>window.removeEventListener('keydown',shortcut,true);
  },[]);
  const [libraryOpen,setLibraryOpen] = useState(false);
  const [tools, setTools] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [widget, setWidget] = useState<string | null>(null);
  // Ask is a native Scribble target. The optional transcription pad is for other fields only.
  const [penField, setPenField] = useState<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const askBox = useRef<HTMLInputElement>(null);
  const [pencilRequest, setPencilRequest] = useState(false);
  useEffect(() => {
    let lastPen = false;
    const down = (e: PointerEvent) => {
      lastPen = e.pointerType === "pen";
      // Never cancel a Pencil event on the input: Safari owns the strokes and caret.
      setPencilRequest(lastPen && e.target === askBox.current);
      if (e.target === askBox.current) setPenField(null);
    };
    const openPad = (target: EventTarget | null) => {
      if (target !== askBox.current && isTextField(target)) setPenField(target);
    };
    const up = (e: PointerEvent) => { if (e.pointerType === "pen") openPad(e.target); };
    const focus = (e: FocusEvent) => {
      if (e.target === askBox.current) setPenField(null);
      else if (lastPen) openPad(e.target);
    };
    document.addEventListener("pointerdown", down, true); document.addEventListener("pointerup", up, true); document.addEventListener("focusin", focus);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointerup", up, true); document.removeEventListener("focusin", focus); };
  }, []);
  const [chosen, setChosen] = useState<File[] | null>(null); // files picked with + Add, waiting for "what is it?"
  const [about, setAbout] = useState("");
  // what the agent can bring up
  useEffect(() => setUi((what, id) => {
    setDrawing(false);
    if (what === "calculator") setCalcOpen(true);
    else if (what === "due") setDue(true);
    else if (what === "graph") setMode("graph");
    else if (what === "scan") setScanning(true);
    else if (what === "settings") setSheet(true);
    else if (what === "detail" && id) setOpen(id);
    else if (what === "widget" && id) setWidget(id);
  }), []);
  const { app, toolbar, narrow } = useViewport();
  const turns = useRef<Turn[]>([]); // the last few exchanges, so a follow-up can say "them"
  const handle = useRef<BoardHandle | null>(null);
  const [clip,setClip]=useState<InkClip|null>(null);
  const pendingWriting=useRef<{board:string;ids:string[]}|null>(null);
  const jumpWriting=(id:string)=>{
    try {
      const [target,ids]=JSON.parse(state.fields.get(id)?.get('inkSource')||'[]');
      if((target!==HOME&&state.nodes.get(target)?.kind!=='board')||!Array.isArray(ids))throw Error();
      const remaining=ids.filter(k=>typeof k==='string'&&state.fields.get(target)?.get('ink:'+k));
      if(!remaining.length)throw Error();
      const notebook=state.nodes.get(target)?.meta.notebook;
      setOpen(null);setDue(false);setPicked({ink:[]});
      if(mode==='board'&&board===target)handle.current?.focus(remaining,true);
      else {
        pendingWriting.current={board:target,ids:remaining};setMode('board');
        commit('user',[{op:'set',node:'app',field:'board',value:target},...(notebook?[{op:'set' as const,node:notebook,field:'at',value:target}]:[])]);
      }
      setStatus(remaining.length<ids.length?{text:'Some strokes are missing. Showing the remaining writing.'}:null);
    } catch {setStatus({text:'The original strokes are unavailable. The saved text is still in Library.'});}
  };
  const indexInk=async()=>{
    setTools(false);
    const h=handle.current;if(!h)return;
    const ids=h.writing(picked.ink);
    try {
      if(!ids.length)throw Error();
      const image=await h.inkImage(ids);if(!image)throw Error();
      setClip({board,ids,image,name:boardTitle(state,board)+(writing?' · Page '+(pageAt+1):'')});
    } catch {setStatus({text:'Select some handwritten strokes, or draw on this page first.'});}
  };
  const files = useRef<HTMLInputElement>(null);

  // The agent may restyle the app: theme variables are stored like everything else.
  useEffect(() => {
    const root = document.documentElement.style;
    const seen: string[] = [];
    for (const [k, v] of state.fields.get("app") ?? []) if (k.startsWith("theme:") && v) { root.setProperty(k.slice(6), v); seen.push(k.slice(6)); }
    return () => { for (const k of seen) root.removeProperty(k); };
  }, [state]);

  useEffect(() => { if (picked.node) setOpen(picked.node); }, [picked.node]);

  const focusCards = (ids: string[]) => {
    setMode("board");
    requestAnimationFrame(() => handle.current?.focus(ids));
  };
  const showOnBoard = (id: string) => {
    const ops = placeNew(world, [id]);
    if (ops.length) commit("user", ops);
    if (innerWidth < 740) setDue(false);
    setOpen(id);
    focusCards([id]);
  };

  const submit = async (useInk: boolean) => {
    const q = text.trim();
    if (busy || (!q && !useInk)) return;
    setBusy(true); setStatus(null);
    let hits: Hit[] = [];
    try {
      const tag = !useInk && /^#[\w/-]+$/.test(q) ? q.slice(1).toLowerCase() : "";
      const clues=!tag&&!useInk&&visualQuery(q);
      if(clues){
        askBox.current?.blur();
        const controller=new AbortController();visual.current=controller;
        const progress=(n:number,hits:Hit[])=>setStatus({text:`Checking pages on this device · ${n} checked`,hits});
        progress(0,[]);
        const results=await searchVisual(state,clues,controller.signal,progress);
        visual.current=null;
        const {checked,unavailable}=results;
        hits=results.hits;
        const note=controller.signal.aborted?'Stopped':hits.length?'Possible visual matches':'No visual matches';
        setStatus({hits,text:`${note} · ${checked} pages checked${unavailable?` · ${unavailable} unavailable`:''}.`});
        if(hits.length&&!controller.signal.aborted)setText(value=>value.trim()===q?'':value);
        return;
      }
      const pages = !useInk && q && !tag ? await searchBooks(state,q) : {hits:[],unavailable:0,pending:0,count:0};
      hits = pages.hits;
      const missing = pages.unavailable ? ` ${pages.unavailable} PDF(s) unavailable.` : "";
      const pending = pages.pending ? " Open the PDF to read remaining scanned pages." : "";
      const byPage = pageNumber(q) || /\b(?:what|which) page|\b(?:in|inside) (?:my |the )?(?:pdf|textbook)\b/i.test(q);
      if (pages.count && byPage) {
        const message = hits.length ? "Matching PDF pages · tap to open" : "No matching PDF page.";
        setStatus({text:message + missing + pending, hits});
        setText(value => value.trim() === q ? "" : value);
        return;
      }
      const config=settings(), limit=dailyLimit(config);
      const capped=!tag && config.key && limit>0 && (await usedToday().catch(()=>limit))>=limit;
      if (tag || !config.key || !limit || capped) {
        // A standalone tag always searches locally.
        if (useInk) throw new Error("Reading handwriting needs an AI key: add one in Settings.");
        const cards = tag ? find(state, index, { all: [tag], limit: 6 })
          : words(q).length ? find(state, index, { words: q, limit: 6 }) : [];
        const matches = cards.map(c => c.id);
        const ops = placeNew(world, matches);
        const batch = ops.length ? crypto.randomUUID() : undefined;
        if (ops.length) commit("user", ops, batch);
        if (matches.length) focusCards(matches);
        const message = hits.length ? "Matching PDF pages · tap to open" : matches.length ? "Select a match to see details."
          : !state.nodes.size ? "No cards yet. Scan a page or use + Add to get started."
          : !tag && !words(q).length ? "Enter a word with at least two letters or a #tag."
          : "No matches. Try a shorter search or a #tag.";
        // Collapse the editing field before showing results, not between a press and release on a match.
        if (askBox.current?.value.trim() === q) askBox.current.blur();
        setStatus({ hits, matches, batch, text: (capped ? "AI limit reached or unavailable · Local search. " : "") + message + missing + pending });
      } else {
        const image = useInk ? await handle.current?.inkImage(picked.ink) : null;
        const out = await ask(world, q, image ? { data: image, mime: "image/png" } : undefined, turns.current, settings().fastModel ? tier : "strong");
        setTier("strong");
        turns.current = [...turns.current.slice(-2), { q: q || "(a handwritten request)", a: out.status, ids: out.shown }];
        setStatus({ hits, text: out.status, batch: now().log.size && [...now().log.values()].some((e) => e.batch === out.batch) ? out.batch : undefined });
        if (out.shown.length) focusCards(out.shown);
        setText(value => value.trim() === q ? "" : value);
      }
    } catch (e) { setStatus({ hits, text: e instanceof Error ? e.message : String(e), error: true }); }
    finally { visual.current=null;setBusy(false); }
  };

  const addFiles = async (list: File[] | FileList | null, what = "") => {
    if (!list?.length || busy) return;
    setBusy(true); setMode("board");
    const ids = new Set<string>(), failed: string[] = [];
    for (const file of [...list]) {
      setStatus({ text: "Adding " + file.name + "…" });
      try {
        ids.add(await bringFile(file, what, (done, total) =>
          setStatus({ text: `Indexing ${file.name} · ${done} / ${total} pages` })));
      } catch (e) {
        failed.push(file.name + ": " + (e instanceof Error ? e.message : String(e)));
      }
    }
    setBusy(false);
    if (ids.size) focusCards([...ids]);
    const summary = ids.size ? `${ids.size} ${ids.size === 1 ? "card" : "cards"} on the board.` : "";
    setStatus({ text: failed.length ? summary + " Could not add " + failed.join("; ") : summary, error: !!failed.length });
  };

  // notebooks: the page in front, its neighbours, a fresh page
  const here = state.nodes.get(board);
  const nb = here?.meta.notebook;
  const [unfolded, unfold] = useState<string>();
  const [contents, showContents] = useState(false);
  const desk = mode==='board' && !nb && unfolded && state.fields.get(unfolded)?.get(posField(board)) ? unfolded : undefined;
  const activeBook = nb || desk;
  const pages = activeBook ? pagesOf(state, activeBook) : [];
  const lastSheet = desk && state.fields.get(desk)?.get('at');
  const sheetId = desk ? (lastSheet && pages.includes(lastSheet) ? lastSheet : pages[0]) : board;
  const pageAt = pages.indexOf(sheetId);
  const deskHandle = useRef<BoardHandle|null>(null);
  useEffect(()=>{unfold(undefined);showContents(false);},[mode,board]);
  const openHere = (id:string) => {
    const snapshot = now().state;
    if (!pagesOf(snapshot,id).length) {
      const node = nextSheet(snapshot,id);
      commit('user',[{op:'add',node},{op:'set',node:id,field:'at',value:node.id}]);
    }
    setOpen(null); setPicked({ink:[]}); unfold(id);
  };
  // Full-page and on-board views use the same sheets; only full-page navigates.
  const browse = () => {
    (desk ? deskHandle : handle).current?.flush();
    showContents(true);
  };
  const parent = notebookParent(state,board);
  const writing = !!nb && mode === "board";
  const turn = (to?: string) => {
    if (!activeBook || !state.nodes.has(activeBook)) return;
    const made = to ? undefined : nextSheet(now().state,activeBook);
    const page = to || made!.id;
    setPicked({ink:[]}); setOpen(null);
    commit("user", [
      ...(made ? [{op:"add" as const,node:made}] : []),
      {op:"set",node:activeBook,field:"at",value:page},
      ...(desk ? [] : [{op:"set" as const,node:"app",field:"board",value:page}]),
    ]);
  };
  const flip = (direction: -1 | 1) => {
    if (pageAt < 0 || pageAt + direction < 0) return;
    turn(pages[pageAt + direction]);
  };
  const swipe = useFlip(flip);
  const closeNotebook = () => {
    if (!nb) return;
    setOpen(null); setPicked({ink:[]}); setDrawing(false);
    commit("user", [...coverOps(world,nb),{op:"set",node:"app",field:"board",value:parent}]);
  };
  const openNotebook = (id: string) => {
    const snapshot = now().state;
    const pages = pagesOf(snapshot,id);
    const last = snapshot.fields.get(id)?.get("at");
    const made = pages.length ? undefined : nextSheet(snapshot,id);
    const to = last && pages.includes(last) ? last : pages[0] || made!.id;
    commit("user", [...coverOps(world,id), ...(made ? [{op:"add" as const,node:made}] : []),
      {op:"set",node:id,field:"at",value:to},{op:"set",node:"app",field:"board",value:to}]);
    setOpen(null); setPicked({ink:[]}); setMode("board");
  };
  useEffect(()=>{
    if (!writing && !desk) return;
    const key = (e:KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable=true]')) return;
      if (document.querySelector('.sheet,.book-reader,.scanner,.panel,.dropdown-menu,.excalidraw-textEditorContainer textarea')) return;
      if (e.key !== 'PageUp' && e.key !== 'PageDown') return;
      e.preventDefault(); e.stopPropagation(); flip(e.key === 'PageUp' ? -1 : 1);
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  });

  // A board can stay open overnight without a single edit.
  const [, refreshTime] = useState(0);
  useEffect(() => {
    const tick = () => refreshTime(Date.now());
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const r = dueNow(state);
  const changes=deadlineChanges(state);
  const hints=pendingHints(state,associations?.hints);
  const nextDay=tomorrowAssignments(state);
  const dueCount = new Set([...nextDay,...r.overdue,...r.today,...changes.map(c=>c.id),...hints.map(h=>h.task)]).size;
  const nSugg = suggestions(state).length;
  const parts = [hints.length&&`${hints.length} to verify`, changes.length && `${changes.length} deadline update${changes.length===1?"":"s"}`, r.overdue.length && `${r.overdue.length} overdue`, r.today.length && `${r.today.length} due today`, nextDay.length&&`${nextDay.length} due tomorrow`, nSugg && `${nSugg} suggested`].filter(Boolean) as string[];
  const nudge = parts.join(" · "); // what the app says without being asked: said again only when it changes
  const nudgeKey=nudge+JSON.stringify([changes,hints,nextDay,r.overdue,r.today]);
  const boards = [...state.nodes.values()].filter((n) => n.kind === "board" && !n.meta.notebook);
  const notebooks = [...state.nodes.values()].filter((n) => n.kind === "notebook");
  const ai = settings();
  const hasKey = !!ai.key&&dailyLimit(ai)>0;
  const top = (
    <div ref={toolbar} className="top own">
      <nav className="dock setup-dock" aria-label="Settings and setup">
        <button className="btn" title="Setup guide" aria-label="Setup" onClick={() => setGuide(true)}><Action name="Setup" /></button>
        <button className="btn" title="Settings" aria-label="Settings" onClick={() => setSheet(true)}><Action name="Settings" /></button>
        <button className="btn" title={"Account · " + account.status} aria-label={account.signedOut?"Sign in":"Account"} onClick={account.open}><Action name="Account" label={account.signedOut?"Sign in":"Account"} /></button>
        <GoogleStatus />
        {mode === "board" && <hr />}
        {mode === "board" && <button className="btn draw-trigger" title="Just draw" aria-label="Just draw" onClick={() => { handle.current?.draw(); setDrawing(true); }}><Action name="Just draw" /></button>}
      </nav>
      <div className="board-heading">
      <span className="title" style={{ marginRight: 4 }}>{mode === "graph" ? "graph" : boardTitle(state, board) + (nb && field(state,board,"pageTitle") ? " · "+field(state,board,"pageTitle") : "")}</span>
      {nb && mode === "board" && (
        <span className="pager" {...swipe}>
          <button className="btn plain back-board" title={"Back to " + boardTitle(state,parent)} onClick={closeNotebook}>← Board</button>
          <button className="btn plain" aria-label="previous page" disabled={pageAt <= 0} onClick={() => flip(-1)}>‹</button>
          <span className="n" aria-live="polite">{pageAt + 1} / {pages.length}</span>
          <button className="btn plain" aria-label="next page" title={pageAt===pages.length-1?"Turn to a fresh page":"Next page"} onClick={() => flip(1)}>›</button>
          <button className="btn plain" onClick={browse}>Contents</button>
          <button className="btn plain append-page" title="Append a blank page" onClick={() => turn()}>+ Page</button>
        </span>
      )}
      </div>
      <nav className="dock tool-dock" aria-label="Board tools">
        <button className="btn organize-trigger" title="Organize · ⌘/Ctrl K" aria-label="Organize" onClick={()=>setOrganizing(true)}><Action name="Organize" /></button>
        <button className="btn library-trigger" title="Library" aria-label="Library" onClick={()=>setLibraryOpen(true)}><Action name="Library" /></button>
        <button className="btn tools-trigger" title="Tools" aria-label="Tools" onClick={() => setTools(true)}><Action name="Tools" /></button>
        <hr />
        <button className="btn" title="Scan" aria-label="Scan" onClick={() => setScanning(true)}><Action name="Scan" /></button>
        <button className="btn" title="Add files" aria-label="Add files" disabled={busy} onClick={() => files.current?.click()}><Action name="Add" /></button>
        <hr />
        <button className="btn" title="Graph" aria-label="Graph" aria-pressed={mode === "graph"} onClick={() => setMode(mode === "graph" ? "board" : "graph")}><Action name="Graph" /></button>
        <button className="btn" title="Due" aria-label="Due" aria-pressed={due} onClick={() => { if (innerWidth < 740) setOpen(null); setDue(!due); }}><Action name="Due" />{dueCount > 0 && <span className="count">{dueCount}</span>}</button>
      </nav>
    </div>
  );
  const menu = (
    <>
      {nextGroup && <MainMenu.Item onSelect={()=>setOpen(nextGroup.ids[0])}>Review #{nextGroup.tag} · {nextGroup.ids.length} items</MainMenu.Item>}
      <MainMenu.Item onSelect={() => commit("user", [{ op: "set", node: "app", field: "board", value: HOME }])}>Board: home</MainMenu.Item>
      {boards.map((b) => <MainMenu.Item key={b.id} onSelect={() => commit("user", [{ op: "set", node: "app", field: "board", value: b.id }])}>Board: {b.title}</MainMenu.Item>)}
      {notebooks.map((n) => <MainMenu.Item key={n.id} onSelect={() => openNotebook(n.id)}>Notebook: {titleOf(state, n)}</MainMenu.Item>)}
      <MainMenu.Separator />
      <MainMenu.Item onSelect={() => setTools(true)}>Tools & notebooks</MainMenu.Item>
      <MainMenu.Item onSelect={() => setCalcOpen(true)}>Calculator</MainMenu.Item>
      {[...state.nodes.values()].filter((n) => n.kind === "widget").map((n) => <MainMenu.Item key={n.id} onSelect={() => setWidget(n.id)}>{titleOf(state, n)}</MainMenu.Item>)}
      <MainMenu.Item onSelect={account.open}>Account · {account.status}</MainMenu.Item>
      <MainMenu.Item onSelect={() => setGuide(true)}>Setup guide</MainMenu.Item>
      <MainMenu.Item onSelect={() => setSheet(true)}>Settings</MainMenu.Item>
    </>
  );

  return (
    <div ref={app} className={"app" + (picked.node ? " card-picked" : "") + (narrow ? " narrow" : "") + " tworow" + (writing ? " notebook" : "") + (drawing ? " drawing-only" : "")} onDragOver={(e) => e.preventDefault()} onDropCapture={(e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); e.stopPropagation();
      if (chosen) setChosen([...chosen, ...e.dataTransfer.files]);
      else if (busy) { setChosen([...e.dataTransfer.files]); setAbout(""); }
      else void addFiles(e.dataTransfer.files);
    }}>
      <div className="stage">
        {mode === "board"
          ? <Board unfolded={desk} inline={openHere} key={board} board={board} state={state} openNotebook={openNotebook} onPick={setPicked} handle={(h) => { handle.current = h;
            const jump=pendingWriting.current;
            if(jump?.board===board){pendingWriting.current=null;h.focus(jump.ids,true);}
          }} menu={menu} paper={boardPaper(state,board)} />
          : <Graph key={neural === "ready" ? "semantic" : associations ? "reviewed" : "pending"} state={state} onPick={setOpen} />}
        {desk && sheetId && <section className="desk-book" aria-label="Open notebook on board">
          <header>
            <strong>{boardTitle(state,sheetId)}{field(state,sheetId,'pageTitle') ? ' · '+field(state,sheetId,'pageTitle') : ''}</strong>
            <button onClick={browse}>Contents</button>
            <button aria-label="Previous sheet" disabled={pageAt<=0} onClick={()=>flip(-1)}>‹</button>
            <span>{pageAt+1} / {pages.length}</span>
            <button aria-label="Next sheet" onClick={()=>flip(1)}>›</button>
            <button onClick={()=>openNotebook(desk)} aria-label="Expand notebook" title="Full page">⤢</button>
            <button onClick={()=>unfold(undefined)} aria-label="Close notebook">×</button>
          </header>
          <Board embedded key={sheetId} board={sheetId} state={state} openNotebook={openNotebook}
            onPick={p=>{if(p.node)setOpen(p.node);}} handle={h=>{deskHandle.current=h;}} menu={null} paper={boardPaper(state,sheetId)} />
        </section>}
        {writing && <>
          <button className="leaf-edge previous" aria-label="Turn back" disabled={pageAt<=0} onClick={()=>flip(-1)} {...swipe} />
          <button className="leaf-edge forward" aria-label="Turn forward" onClick={()=>flip(1)} {...swipe} />
        </>}
      </div>
      {top}
      {updates.ready && !updates.later && !saveWarning && !sheet && !guide && !busy && !chosen && !account.panel && !scanning && !drawing && !text && !open && !organizing && !libraryOpen && !tools &&
        <aside className="update-bar"><span role="status">{updates.message}</span>
          <button className="btn" disabled={updates.saving} onClick={updates.refresh}>Refresh</button>
          <button className="btn plain" onClick={updates.postpone}>Later</button>
        </aside>}
      {saveWarning&&<div className="unsaved-banner" role="alert">Not saved yet. Keep this tab open and free up storage. Retrying automatically.</div>}
      {contents && activeBook && sheetId && <Contents state={state} nb={activeBook} board={sheetId} turn={turn}
        pinned={id=>(desk ? deskHandle : handle).current?.focus([id])} close={()=>showContents(false)} />}
      {drawing && <button className="btn show-controls" aria-label="Show controls" onClick={() => setDrawing(false)}><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5" /></svg></button>}
      {due && <Due state={state} hints={hints} materials={associations?.materials} nextDay={nextDay} read={(id,title)=>setBook({id,title})} onChange={(text, batch) => setStatus({ text, batch })} onClose={() => setDue(false)} onShow={showOnBoard} />}
      {open && state.nodes.has(open) && <Detail key={"detail:" + open} id={open} state={state} onWriting={()=>jumpWriting(open)} onBook={()=>setBook({id:open,title:titleOf(state,state.nodes.get(open)!)})} onClose={() => setOpen(null)} onShow={showOnBoard} onOpenNotebook={openNotebook} onOpenWidget={setWidget}
        onCorrection={batch => setStatus({text:"Correction saved. Rechecking related items.", batch})}
        onMoved={(moved, batch) => setStatus({ text: `Moved ${moved} similar thing${moved === 1 ? "" : "s"} the same way.`, batch })} />}
      {organizing && <Organizer close={()=>setOrganizing(false)} board={id=>{setOrganizing(false);showOnBoard(id);}}
        open={id=>{setOrganizing(false);if(state.nodes.get(id)?.kind==='notebook')openNotebook(id);else setOpen(id);}}/>}
      {libraryOpen && <Library close={()=>setLibraryOpen(false)}
        detail={id=>{setLibraryOpen(false);setDue(false);setOpen(id);}}
        read={({id,title})=>setBook({id,title})}
        notebook={id=>{setLibraryOpen(false);openNotebook(id);}}
        add={()=>{setLibraryOpen(false);files.current?.click();}} />}
      {clip&&<IndexInk clip={clip} close={()=>setClip(null)} saved={batch=>{setClip(null);setStatus({text:'Handwriting saved. Search for its words in Library.',batch});}}/>}
      {tools && <Tools indexInk={mode==='board'?indexInk:undefined} account={() => { setTools(false); account.open(); }} state={state} board={board} close={() => setTools(false)} calculator={() => { setTools(false); setWidget(null); setCalcOpen(true); }} open={(id,onBoard) => {
        setTools(false); setOpen(null); setMode("board"); setDue(false);
        const node = now().state.nodes.get(id);
        if (id === HOME || node?.kind === "board") commit("user", [{ op: "set", node: "app", field: "board", value: id }]);
        else if (node?.kind === "notebook" && onBoard) {
          commit('user',coverOps(world,id));
          openHere(id);
        } else if (node?.kind === "notebook") openNotebook(id);
        else if (node?.kind === "widget") { setCalcOpen(false); setWidget(id); }
        else if (node) {
          const ops = stampSaved(world,node), batch = crypto.randomUUID();
          if (ops.length) commit("user",ops,batch);
          setStatus(ops.length ? { text: "Placed " + node.title, batch } : { text: "Nothing to place.", error:true });
        }
      }} />}
      {calcOpen && <Calculator onClose={() => setCalcOpen(false)} />}
      {widget && state.nodes.has(widget) && (state.nodes.get(widget)?.meta.parts
        ? <CustomTool key={widget} id={widget} state={state} close={() => setWidget(null)} />
        : <Widget key={widget} id={widget} state={state} onClose={() => setWidget(null)} />)}
      <div className="ask">
        {nudge && !due && hushed !== nudgeKey && (
          <div className="nudge">
            <button className="btn plain say" onClick={() => setDue(true)}>{nudge}</button>
            <button className="btn plain" aria-label="hide" onClick={() => setHushed(nudgeKey)}>×</button>
          </div>
        )}
        {!!status?.matches?.length && <div className="matches" aria-label="Matching cards">
          {status.matches.map(id => {
            const node = state.nodes.get(id);
            return node && <button className="btn" key={id} onClick={() => { showOnBoard(id); setStatus(null); }}>{titleOf(state, node) || "Untitled"}</button>;
          })}
        </div>}
        {!!status?.hits?.length && <PageHits hits={status.hits} open={setBook}/>}
        {status && (
          <div role={status.error ? "alert" : "status"} className={"status" + (status.error ? " err" : "")}>
            <span>{status.text}</span>
            <span className="row">
              {status.batch && <button className="btn plain" onClick={() => { commit("user", [{ op: "revert", batch: status.batch! }]); setStatus({ text: "Undone." }); }}>Undo</button>}
              {visual.current?<button className="btn plain" onClick={()=>visual.current?.abort()}>Stop</button>:<button className="btn plain" aria-label="dismiss" onClick={() => setStatus(null)}>×</button>}
            </span>
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); void submit(false); }}>
          <input ref={askBox} type="text" className={pencilRequest ? "writing" : undefined} value={text}
            onBlur={() => setPencilRequest(false)}
            onChange={(e) => { setPencilRequest(false); setText(e.target.value); if (status?.matches && !status.batch) setStatus(null); }} placeholder={hasKey ? "Ask for anything you have, or say what to do with it" : "Search by word or #tag"} aria-label="your request" enterKeyHint="send" autoComplete="off" autoCorrect="off" spellCheck={false} inputMode="text" />
          {hasKey && ai.fastModel && <select className="btn tier" aria-label="Model for this request" disabled={busy} value={tier} onChange={e=>setTier(e.target.value as Tier)}>
            <option value="strong">Strong</option><option value="fast">Fast</option>
          </select>}
          {picked.ink.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => void submit(true)}>Ask what I wrote</button>}
          <button className="btn go" disabled={busy || !text.trim()}>{busy ? <span className="spin" /> : hasKey ? "Ask" : "Search"}</button>
        </form>
      </div>
      <input ref={files} type="file" multiple hidden onChange={(e) => { if (e.target.files?.length) { setChosen([...e.target.files]); setAbout(""); } e.target.value = ""; }} />
      {chosen && (
        <div className="sheet" onClick={() => setChosen(null)}>
          <form className="box" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (busy) return; const list = chosen; setChosen(null); void addFiles(list, about); }}>
            <h2>{chosen.length === 1 ? chosen[0].name : `${chosen.length} files`}</h2>
            <div className="hint">Say what {chosen.length === 1 ? "it is" : "they are"}, typed or written with the Pencil. Or leave it empty: it is read and sorted either way.</div>
            <label><span className="label">What is it? (optional)</span>
              <input className="field" autoFocus value={about} onChange={(e) => setAbout(e.target.value)} placeholder="e.g. bio lab handout, chapter 6" autoComplete="off" /></label>
            <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}><button type="button" className="btn plain" onClick={() => setChosen(null)}>Cancel</button><button className="btn go" disabled={busy}>{busy ? "Please wait…" : "Add"}</button></div>
          </form>
        </div>
      )}
      {book && <BookReader at={book} switchFile={next=>{setBook(next);setOpen(next.id);}} close={()=>setBook(null)}/>}
      {penField && (
        <div className="handpad-float">
          <HandPad field={penField} label={nameOf(penField)} onClose={() => setPenField(null)}
            onText={(t) => { if (!typeInto(penField, t)) setPenField(null); }}
            onEnter={() => { const f = penField; if (f.form) f.form.requestSubmit(); else f.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); setPenField(null); }} />
        </div>
      )}
      {account.panel}
      {guide && !account.panel && !chosen && <Onboarding account={account} start={setupLink} consumed={()=>setSetupLink(null)} close={()=>{setSetupLink(null);setGuide(false);}}
        opened={id=>{
          const item=now().state.nodes.get(id);
          setMode('board');setOpen(null);unfold(undefined);
          if(item?.kind==='notebook')openNotebook(id);
          else commit('user',[{op:'set',node:'app',field:'board',value:id}]);
        }}
        add={()=>files.current?.click()} busy={busy} message={status?.text}/>}
      {sheet && <SettingsSheet updates={updates} onAccount={() => { closeSheet(); account.open(); }} onClose={closeSheet} />}
      {scanning && <Scanner onClose={() => setScanning(false)} onSaved={(id, count, pdf) => {
        setScanning(false); setMode("board");
        setStatus({ text: pdf ? `Saved ${count} page${count === 1 ? "" : "s"} as one PDF.` : "Scan saved and filed." });
        focusCards([id]);
        if (pdf) setOpen(id);
      }} />}
    </div>
  );
}
