import {advisePapers} from './paperAdvice.ts';
import {recallPapers,type RecallResult} from '../kernel/paperRecall.ts';
import {coUseOps} from '../kernel/paperLinks.ts';
import {PaperChoices} from './PaperChoices.tsx';
import {packetFor,inferPackets,correctPackets,batchFor} from '../kernel/packets.ts';
import {surfacePositions} from './surfacePositions.ts';
import {isBook,isImageFile} from './pages.ts';
import {dailyLimit,usedToday} from './limits.ts';
import {visualQuery} from '../kernel/visual.ts';
import {searchVisual} from './visualSearch.ts';
import {IndexInk,type InkClip} from "./IndexInk.tsx";
import {deadlineChanges,pendingHints,tomorrowAssignments} from "../kernel/assignments.ts";
import { useEffect, useRef, useState } from "react";
import { MainMenu } from "@excalidraw/excalidraw";
import { find, titleOf, words } from "../kernel/find.ts";
import { ask, type Turn, boardTitle, HOME, placeNew, coverOps, boardPaper, stampSaved } from "./agent.ts";
import { useUpdates } from './updates.ts';
import { Onboarding } from "./Onboarding.tsx";
import { Contents } from "./Contents.tsx";
import { Organizer } from "./Organizer.tsx";
import { Library } from "./Library.tsx";
import { Calculator } from "./Calculator.tsx";
import { Tools, CustomTool } from "./Tools.tsx";
import { Widget } from "./Widget.tsx";
import { HandPad, nameOf } from "./HandPad.tsx";
import { Board, Graph, type BoardHandle, type Picked } from "./Board.tsx";
import { Detail, Due, dueNow, suggestions } from "./Panels.tsx";
import { SettingsSheet } from "./Settings.tsx";
import { BookReader, PageHits, type Location } from "./BookReader.tsx";
import { searchBooks } from "./books.ts";
import { pageNumber, type Hit } from "./pages.ts";
import { Scanner } from "./Scanner.tsx";
import type { Tier } from "./providers.ts";
import { useNotebook } from "./useNotebook.ts";
import { usePenInput } from "./usePenInput.ts";
import { useSetupGuide } from "./useSetupGuide.ts";
import { useViewport } from "./viewport.ts";
import { useAccount } from "./Account.tsx";
import { GoogleStatus } from "./Google.tsx";
import { commit, ensureSaved, useStore, settings, field, now, useSaveWarning } from "./store.ts";
import { world, bringFile, setUi } from "./world.ts";

