import { useEffect, useRef, useState } from "react";
import { MainMenu } from "@excalidraw/excalidraw";
import { find } from "../kernel/find.ts";
import { ask, boardTitle, HOME, posField, CARD } from "./agent.ts";
import { Board, Graph, type BoardHandle, type Picked } from "./Board.tsx";
import { Detail, Due, SettingsSheet, dueNow, suggestions } from "./Panels.tsx";
import { Scanner } from "./Scanner.tsx";
import { GoogleStatus } from "./Google.tsx";
import { commit, useStore, settings, field, now } from "./store.ts";
import { world, bringFile, currentBoard } from "./world.ts";

type Status = { text: string; batch?: string; error?: boolean };

export function App() {
  const { state, index } = useStore();
  const board = field(state, "app", "board") || HOME;
  const [mode, setMode] = useState<"board" | "graph">("board");
  const [picked, setPicked] = useState<Picked>({ ink: [] });
  const [open, setOpen] = useState<string | null>(null);
  const [due, setDue] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [hushed, setHushed] = useState("");
  const [narrow, setNarrow] = useState(() => window.innerWidth < 1000);
  useEffect(() => { const f = () => setNarrow(window.innerWidth < 1000); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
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
        const out = await ask(world, q, image ? { data: image, mime: "image/png" } : undefined);
        setStatus({ text: out.status, batch: now().log.size && [...now().log.values()].some((e) => e.batch === out.batch) ? out.batch : undefined });
        if (out.shown.length) { setMode("board"); handle.current?.focus(out.shown); }
        setText("");
      }
    } catch (e) { setStatus({ text: e instanceof Error ? e.message : String(e), error: true }); }
    setBusy(false);
  };

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    const ids: string[] = [];
    for (const f of [...list]) ids.push(await bringFile(f));
    setBusy(false);
    setStatus({ text: `Added ${ids.length} and sorted ${ids.length === 1 ? "it" : "them"}.` });
    handle.current?.focus(ids);
  };

  const r = dueNow(state);
  const dueCount = r.overdue.length + r.today.length;
  const nSugg = suggestions(state).length;
  const parts = [r.overdue.length && `${r.overdue.length} overdue`, r.today.length && `${r.today.length} due today`, nSugg && `${nSugg} suggested`].filter(Boolean) as string[];
  const nudge = parts.join(" · "); // what the app says without being asked: said again only when it changes
  const boards = [...state.nodes.values()].filter((n) => n.kind === "board");
  const top = (
    <div className={"top" + (narrow ? " own" : "")}>
      <span className="title" style={{ marginRight: 4 }}>{mode === "graph" ? "graph" : boardTitle(state, board)}</span>
      <button className="btn" onClick={() => setScanning(true)}>Scan</button>
      <button className="btn" onClick={() => files.current?.click()}>+ Add</button>
      <button className={"btn" + (mode === "graph" ? " on" : "")} onClick={() => setMode(mode === "graph" ? "board" : "graph")}>Graph</button>
      <button className={"btn" + (due ? " on" : "")} onClick={() => setDue(!due)}>Due{dueCount > 0 && <span className="count">{dueCount}</span>}</button>
      <GoogleStatus />
    </div>
  );
  const menu = (
    <>
      <MainMenu.Item onSelect={() => commit("user", [{ op: "set", node: "app", field: "board", value: HOME }])}>Board: home</MainMenu.Item>
      {boards.map((b) => <MainMenu.Item key={b.id} onSelect={() => commit("user", [{ op: "set", node: "app", field: "board", value: b.id }])}>Board: {b.title}</MainMenu.Item>)}
      <MainMenu.Separator />
      <MainMenu.Item onSelect={() => setSheet(true)}>Settings</MainMenu.Item>
    </>
  );

  return (
    <div className={"app" + (picked.node ? " card-picked" : "") + (narrow ? " narrow" : "")} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void addFiles(e.dataTransfer.files); } }}>
      <div className="stage">
        {mode === "board"
          ? <Board board={board} state={state} onPick={setPicked} handle={(h) => { handle.current = h; }} top={narrow ? null : top} menu={menu} />
          : <Graph state={state} onPick={setOpen} top={narrow ? null : top} />}
      </div>
      {narrow && top}
      {due && <Due state={state} onClose={() => setDue(false)} onShow={showOnBoard} />}
      {open && state.nodes.has(open) && <Detail id={open} state={state} onClose={() => setOpen(null)} onShow={showOnBoard} />}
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
          <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask for anything you have, or say what to do with it" enterKeyHint="send" autoComplete="off" autoCorrect="off" spellCheck={false} inputMode="text" />
          {picked.ink.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => void submit(true)}>Ask what I wrote</button>}
          <button className="btn go" disabled={busy || !text.trim()}>{busy ? <span className="spin" /> : "Ask"}</button>
        </form>
      </div>
      <input ref={files} type="file" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
      {sheet && <SettingsSheet onClose={() => setSheet(false)} />}
      {scanning && <Scanner onClose={() => setScanning(false)} onSaved={(ids) => {
        setScanning(false); setMode("board");
        setStatus({ text: `Scanned ${ids.length} page${ids.length === 1 ? "" : "s"}, read ${ids.length === 1 ? "it" : "them"} and filed ${ids.length === 1 ? "it" : "them"}.` });
        window.setTimeout(() => handle.current?.focus(ids), 200);
      }} />}
    </div>
  );
}
