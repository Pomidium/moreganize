import { useEffect, useRef, useState } from "react";
import { MainMenu } from "@excalidraw/excalidraw";
import { find, titleOf } from "../kernel/find.ts";
import { ask, type Turn, boardTitle, HOME, posField, CARD, pagesOf, pageNode, paperOf } from "./agent.ts";
import { Calculator } from "./Calculator.tsx";
import { Widget } from "./Widget.tsx";
import { HandPad, isTextField, typeInto, nameOf } from "./HandPad.tsx";
import { Board, Graph, type BoardHandle, type Picked } from "./Board.tsx";
import { Detail, Due, SettingsSheet, useSetupLeft, dueNow, suggestions } from "./Panels.tsx";
import { Scanner } from "./Scanner.tsx";
import { GoogleStatus } from "./Google.tsx";
import { commit, useStore, settings, field, now } from "./store.ts";
import { world, bringFile, currentBoard, setUi } from "./world.ts";

type Status = { text: string; batch?: string; error?: boolean };

export function App() {
  const { state, index, associations, neural } = useStore();
  const nextGroup = associations && [...associations.questions.values()].flat().filter(g=>g.ids.length>1).sort((a,b)=>b.ids.length-a.ids.length)[0];
  const board = field(state, "app", "board") || HOME;
  const [mode, setMode] = useState<"board" | "graph">("board");
  const [picked, setPicked] = useState<Picked>({ ink: [] });
  const [open, setOpen] = useState<string | null>(null);
  const [due, setDue] = useState(false);
  const [first, setFirst] = useState(() => !localStorage.getItem("mg.setup.seen")); // the first open: Settings comes up by itself, as the welcome
  const [sheet, setSheet] = useState(first);
  const closeSheet = () => { setSheet(false); setFirst(false); localStorage.setItem("mg.setup.seen", "1"); };
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [hushed, setHushed] = useState("");
  const [calcOpen, setCalcOpen] = useState(false);
  const [widget, setWidget] = useState<string | null>(null);
  // Anywhere text can be typed, it can be written: tapping a field with the Pencil opens the writing pad for it.
  const [penField, setPenField] = useState<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const askBox = useRef<HTMLInputElement>(null);
  const lastPen = useRef(false);
  const [pencilRequest, setPencilRequest] = useState(false);
  const writingRequest = !!penField && penField === askBox.current;
  useEffect(() => {
    const down = (e: PointerEvent) => {
      lastPen.current = e.pointerType === "pen";
      if (lastPen.current && e.target === askBox.current) {
        e.preventDefault(); // don't summon the software keyboard over the pad
        setPencilRequest(true);
        setPenField(askBox.current);
      }
    };
    const up = (e: PointerEvent) => { if (e.pointerType === "pen" && isTextField(e.target)) setPenField(e.target); };
    const focus = (e: FocusEvent) => { if (lastPen.current && isTextField(e.target)) setPenField(e.target); }; // e.g. the whiteboard's text tool, which makes its own field
    document.addEventListener("pointerdown", down, true); document.addEventListener("pointerup", up, true); document.addEventListener("focusin", focus);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointerup", up, true); document.removeEventListener("focusin", focus); };
  }, []);
  const [chosen, setChosen] = useState<File[] | null>(null); // files picked with + Add, waiting for "what is it?"
  const [about, setAbout] = useState("");
  // what the agent can bring up
  useEffect(() => setUi((what, id) => {
    if (what === "calculator") setCalcOpen(true);
    else if (what === "due") setDue(true);
    else if (what === "graph") setMode("graph");
    else if (what === "scan") setScanning(true);
    else if (what === "settings") setSheet(true);
    else if (what === "detail" && id) setOpen(id);
    else if (what === "widget" && id) setWidget(id);
  }), []);
  const [narrow, setNarrow] = useState(() => window.innerWidth < 1000);
  useEffect(() => { const f = () => setNarrow(window.innerWidth < 1000); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const turns = useRef<Turn[]>([]); // the last few exchanges, so a follow-up can say "them"
  const handle = useRef<BoardHandle | null>(null);
  const files = useRef<HTMLInputElement>(null);

  // The agent may restyle the app: theme variables are stored like everything else.
  useEffect(() => {
    const root = document.documentElement.style;
    const seen: string[] = [];
    for (const [k, v] of state.fields.get("app") ?? []) if (k.startsWith("theme:") && v) { root.setProperty(k.slice(6), v); seen.push(k.slice(6)); }
    return () => { for (const k of seen) root.removeProperty(k); };
  }, [state]);

  useEffect(() => { if (picked.node) setOpen(picked.node); }, [picked.node]);

  const showOnBoard = (id: string) => {
    setMode("board");
    if (!field(now().state, id, posField(currentBoard()))) {
      const a = world.anchor();
      commit("user", [{ op: "set", node: id, field: posField(currentBoard()), value: `${a.x - CARD.w / 2},${a.y - CARD.h / 2}` }]);
    }
    setOpen(id);
    handle.current?.focus([id]);
  };

  const submit = async (useInk: boolean) => {
    const q = text.trim();
    if (busy || (!q && !useInk)) return;
    setBusy(true); setStatus(null);
    try {
      if (!settings().key) {
        // No key yet: asking is a plain search of what is stored.
        if (useInk) throw new Error("Reading handwriting needs an AI key: add one in Settings.");
        const cards = find(state, index, { words: q, limit: 6 });
        if (cards.length) {
          const a = world.anchor();
          commit("user", cards.map((c, i) => ({ op: "set" as const, node: c.id, field: posField(board), value: `${Math.round(a.x - (cards.length * (CARD.w + CARD.gap)) / 2 + i * (CARD.w + CARD.gap))},${a.y - CARD.h}` })));
          handle.current?.focus(cards.map((c) => c.id));
        }
        setStatus({ text: cards.length ? `Found ${cards.length} by their words. Add an AI key in Settings to ask in full sentences.` : "Nothing matches those words." });
      } else {
        const image = useInk ? await handle.current?.inkImage(picked.ink) : null;
        const out = await ask(world, q, image ? { data: image, mime: "image/png" } : undefined, turns.current);
        turns.current = [...turns.current.slice(-2), { q: q || "(a handwritten request)", a: out.status, ids: out.shown }];
        setStatus({ text: out.status, batch: now().log.size && [...now().log.values()].some((e) => e.batch === out.batch) ? out.batch : undefined });
        if (out.shown.length) { setMode("board"); handle.current?.focus(out.shown); }
        setText("");
      }
    } catch (e) { setStatus({ text: e instanceof Error ? e.message : String(e), error: true }); }
    setBusy(false);
  };

  const addFiles = async (list: File[] | FileList | null, what = "") => {
    if (!list?.length) return;
    setBusy(true); setMode("board");
    const ids: string[] = [];
    try { for (const f of [...list]) ids.push(await bringFile(f, what)); } catch (e) { setStatus({ text: e instanceof Error ? e.message : String(e), error: true }); }
    setBusy(false);
    if (ids.length) setStatus({ text: `Added ${ids.length} and sorted ${ids.length === 1 ? "it" : "them"}.` });
    handle.current?.focus(ids);
  };

  // notebooks: the page in front, its neighbours, a fresh page
  const here = state.nodes.get(board);
  const nb = here?.meta.notebook;
  const pages = nb ? pagesOf(state, nb) : [];
  const pageAt = pages.indexOf(board);
  const turn = (to: string) => commit("user", [{ op: "set", node: nb!, field: "at", value: to }, { op: "set", node: "app", field: "board", value: to }]);
  const newPage = () => { const made = pageNode(nb!, titleOf(state, state.nodes.get(nb!)!), pages.length + 1); commit("user", [{ op: "add", node: made }]); turn(made.id); };
  const openNotebook = (id: string) => { const ps = pagesOf(state, id); const to = state.fields.get(id)?.get("at") || ps[0]; if (to) commit("user", [{ op: "set", node: "app", field: "board", value: to }]); setMode("board"); };

  const r = dueNow(state);
  const dueCount = r.overdue.length + r.today.length;
  const ownRow = narrow || (!!nb && mode === "board"); // a notebook's page turner needs the room: the app's buttons take their own row
  const nSugg = suggestions(state).length;
  const parts = [r.overdue.length && `${r.overdue.length} overdue`, r.today.length && `${r.today.length} due today`, nSugg && `${nSugg} suggested`].filter(Boolean) as string[];
  const nudge = parts.join(" · "); // what the app says without being asked: said again only when it changes
  const toSetUp = useSetupLeft();
  const boards = [...state.nodes.values()].filter((n) => n.kind === "board" && !n.meta.notebook);
  const notebooks = [...state.nodes.values()].filter((n) => n.kind === "notebook");
  const top = (
    <div className={"top" + (ownRow ? " own" : "")}>
      <span className="title" style={{ marginRight: 4 }}>{mode === "graph" ? "graph" : boardTitle(state, board)}</span>
      {nb && mode === "board" && (
        <span className="pager">
          <button className="btn plain" aria-label="previous page" disabled={pageAt <= 0} onClick={() => turn(pages[pageAt - 1])}>‹</button>
          <span className="n">{pageAt + 1} / {pages.length}</span>
          <button className="btn plain" aria-label="next page" disabled={pageAt >= pages.length - 1} onClick={() => turn(pages[pageAt + 1])}>›</button>
          <button className="btn plain" onClick={newPage}>+ Page</button>
        </span>
      )}
      <button className="btn" onClick={() => setScanning(true)}>Scan</button>
      <button className="btn" onClick={() => files.current?.click()}>+ Add</button>
      <button className={"btn" + (mode === "graph" ? " on" : "")} onClick={() => setMode(mode === "graph" ? "board" : "graph")}>Graph</button>
      <button className={"btn" + (due ? " on" : "")} onClick={() => setDue(!due)}>Due{dueCount > 0 && <span className="count">{dueCount}</span>}</button>
      <GoogleStatus />
    </div>
  );
  const menu = (
    <>
      {nextGroup && <MainMenu.Item onSelect={()=>setOpen(nextGroup.ids[0])}>Review #{nextGroup.tag} · {nextGroup.ids.length} items</MainMenu.Item>}
      <MainMenu.Item onSelect={() => commit("user", [{ op: "set", node: "app", field: "board", value: HOME }])}>Board: home</MainMenu.Item>
      {boards.map((b) => <MainMenu.Item key={b.id} onSelect={() => commit("user", [{ op: "set", node: "app", field: "board", value: b.id }])}>Board: {b.title}</MainMenu.Item>)}
      {notebooks.map((n) => <MainMenu.Item key={n.id} onSelect={() => openNotebook(n.id)}>Notebook: {titleOf(state, n)}</MainMenu.Item>)}
      <MainMenu.Separator />
      <MainMenu.Item onSelect={() => setCalcOpen(true)}>Calculator</MainMenu.Item>
      {[...state.nodes.values()].filter((n) => n.kind === "widget").map((n) => <MainMenu.Item key={n.id} onSelect={() => setWidget(n.id)}>{titleOf(state, n)}</MainMenu.Item>)}
      <MainMenu.Item onSelect={() => setSheet(true)}>Settings{toSetUp > 0 && ` · ${toSetUp} to set up`}</MainMenu.Item>
    </>
  );

  return (
    <div className={"app" + (writingRequest && pencilRequest ? " pencil-request" : "") + (picked.node ? " card-picked" : "") + (narrow ? " narrow" : "") + (ownRow ? " tworow" : "")} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void addFiles(e.dataTransfer.files); } }}>
      <div className="stage">
        {mode === "board"
          ? <Board board={board} state={state} onPick={setPicked} handle={(h) => { handle.current = h; }} top={ownRow ? null : top} menu={menu} grid={!!nb && paperOf(state, nb) === "grid"} />
          : <Graph key={neural === "ready" ? "semantic" : associations ? "reviewed" : "pending"} state={state} onPick={setOpen} top={ownRow ? null : top} />}
      </div>
      {ownRow && top}
      {due && <Due state={state} onClose={() => setDue(false)} onShow={showOnBoard} />}
      {open && state.nodes.has(open) && <Detail id={open} state={state} onClose={() => setOpen(null)} onShow={showOnBoard} onOpenNotebook={openNotebook} onOpenWidget={setWidget}
        onMoved={(moved, batch) => setStatus({ text: `Moved ${moved} similar thing${moved === 1 ? "" : "s"} the same way.`, batch })} />}
      {calcOpen && <Calculator onClose={() => setCalcOpen(false)} />}
      {widget && state.nodes.has(widget) && <Widget key={widget} id={widget} state={state} onClose={() => setWidget(null)} />}
      <div className="ask">
        {nudge && !due && hushed !== nudge && (
          <div className="nudge">
            <button className="btn plain say" onClick={() => setDue(true)}>{nudge}</button>
            <button className="btn plain" aria-label="hide" onClick={() => setHushed(nudge)}>×</button>
          </div>
        )}
        {status && (
          <div className={"status" + (status.error ? " err" : "")}>
            <span>{status.text}</span>
            <span className="row">
              {status.batch && <button className="btn plain" onClick={() => { commit("user", [{ op: "revert", batch: status.batch! }]); setStatus({ text: "Undone." }); }}>Undo</button>}
              <button className="btn plain" aria-label="dismiss" onClick={() => setStatus(null)}>×</button>
            </span>
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); void submit(false); }}>
          <button type="button" className={"btn plain" + (penField && penField === askBox.current ? " on" : "")} aria-label="write by hand" title="Write your request by hand" onClick={(e) => { setPencilRequest(e.detail > 0 && lastPen.current); setPenField(penField ? null : askBox.current); }}>✎</button>
          <input ref={askBox} type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask for anything you have, or say what to do with it" aria-label="your request" enterKeyHint="send" autoComplete="off" autoCorrect="off" spellCheck={false} inputMode="text" />
          {picked.ink.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => void submit(true)}>Ask what I wrote</button>}
          <button className="btn go" disabled={busy || !text.trim()}>{busy ? <span className="spin" /> : "Ask"}</button>
        </form>
      </div>
      <input ref={files} type="file" multiple hidden onChange={(e) => { if (e.target.files?.length) { setChosen([...e.target.files]); setAbout(""); } e.target.value = ""; }} />
      {chosen && (
        <div className="sheet" onClick={() => setChosen(null)}>
          <form className="box" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); const list = chosen; setChosen(null); void addFiles(list, about); }}>
            <h2>{chosen.length === 1 ? chosen[0].name : `${chosen.length} files`}</h2>
            <div className="hint">Say what {chosen.length === 1 ? "it is" : "they are"}, typed or written with the Pencil. Or leave it empty: it is read and sorted either way.</div>
            <label><span className="label">What is it? (optional)</span>
              <input className="field" autoFocus value={about} onChange={(e) => setAbout(e.target.value)} placeholder="e.g. bio lab handout, chapter 6" autoComplete="off" /></label>
            <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}><button type="button" className="btn plain" onClick={() => setChosen(null)}>Cancel</button><button className="btn go">Add</button></div>
          </form>
        </div>
      )}
      {penField && (
        <div className={"handpad-float" + (writingRequest ? " request-pad" : "")} onPointerUp={(e) => {
          // If opened by finger, expand on the first Pencil lift, not underneath a moving tip.
          if (writingRequest && e.pointerType === "pen" && (e.target as Element).matches(".surface")) setPencilRequest(true);
        }}>
          <HandPad label={nameOf(penField)} onClose={() => setPenField(null)}
            onText={(t) => { if (!typeInto(penField, t) || penField === askBox.current) setPenField(null); }}
            onEnter={() => { const f = penField; if (f.form) f.form.requestSubmit(); else f.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); setPenField(null); }} />
        </div>
      )}
      {sheet && <SettingsSheet first={first} onClose={closeSheet} onAdd={() => { closeSheet(); setStatus({ text: "Scan photographs a page; + Add takes any file. Both are at the top." }); }} />}
      {scanning && <Scanner onClose={() => setScanning(false)} onSaved={(ids) => {
        setScanning(false); setMode("board");
        setStatus({ text: `Scanned ${ids.length} page${ids.length === 1 ? "" : "s"}, read ${ids.length === 1 ? "it" : "them"} and filed ${ids.length === 1 ? "it" : "them"}.` });
        window.setTimeout(() => handle.current?.focus(ids), 200);
      }} />}
    </div>
  );
}