type Status = { recall?:RecallResult; text: string; hits?: Hit[]; matches?: string[]; batch?: string; error?: boolean };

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
  const handle = useRef<BoardHandle | null>(null);
  const notebook = useNotebook({
    state,
    board,
    mode,
    boardHandle: handle,
    onClearSelection: () => { setOpen(null); setPicked({ ink: [] }); },
    onShowBoard: () => setMode("board"),
    onStopDrawing: () => setDrawing(false),
  });
  const updates=useUpdates(()=>{handle.current?.flush();notebook.flushDesk();});
  const setupGuide = useSetupGuide();
  const [sheet, setSheet] = useState(false);
  const account = useAccount(setupGuide.open);
  const closeSheet = () => setSheet(false);
  const [scanning, setScanning] = useState(false);
  const [tier,setTier] = useState<Tier>("strong");
  const [text, setText] = useState("");
  const visual=useRef<AbortController|null>(null);
  const [busy, setBusy] = useState(false);
  // Only remember candidate identities on this board, never the raw query.
  const opinion=useRef(0);
  const conversation=useRef<{anchor?:string;previous:string[];relatedTo?:string}>({previous:[]});
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(()=>{conversation.current={previous:[]};setOpen(null);setPicked({ink:[]});setStatus(null);},[board]);
  const [hushed, setHushed] = useState("");
  const [organizing,setOrganizing]=useState<boolean|'School'>(false);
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
  const pen = usePenInput();
  const pendingFiles=useRef<File[]>([]);
  const recentPapers=useRef<{board:string;ids:string[]}>({board:'',ids:[]});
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
      setClip({board,ids,image,name:boardTitle(state,board)+(notebook.writing?' · Page '+(notebook.pageAt+1):'')});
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
  const spread=(ids:string[],fresh=false,batch?:string)=>{
    let s=now().state;
    if(fresh){
      const grouping=inferPackets(s,ids);
      if(grouping.length){commit('agent',grouping);s=now().state;}
    }
    const papers=[...new Set(ids.flatMap(id=>packetFor(s,id)))].filter(id=>{
      const n=s.nodes.get(id);return n&&(isImageFile(n)||isBook(n));
    });
    if(!papers.length||s.nodes.get(board)?.meta.notebook)return false;
    const added=papers.filter(id=>!s.fields.get(id)?.get('at:'+board)||s.fields.get(id)?.get('desk:'+board)!=='1');
    const ops=surfacePositions(s,board,added,world.anchor());
    if(ops.length)commit('user',ops,batch);
    conversation.current={anchor:papers.length===1?papers[0]:undefined,previous:papers};
    const prev=recentPapers.current;
    let view= papers.slice(0,6);
    if(papers.length===1&&prev.board===board&&prev.ids.length&&added.length){
      const previous=prev.ids.at(-1)!, fields=now().state.fields;
      const point=(id:string)=>fields.get(id)?.get('at:'+board)?.split(',').map(Number);
      const a=point(previous),b=point(papers[0]);
      if(a&&b&&a[1]===b[1]&&Math.abs(a[0]-b[0])===366&&fields.get(previous)?.get('desk:'+board)==='1')
        view=[previous,papers[0]];
    }
    recentPapers.current={board,ids:view.length===2&&papers.length===1?view:papers};
    setOpen(null);setLibraryOpen(false);setDue(false);setPicked({ink:[]});
    focusCards(view);
    return true;
  };
  const correct=(id:string,join:boolean,selection?:string[])=>{
    const s=now().state,group=packetFor(s,id);
    const available=(key:string)=>{
      const n=s.nodes.get(key);return n&&isImageFile(n)&&s.fields.get(key)?.get('at:'+board)&&s.fields.get(key)?.get('desk:'+board)==='1';
    };
    let ids=selection??[id];
    if(join&&!selection){
      const ordered=batchFor(s,id).filter(available);
      const at=ordered.indexOf(id);
      const candidates=[...ordered.slice(at+1),...ordered.slice(0,at).reverse()];
      const neighbor=candidates.find(key=>!group.includes(key));
      if(neighbor) ids=ordered.indexOf(neighbor)<at?[neighbor,id]:[id,neighbor];
      else {
        const coords=(key:string)=>s.fields.get(key)!.get('at:'+board)!.split(',').map(Number);
        const [x,y]=coords(id);
        const distance=(key:string)=>{const [a,b]=coords(key);return Math.hypot(a-x,b-y);};
        const other=[...s.nodes.keys()].filter(key=>available(key)&&!group.includes(key)).sort((a,b)=>distance(a)-distance(b))[0];
        if(other)ids=coords(other)[0]<x?[other,id]:[id,other];
      }
    }
    if(!join)ids=ids.filter(key=>packetFor(s,key).length>1);
    const ops=correctPackets(s,ids,join);
    if(!ops.length){setStatus({text:join?'Bring two different photos onto the board first.':'These sheets are already separate.'});return;}
    const batch=crypto.randomUUID();commit('user',ops,batch);
    recentPapers.current={board,ids:[...new Set(ids.flatMap(key=>packetFor(now().state,key)).concat(group))]};
    setOpen(null);setStatus({text:join?'Joined as one packet.':'Split into separate sheets.',batch});
  };
  const showOnBoard = (id: string) => {
    if(spread([id])){setStatus(null);return;}
    const ops = placeNew(world, [id]);
    if (ops.length) commit("user", ops);
    if (innerWidth < 740) setDue(false);
    setOpen(id);
    focusCards([id]);
  };

  const selectPaper=(id:string,result:RecallResult,explicit:boolean)=>{
    const s=now().state,n=s.nodes.get(id);if(!n)return;
    const earlier=result.refinement?conversation.current.previous:[];
    const previous=[...new Set([id,...result.choices.map(c=>c.id),...earlier])].slice(0,24);
    const source=result.relatedTo;
    const together=source&&s.fields.get(source)?.get('desk:'+board)==='1'&&s.fields.get(source)?.get('at:'+board);
    const placed=spread(together?[source!,id]:[id]);
    if(!placed)setBook({id,title:titleOf(s,n)});
    conversation.current={anchor:id,previous};
    const links=source&&explicit&&placed?coUseOps(s,source,id):[];
    const batch=links.length?crypto.randomUUID():undefined;
    // Only a deliberate choice, not an automatic guess, influences future ranking.
    if(explicit)commit('user',[...links,{op:'set',node:id,field:'lastPaperPick',value:String(Date.now())}],batch);
    if(links.length){
      setStatus({text:'Remembered these were used together.',batch});
    }else setStatus(null);
  };
  const recall=(q:string,source?:string)=>{
    const last=conversation.current;
    const context={board,now:Date.now(),anchor:source||open||last.anchor||picked.node,previous:last.previous,associations};
    const result=recallPapers(state,q,context);
    if(!result)return false;
    pen.askBox.current?.blur();
    if(!source)setText(value=>value.trim()===q?'':value);

    if(result.refinement&&last.relatedTo&&result.choices.every(c=>last.previous.includes(c.id)))result.relatedTo=last.relatedTo;
    const ticket=++opinion.current;
    if(result.direct&&!source&&result.choices.length)selectPaper(result.choices[0].id,result,!!result.refinement);
    else {
      const local:Status={text:source&&result.choices.length?'Choose a related paper to use alongside this one.':result.message,
        recall:result.choices.length?result:undefined};
      setStatus(local);
      // Never wait on the network or move a preview under someone's finger.
      if(!source)void advisePapers(state,q,result,context,settings,world.complete,tier).then(advice=>{
        if(!advice||ticket!==opinion.current||advice.choices.some(c=>!now().state.nodes.has(c.id)))return;
        setStatus(prev=>prev===local?{text:advice.message,recall:advice}:prev);
      }).catch(()=>{/* Offline, limit or provider error: leave local results intact. */});
    }
    return true;
  };

  // Ordinal follow-ups refer to the order actually visible to the student.
  useEffect(()=>{
    if(status?.recall)conversation.current={anchor:status.recall.relatedTo,relatedTo:status.recall.relatedTo,
      previous:status.recall.choices.map(c=>c.id)};
  },[status?.recall]);

  const submit = async (useInk: boolean) => {
    const q = text.trim();
    if (busy || (!q && !useInk)) return;
    opinion.current++;
    setBusy(true); setStatus(null);
    let hits: Hit[] = [];
    try {
      const action=!useInk&&/^(?:please )?(?:make (?:them |these |those |it )?)?(split|separate|combine|join|merge|group|keep together|one packet|one document)\b(?: (?:them|it|the|these|those|this|into|as|a|one|single|separate|pages?|sheets?|documents?|packets?|together|apart|please))*[.!?]*$/i.exec(q);
      if(action){
        const selected=picked.node?[picked.node]:recentPapers.current.board===board?recentPapers.current.ids:[];
        const ids=(selected.length?selected:[...state.nodes.keys()]).filter(id=>state.fields.get(id)?.get('desk:'+board)==='1'&&state.fields.get(id)?.get('at:'+board)&&state.nodes.has(id)&&isImageFile(state.nodes.get(id)!));
        if(!ids.length||(!selected.length&&ids.length>2)){setStatus({text:'Select a paper or retrieve the sheets you mean first.'});return;}
        correct(ids[0],!/^split|^separate/i.test(action[1]),ids.length>1?ids:undefined);setText('');return;
      }
      const tag = !useInk && /^#[\w/-]+$/.test(q) ? q.slice(1).toLowerCase() : "";
      const follow=conversation.current.previous;
      const visualFollow=follow.length&&/^(?:no[, ]+)?(?:the|that) .{0,40}\bone\b/i.test(q);
      const clues=!tag&&!useInk&&visualQuery(visualFollow?'sheet '+q:q);
      if(clues){
        pen.askBox.current?.blur();
        const controller=new AbortController();visual.current=controller;
        const progress=(n:number,hits:Hit[])=>setStatus({text:`Checking pages on this device · ${n} checked`,hits});
        progress(0,[]);
        const results=await searchVisual(state,clues,controller.signal,progress,visualFollow?new Set(follow):undefined);
        visual.current=null;
        const {checked,unavailable}=results;
        hits=results.hits;
        if(hits.length&&!controller.signal.aborted)conversation.current={previous:[...new Set(hits.map(h=>h.id))]};
        const note=controller.signal.aborted?'Stopped':hits.length?'Possible visual matches':'No visual matches';
        setStatus({hits,text:`${note} · ${checked} pages checked${unavailable?` · ${unavailable} unavailable`:''}.`});
        if(hits.length&&!controller.signal.aborted)setText(value=>value.trim()===q?'':value);
        return;
      }
      if(!tag&&!useInk&&recall(q))return;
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
          : words(q).length ? find(state, index, { words: q.replace(/^(?:please )?(?:pull up|bring up|show me|retrieve|open|find)(?: my| the)?\s+/i,''), limit: 6 }) : [];
        const matches = cards.map(c => c.id);
        const ops = placeNew(world, matches);
        const batch = ops.length ? crypto.randomUUID() : undefined;
        if (ops.length) commit("user", ops, batch);
        const readyToWrite=matches.length&&spread(matches,false,batch);
        if (matches.length&&!readyToWrite) focusCards(matches);
        const message = hits.length ? "Matching PDF pages · tap to open" : matches.length ? "Select a match to see details."
          : !state.nodes.size ? "No cards yet. Scan a page or use + Add to get started."
          : !tag && !words(q).length ? "Enter a word with at least two letters or a #tag."
          : "No matches. Try a shorter search or a #tag.";
        // Collapse the editing field before showing results, not between a press and release on a match.
        if (pen.askBox.current?.value.trim() === q) pen.askBox.current.blur();
        if(readyToWrite&&!hits.length&&matches.every(id=>packetFor(now().state,matches[0]).includes(id))){setStatus(null);setText('');return;}
        setStatus({ hits, matches, batch, text: (capped ? "AI limit reached or unavailable · Local search. " : "") + message + missing + pending });
      } else {
        const image = useInk ? await handle.current?.inkImage(picked.ink) : null;
        const out = await ask(world, q, image ? { data: image, mime: "image/png" } : undefined, turns.current, settings().fastModel ? tier : "strong");
        setTier("strong");
        turns.current = [...turns.current.slice(-2), { q: q || "(a handwritten request)", a: out.status, ids: out.shown }];
        setStatus({ hits, text: out.status, batch: now().log.size && [...now().log.values()].some((e) => e.batch === out.batch) ? out.batch : undefined });
        if (out.shown.length&&!spread(out.shown,false,out.batch)) focusCards(out.shown);
        setText(value => value.trim() === q ? "" : value);
      }
    } catch (e) { setStatus({ hits, text: e instanceof Error ? e.message : String(e), error: true }); }
    finally { visual.current=null;setBusy(false); }
  };

  const addFiles = async (list: File[]) => {
    if (!list?.length || busy) return;
    setBusy(true); setMode("board");
    const ids = new Set<string>(), failed: string[] = [];
    for (const file of [...list]) {
      setStatus({ text: "Adding " + file.name + "…" });
      try {
        ids.add(await bringFile(file, "", (done, total) =>
          setStatus({ text: `Indexing ${file.name} · ${done} / ${total} pages` })));
      } catch (e) {
        failed.push(file.name + ": " + (e instanceof Error ? e.message : String(e)));
      }
    }
    const onDesk=ids.size&&spread([...ids],true);
    if(ids.size&&!onDesk)focusCards([...ids]);
    let pending = false;
    if (ids.size) {
      try { await ensureSaved('Import'); }
      catch { pending = true; }
    }
    setBusy(false);

    if(onDesk&&!failed.length&&!pending){setStatus(null);return;}
    const summary = ids.size ? `${ids.size} ${ids.size === 1 ? "card" : "cards"} on the board.` : "";
    setStatus({ text: summary + (failed.length ? " Could not add " + failed.join("; ") : "") +
      (pending ? " Save pending. Keep this tab open while Moreganize retries." : ""), error: pending || !!failed.length });
  };

  const receive=(list:FileList|null)=>{
    if(!list?.length)return;
    if(busy)pendingFiles.current.push(...list);
    else void addFiles([...list]);
  };
  useEffect(()=>{
    if(!busy&&pendingFiles.current.length)void addFiles(pendingFiles.current.splice(0));
  },[busy]);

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
  const parts = [r.context.length&&`${r.context.length} need${r.context.length===1?"s":""} context`, hints.length&&`${hints.length} to verify`, changes.length && `${changes.length} deadline update${changes.length===1?"":"s"}`, r.overdue.length && `${r.overdue.length} overdue`, r.today.length && `${r.today.length} due today`, nextDay.length&&`${nextDay.length} due tomorrow`, nSugg && `${nSugg} suggested`].filter(Boolean) as string[];
  const nudge = parts.join(" · "); // what the app says without being asked: said again only when it changes
  const nudgeKey=nudge+JSON.stringify([changes,hints,nextDay,r.overdue,r.today,r.context]);
  const boards = [...state.nodes.values()].filter((n) => n.kind === "board" && !n.meta.notebook);
  const notebooks = [...state.nodes.values()].filter((n) => n.kind === "notebook");
  const ai = settings();
  const hasKey = !!ai.key&&dailyLimit(ai)>0;
  const top = (
    <div ref={toolbar} className="top own">
      <nav className="dock setup-dock" aria-label="Settings and setup">
        <button className="btn" title="Setup guide" aria-label="Setup" onClick={setupGuide.show}><Action name="Setup" /></button>
        <button className="btn" title="Settings" aria-label="Settings" onClick={() => setSheet(true)}><Action name="Settings" /></button>
        <button className="btn" title={"Account · " + account.status} aria-label={account.signedOut?"Sign in":"Account"} onClick={account.open}><Action name="Account" label={account.signedOut?"Sign in":"Account"} /></button>
        <GoogleStatus />
        {mode === "board" && <hr />}
        {mode === "board" && <button className="btn draw-trigger" title="Just draw" aria-label="Just draw" onClick={() => { handle.current?.draw(); setDrawing(true); }}><Action name="Just draw" /></button>}
      </nav>
      <div className="board-heading">
      <span className="title" style={{ marginRight: 4 }}>{mode === "graph" ? "graph" : boardTitle(state, board) + (notebook.nb && field(state,board,"pageTitle") ? " · "+field(state,board,"pageTitle") : "")}</span>
      {notebook.nb && mode === "board" && (
        <span className="pager" {...notebook.swipe}>
          <button className="btn plain back-board" title={"Back to " + boardTitle(state,notebook.parent)} onClick={notebook.closeNotebook}>← Board</button>
          <button className="btn plain" aria-label="previous page" disabled={notebook.pageAt <= 0} onClick={() => notebook.flip(-1)}>‹</button>
          <span className="n" aria-live="polite">{notebook.pageAt + 1} / {notebook.pages.length}</span>
          <button className="btn plain" aria-label="next page" title={notebook.pageAt===notebook.pages.length-1?"Turn to a fresh page":"Next page"} onClick={() => notebook.flip(1)}>›</button>
          <button className="btn plain" onClick={notebook.browse}>Contents</button>
          <button className="btn plain append-page" title="Append a blank page" onClick={() => notebook.turn()}>+ Page</button>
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
      {notebooks.map((n) => <MainMenu.Item key={n.id} onSelect={() => notebook.openNotebook(n.id)}>Notebook: {titleOf(state, n)}</MainMenu.Item>)}
      <MainMenu.Separator />
      <MainMenu.Item onSelect={() => setTools(true)}>Tools & notebooks</MainMenu.Item>
      <MainMenu.Item onSelect={() => setCalcOpen(true)}>Calculator</MainMenu.Item>
      {[...state.nodes.values()].filter((n) => n.kind === "widget").map((n) => <MainMenu.Item key={n.id} onSelect={() => setWidget(n.id)}>{titleOf(state, n)}</MainMenu.Item>)}
      <MainMenu.Item onSelect={account.open}>Account · {account.status}</MainMenu.Item>
      <MainMenu.Item onSelect={setupGuide.show}>Setup guide</MainMenu.Item>
      <MainMenu.Item onSelect={() => setSheet(true)}>Settings</MainMenu.Item>
    </>
  );

  return (
    <div ref={app} className={"app" + (picked.node ? " card-picked" : "") + (narrow ? " narrow" : "") + " tworow" + (notebook.writing ? " notebook" : "") + (drawing ? " drawing-only" : "")} onDragOver={(e) => e.preventDefault()} onPointerDownCapture={e=>{
      opinion.current++;
      const id=(e.target as Element).closest<HTMLElement>('.paper-desk-sheet')?.dataset.paperId;
      if(id){const c=conversation.current;conversation.current={anchor:id,previous:[id,...c.previous.filter(key=>key!==id)].slice(0,24)};}
    }} onDropCapture={(e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); e.stopPropagation();
      receive(e.dataTransfer.files);
    }}>
      <div className="stage">
        {mode === "board"
          ? <Board papers={{related:id=>recall('what went with this',id),packet:id=>packetFor(state,id),correct,unfold:id=>spread([id]),open:id=>setBook({id,title:titleOf(state,state.nodes.get(id)!)})}} unfolded={notebook.desk} inline={notebook.openHere} key={board} board={board} state={state} openNotebook={notebook.openNotebook} onPick={setPicked} handle={(h) => { handle.current = h;
            const jump=pendingWriting.current;
            if(jump?.board===board){pendingWriting.current=null;h.focus(jump.ids,true);}
          }} menu={menu} paper={boardPaper(state,board)} />
          : <Graph key={neural === "ready" ? "semantic" : associations ? "reviewed" : "pending"} state={state} onPick={setOpen} />}
        {notebook.desk && notebook.sheetId && <section className="desk-book" aria-label="Open notebook on board">
          <header>
            <strong>{boardTitle(state,notebook.sheetId)}{field(state,notebook.sheetId,'pageTitle') ? ' · '+field(state,notebook.sheetId,'pageTitle') : ''}</strong>
            <button onClick={notebook.browse}>Contents</button>
            <button aria-label="Previous sheet" disabled={notebook.pageAt<=0} onClick={()=>notebook.flip(-1)}>‹</button>
            <span>{notebook.pageAt+1} / {notebook.pages.length}</span>
            <button aria-label="Next sheet" onClick={()=>notebook.flip(1)}>›</button>
            <button onClick={()=>notebook.openNotebook(notebook.desk!)} aria-label="Expand notebook" title="Full page">⤢</button>
            <button onClick={notebook.closeDesk} aria-label="Close notebook">×</button>
          </header>
          <Board embedded key={notebook.sheetId} board={notebook.sheetId} state={state} openNotebook={notebook.openNotebook}
            onPick={p=>{if(p.node)setOpen(p.node);}} handle={notebook.setDeskHandle} menu={null} paper={boardPaper(state,notebook.sheetId)} />
        </section>}
        {notebook.writing && <>
          <button className="leaf-edge previous" aria-label="Turn back" disabled={notebook.pageAt<=0} onClick={()=>notebook.flip(-1)} {...notebook.swipe} />
          <button className="leaf-edge forward" aria-label="Turn forward" onClick={()=>notebook.flip(1)} {...notebook.swipe} />
        </>}
      </div>
      {top}
      {updates.ready && !updates.later && !saveWarning && !sheet && !setupGuide.open && !busy && !account.panel && !scanning && !drawing && !text && !open && !organizing && !libraryOpen && !tools &&
        <aside className="update-bar"><span role="status">{updates.message}</span>
          <button className="btn" disabled={updates.saving} onClick={updates.refresh}>Refresh</button>
          <button className="btn plain" onClick={updates.postpone}>Later</button>
        </aside>}
      {saveWarning&&<div className="unsaved-banner" role="alert">Not saved yet. Keep this tab open and free up storage. Retrying automatically.</div>}
      {notebook.contents && notebook.activeBook && notebook.sheetId && <Contents state={state} nb={notebook.activeBook} board={notebook.sheetId} turn={notebook.turn}
        pinned={notebook.focusSheetCard} close={notebook.closeContents} />}
      {drawing && <button className="btn show-controls" aria-label="Show controls" onClick={() => setDrawing(false)}><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5" /></svg></button>}
      {due && <Due state={state} hints={hints} materials={associations?.materials} nextDay={nextDay} read={(id,title)=>setBook({id,title})} onChange={(text, batch) => setStatus({ text, batch })} onClose={() => setDue(false)} onShow={showOnBoard} />}
      {open && state.nodes.has(open) && <Detail key={"detail:" + open} id={open} state={state} onWriting={()=>jumpWriting(open)} onBook={()=>setBook({id:open,title:titleOf(state,state.nodes.get(open)!)})} onClose={() => setOpen(null)} onShow={showOnBoard} onOpenNotebook={notebook.openNotebook} onOpenWidget={setWidget}
        onCorrection={batch => setStatus({text:"Correction saved. Rechecking related items.", batch})}
        onMoved={(moved, batch) => setStatus({ text: `Moved ${moved} similar thing${moved === 1 ? "" : "s"} the same way.`, batch })} />}
      {organizing && <Organizer school={organizing==='School'} setupSchool={()=>{setOrganizing(false);setupGuide.school();}} close={()=>setOrganizing(false)} board={id=>{setOrganizing(false);showOnBoard(id);}}
        open={id=>{setOrganizing(false);if(state.nodes.get(id)?.kind==='notebook')notebook.openNotebook(id);else setOpen(id);}}/>}
      {libraryOpen && <Library desk={notebook.writing?undefined:id=>showOnBoard(id)} backup={()=>{setLibraryOpen(false);account.open();}} scan={()=>{setLibraryOpen(false);setScanning(true);}} close={()=>setLibraryOpen(false)}
        detail={id=>{setLibraryOpen(false);setDue(false);setOpen(id);}}
        read={({id,title})=>setBook({id,title})}
        notebook={id=>{setLibraryOpen(false);notebook.openNotebook(id);}}
        add={()=>{setLibraryOpen(false);files.current?.click();}} />}
      {clip&&<IndexInk clip={clip} close={()=>setClip(null)} saved={batch=>{setClip(null);setStatus({text:'Handwriting saved. Search for its words in Library.',batch});}}/>}
      {tools && <Tools indexInk={mode==='board'?indexInk:undefined} account={() => { setTools(false); account.open(); }} state={state} board={board} close={() => setTools(false)} calculator={() => { setTools(false); setWidget(null); setCalcOpen(true); }} open={(id,onBoard) => {
        setTools(false); setOpen(null); setMode("board"); setDue(false);
        const node = now().state.nodes.get(id);
        if(node?.kind==='board'&&onBoard)focusCards([id]);
        else if (id === HOME || node?.kind === "board") commit("user", [{ op: "set", node: "app", field: "board", value: id }]);
        else if (node?.kind === "notebook" && onBoard) {
          commit('user',coverOps(world,id));
          notebook.openHere(id);
        } else if (node?.kind === "notebook") notebook.openNotebook(id);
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
        {nudge && !status?.recall && !due && hushed !== nudgeKey && (
          <div className="nudge">
            <button className="btn plain say" onClick={() => setDue(true)}>{nudge}</button>
            <button className="btn plain" aria-label="hide" onClick={() => setHushed(nudgeKey)}>×</button>
          </div>
        )}
        {status?.recall&&<PaperChoices state={state} choices={status.recall.choices} choose={id=>selectPaper(id,status.recall!,true)}/>}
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
          <input ref={pen.askBox} type="text" className={pen.pencilRequest ? "writing" : undefined} value={text}
            onBlur={pen.clearPencilRequest}
            onChange={(e) => { opinion.current++; pen.clearPencilRequest(); setText(e.target.value); if (status?.matches && !status.batch) setStatus(null); }} placeholder={hasKey ? "Ask for anything you have, or say what to do with it" : "Describe a sheet, search a word or #tag"} aria-label="your request" enterKeyHint="send" autoComplete="off" autoCorrect="off" spellCheck={false} inputMode="text" />
          {hasKey && ai.fastModel && <select className="btn tier" aria-label="Model for this request" disabled={busy} value={tier} onChange={e=>setTier(e.target.value as Tier)}>
            <option value="strong">Strong</option><option value="fast">Fast</option>
          </select>}
          {picked.ink.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => void submit(true)}>Ask what I wrote</button>}
          <button className="btn go" disabled={busy || !text.trim()}>{busy ? <span className="spin" /> : hasKey ? "Ask" : "Search"}</button>
        </form>
      </div>
      <input ref={files} type="file" multiple hidden onChange={e=>{receive(e.target.files);e.target.value='';}} />
      {book && <BookReader at={book} switchFile={next=>{setBook(next);if(open)setOpen(next.id);}} close={()=>setBook(null)}/>}
      {pen.penField && (
        <div className="handpad-float">
          <HandPad field={pen.penField} label={nameOf(pen.penField)} onClose={pen.closePad}
            onText={pen.insertPenText}
            onEnter={pen.submitPenField} />
        </div>
      )}
      {account.panel}
      {setupGuide.open && !account.panel && <Onboarding scan={()=>setScanning(true)} updates={updates} organize={school=>setOrganizing(school?'School':true)} account={account} start={setupGuide.start} consumed={setupGuide.consume} close={setupGuide.close}
        opened={id=>{
          const item=now().state.nodes.get(id);
          setMode('board');setOpen(null);notebook.closeDesk();
          if(item?.kind==='notebook')notebook.openNotebook(id);
          else commit('user',[{op:'set',node:'app',field:'board',value:id}]);
        }}
        add={()=>files.current?.click()} busy={busy} message={status?.text}/>}
      {sheet && <SettingsSheet updates={updates} onAccount={() => { closeSheet(); account.open(); }} onClose={closeSheet} />}
      {scanning && <Scanner onSeparated={ids=>{
        setScanning(false); setMode('board');
        if(!spread(ids,true))focusCards(ids);
        setStatus(null);
        void ensureSaved('Grouping').catch(()=>setStatus({text:'Photos saved. Keep this tab open until the board finishes saving.',error:true}));
      }} onClose={() => setScanning(false)} onSaved={(id, count, pdf) => {
        setScanning(false); setMode("board");
        setStatus({ text: pdf ? `Saved ${count} page${count === 1 ? "" : "s"} as one PDF.` : "Scan saved on this device. Find it in Library → Papers." });
        if(!spread([id]))focusCards([id]);
        if (pdf) setOpen(id);
      }} />}
    </div>
  );
}
