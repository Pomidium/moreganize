import { useEffect, useRef, useState, type RefObject } from "react";
import type { State } from "../kernel/log.ts";
import { coverOps, nextSheet, notebookParent, pagesOf, posField } from "./agent.ts";
import type { BoardHandle } from "./Board.tsx";
import { commit, now } from "./store.ts";
import { useFlip } from "./useFlip.ts";
import { world } from "./world.ts";

type Options = {
  state: State;
  board: string;
  mode: "board" | "graph";
  boardHandle: RefObject<BoardHandle | null>;
  onClearSelection: () => void;
  onShowBoard: () => void;
  onStopDrawing: () => void;
};

// Notebooks: the page in front, its neighbours, a fresh page, and inline desk view.
export function useNotebook({
  state,
  board,
  mode,
  boardHandle,
  onClearSelection,
  onShowBoard,
  onStopDrawing,
}: Options) {
  const here = state.nodes.get(board);
  const nb = here?.meta.notebook;
  const [unfolded, unfold] = useState<string>();
  const [contents, showContents] = useState(false);
  const desk = mode === "board" && !nb && unfolded && state.fields.get(unfolded)?.get(posField(board)) ? unfolded : undefined;
  const activeBook = nb || desk;
  const pages = activeBook ? pagesOf(state, activeBook) : [];
  const lastSheet = desk && state.fields.get(desk)?.get("at");
  const sheetId = desk ? (lastSheet && pages.includes(lastSheet) ? lastSheet : pages[0]) : board;
  const pageAt = pages.indexOf(sheetId);
  const deskHandle = useRef<BoardHandle | null>(null);

  useEffect(() => {
    unfold(undefined);
    showContents(false);
  }, [mode, board]);

  const openHere = (id: string) => {
    const snapshot = now().state;
    if (!pagesOf(snapshot, id).length) {
      const node = nextSheet(snapshot, id);
      commit("user", [{ op: "add", node }, { op: "set", node: id, field: "at", value: node.id }]);
    }
    onClearSelection();
    unfold(id);
  };

  // Full-page and on-board views use the same sheets; only full-page navigates.
  const browse = () => {
    (desk ? deskHandle : boardHandle).current?.flush();
    showContents(true);
  };

  const parent = notebookParent(state, board);
  const writing = !!nb && mode === "board";

  const turn = (to?: string) => {
    if (!activeBook || !state.nodes.has(activeBook)) return;
    const made = to ? undefined : nextSheet(now().state, activeBook);
    const page = to || made!.id;
    onClearSelection();
    commit("user", [
      ...(made ? [{ op: "add" as const, node: made }] : []),
      { op: "set", node: activeBook, field: "at", value: page },
      ...(desk ? [] : [{ op: "set" as const, node: "app", field: "board", value: page }]),
    ]);
  };

  const flip = (direction: -1 | 1) => {
    if (pageAt < 0 || pageAt + direction < 0) return;
    turn(pages[pageAt + direction]);
  };

  const swipe = useFlip(flip);

  const closeNotebook = () => {
    if (!nb) return;
    onClearSelection();
    onStopDrawing();
    commit("user", [...coverOps(world, nb), { op: "set", node: "app", field: "board", value: parent }]);
  };

  const openNotebook = (id: string) => {
    const snapshot = now().state;
    const existing = pagesOf(snapshot, id);
    const last = snapshot.fields.get(id)?.get("at");
    const made = existing.length ? undefined : nextSheet(snapshot, id);
    const to = last && existing.includes(last) ? last : existing[0] || made!.id;
    commit("user", [
      ...coverOps(world, id),
      ...(made ? [{ op: "add" as const, node: made }] : []),
      { op: "set", node: id, field: "at", value: to },
      { op: "set", node: "app", field: "board", value: to },
    ]);
    onClearSelection();
    onShowBoard();
  };

  useEffect(() => {
    if (!writing && !desk) return;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable=true]")) return;
      if (document.querySelector(".sheet,.book-reader,.scanner,.panel,.dropdown-menu,.excalidraw-textEditorContainer textarea")) return;
      if (e.key !== "PageUp" && e.key !== "PageDown") return;
      e.preventDefault();
      e.stopPropagation();
      flip(e.key === "PageUp" ? -1 : 1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  return {
    nb,
    desk,
    activeBook,
    pages,
    sheetId,
    pageAt,
    parent,
    writing,
    contents,
    swipe,
    openHere,
    closeDesk: () => unfold(undefined),
    browse,
    closeContents: () => showContents(false),
    turn,
    flip,
    openNotebook,
    closeNotebook,
    setDeskHandle: (h: BoardHandle | null) => {
      deskHandle.current = h;
    },
    flushDesk: () => deskHandle.current?.flush(),
    focusSheetCard: (id: string) => (desk ? deskHandle : boardHandle).current?.focus([id]),
  };
}
