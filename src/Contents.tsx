import { useMemo, useState } from 'react';
import type { Op, State } from '../kernel/log.ts';
import { titleOf } from '../kernel/find.ts';
import { handoutsForSheet, indexNotebookSheets, type SheetHandout } from '../kernel/notebookIndex.ts';
import { world } from "./world.ts";
import { placeNew, pagesOf, posField } from './agent.ts';
import { commit } from './store.ts';
import './contents.css';

type PageEntry = {
  id: string;
  num: number;
  pageTitle: string;
  section: string;
  effectiveSection: string;
  bookmarked: boolean;
  handouts: SheetHandout[];
  inkText: string;
  haystack: string;
};

const FILE_KINDS = new Set(['file', 'scan', 'doc']);

function extractInkText(state: State, pageId: string): string[] {
  const out: string[] = [];
  for (const [k, v] of state.fields.get(pageId) ?? []) {
    if (!k.startsWith('ink:') || !v) continue;
    try {
      const el = JSON.parse(v) as {
        type?: string;
        isDeleted?: boolean;
        text?: string;
        customData?: { node?: string };
      };
      if (el?.type === 'text' && !el.isDeleted && !el.customData?.node && typeof el.text === 'string') {
        const clean = el.text.replace(/\s+/g, ' ').trim();
        if (clean) out.push(clean);
      }
    } catch { /* ignore malformed ink JSON */ }
  }
  return out;
}

export function Contents({
  state,
  nb,
  board,
  turn,
  pinned,
  close,
}: {
  state: State;
  nb: string;
  board: string;
  pinned: (id:string)=>void;
  turn: (page?: string) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState('');
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSection, setDraftSection] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const [fileQuery, setFileQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const nbNode = state.nodes.get(nb);
  const nbTitle = nbNode ? titleOf(state, nbNode) : 'Notebook';
  const pages = useMemo(() => pagesOf(state, nb), [state, nb]);

  const entries = useMemo<PageEntry[]>(() => {
    const { placements, handwriting } = indexNotebookSheets(state, pages, { includeHandwriting: true });

    let currentSection = '';
    return pages.map((id, i) => {
      const num = i + 1;
      const fields = state.fields.get(id);
      const pageTitle = (fields?.get('pageTitle') ?? '').trim();
      const section = (fields?.get('section') ?? '').trim();
      if (section) currentSection = section;
      const bookmarked = fields?.get('bookmark') === '1';
      const handouts = handoutsForSheet(state, placements.get(id));
      const inkParts = [...new Set([...extractInkText(state, id), ...(handwriting.get(id) ?? [])])];
      const inkText = inkParts.join(' · ');
      const haystack = [
        String(num),
        'page ' + num,
        pageTitle,
        section,
        currentSection,
        ...handouts.map((h) => h.title),
        inkText,
      ]
        .join(' ')
        .toLowerCase();
      return { id, num, pageTitle, section, effectiveSection: currentSection, bookmarked, handouts, inkText, haystack };
    });
  }, [state, pages]);

  const bookmarkCount = useMemo(() => entries.filter((e) => e.bookmarked).length, [entries]);

  const visible = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return entries.filter((e) => {
      if (onlyBookmarks && !e.bookmarked) return false;
      return terms.every((t) => e.haystack.includes(t));
    });
  }, [entries, query, onlyBookmarks]);

  const libraryFiles = useMemo(() => {
    if (!pinOpen) return [];
    const terms = fileQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const key = posField(board);
    const items: { id: string; title: string; kind: string; pinned: boolean }[] = [];
    for (const [id, n] of state.nodes) {
      if (!FILE_KINDS.has(n.kind)) continue;
      const title = titleOf(state, n) || n.meta.name || '(untitled)';
      if (terms.length) {
        const hay = `${title} ${n.meta.name ?? ''} ${n.kind}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) continue;
      }
      items.push({ id, title, kind: n.kind, pinned: !!state.fields.get(id)?.get(key) });
    }
    return items.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
  }, [state, board, fileQuery, pinOpen]);

  const currentNum = pages.indexOf(board) + 1;
  const canPin = !!board && state.nodes.has(board);

  const startEdit = (entry: PageEntry) => {
    if (editing === entry.id) {
      setEditing(null);
      return;
    }
    setEditing(entry.id);
    setDraftTitle(entry.pageTitle);
    setDraftSection(entry.section);
  };

  const saveEdit = (entry: PageEntry) => {
    const nextTitle = draftTitle.trim();
    const nextSection = draftSection.trim();
    const ops: Op[] = [];
    if (nextTitle !== entry.pageTitle) ops.push({ op: 'set', node: entry.id, field: 'pageTitle', value: nextTitle });
    if (nextSection !== entry.section) ops.push({ op: 'set', node: entry.id, field: 'section', value: nextSection });
    if (ops.length) commit('user', ops);
    setEditing(null);
  };

  const toggleBookmark = (entry: PageEntry) => {
    commit('user', [{ op: 'set', node: entry.id, field: 'bookmark', value: entry.bookmarked ? '' : '1' }]);
  };

  const pinFile = (fileId: string, title: string) => {
    if (!canPin) return;
    const key = posField(board);
    if (state.fields.get(fileId)?.get(key)) return;
    const target = world.board() === board ? world : {...world, board:()=>board, anchor:()=>({x:0,y:0})};
    commit('user',placeNew(target,[fileId]));
    pinned(fileId);
    setNotice(currentNum > 0 ? `Pinned “${title}” to page ${currentNum}.` : `Pinned “${title}” to current sheet.`);
  };

  const downloadPDF = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    setPdfError('');
    try {
      const mod = await import('./notebookPDF.ts');
      await mod.exportNotebookPDF(state, nb);
    } catch (err) {
      setPdfError(err instanceof Error && err.message ? err.message : 'Could not export notebook PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  const jump = (pageId?: string) => {
    turn(pageId);
    close();
  };

  let lastSection = '';

  return (
    <div
      className="sheet contents-sheet"
      onClick={close}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          if (editing) setEditing(null);
          else close();
        }
      }}
    >
      <aside
        className="contents-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Contents of ${nbTitle}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="contents-head">
          <div className="contents-head-main">
            <span className="label">Notebook contents</span>
            <h2>{nbTitle}</h2>
            <div className="contents-meta">
              {pages.length} {pages.length === 1 ? 'page' : 'pages'}
              {bookmarkCount > 0 ? ` · ${bookmarkCount} bookmarked` : ''}
            </div>
          </div>
          <button type="button" className="btn plain" aria-label="Close contents" onClick={close}>
            Close
          </button>
        </header>

        <div className="contents-controls">
          <input
            type="search"
            className="field"
            aria-label="Search notebook pages"
            placeholder="Search pages, handouts, indexed writing…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <div className="contents-actions">
            <button
              type="button"
              className={'btn' + (onlyBookmarks ? ' on' : '')}
              aria-pressed={onlyBookmarks}
              onClick={() => setOnlyBookmarks((v) => !v)}
            >
              Bookmarks{bookmarkCount > 0 ? ` (${bookmarkCount})` : ''}
            </button>
            <button
              type="button"
              className={'btn' + (pinOpen ? ' on' : '')}
              aria-expanded={pinOpen}
              disabled={!canPin}
              onClick={() => {
                setPinOpen((v) => !v);
                setNotice('');
              }}
            >
              Pin file
            </button>
            <button
              type="button"
              className="btn"
              aria-label="Download PDF"
              title="Print notebook pages with a list of pinned items, not their contents"
              disabled={pdfBusy || !pages.length}
              onClick={() => void downloadPDF()}
            >
              {pdfBusy ? (
                <>
                  <span className="spin" aria-hidden="true" /> Exporting…
                </>
              ) : (
                'Download PDF'
              )}
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="contents-alert" role="alert">
            <span>{pdfError}</span>
            <button type="button" className="btn plain" aria-label="Dismiss PDF error" onClick={() => setPdfError('')}>
              ×
            </button>
          </div>
        )}

        {notice && (
          <div className="contents-notice" role="status">
            <span>{notice}</span>
            <button type="button" className="btn plain" aria-label="Dismiss notice" onClick={() => setNotice('')}>
              ×
            </button>
          </div>
        )}

        {pinOpen && canPin && (
          <section className="contents-pin" aria-label="Pin library file to current sheet">
            <div className="row spread">
              <span className="label">
                Pin to {currentNum > 0 ? `page ${currentNum}` : 'current sheet'}
              </span>
              <button type="button" className="btn plain" onClick={() => setPinOpen(false)}>
                Done
              </button>
            </div>
            <input
              type="search"
              className="field"
              aria-label="Search library files"
              placeholder="Filter library files…"
              value={fileQuery}
              onChange={(e) => setFileQuery(e.target.value)}
            />
            {!libraryFiles.length ? (
              <p className="empty">No library files match.</p>
            ) : (
              <ul className="contents-pin-list">
                {libraryFiles.slice(0, 40).map((f) => (
                  <li key={f.id}>
                    <div className="contents-pin-info">
                      <span className="contents-pin-title">{f.title}</span>
                      <span className="label">{f.kind}</span>
                    </div>
                    <button
                      type="button"
                      className={'btn' + (f.pinned ? ' plain' : '')}
                      disabled={f.pinned}
                      aria-label={f.pinned ? `${f.title} pinned to current sheet` : `Pin ${f.title} to current sheet`}
                      onClick={() => pinFile(f.id, f.title)}
                    >
                      {f.pinned ? 'Pinned' : 'Pin'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <div className="contents-list" role="list" aria-label="Notebook pages">
          {!pages.length && (
            <div className="contents-empty">
              <p className="empty">This notebook has no pages yet.</p>
              <button type="button" className="btn go" onClick={() => jump()}>
                + New page
              </button>
            </div>
          )}

          {pages.length > 0 && !visible.length && (
            <div className="contents-empty">
              <p className="empty">No pages match your filter.</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setQuery('');
                  setOnlyBookmarks(false);
                }}
              >
                Clear filters
              </button>
            </div>
          )}

          {visible.map((entry) => {
            const showSection =
              (entry.section && entry.section !== lastSection) ||
              (!entry.section && entry.effectiveSection && entry.effectiveSection !== lastSection);
            const sectionLabel = entry.section || entry.effectiveSection;
            if (sectionLabel) lastSection = sectionLabel;
            const isCurrent = entry.id === board;
            const isEditing = editing === entry.id;

            return (
              <div key={entry.id} className="contents-group" role="listitem">
                {showSection && (
                  <div className="contents-section" aria-label={`Section ${sectionLabel}`}>
                    <span>{sectionLabel}</span>
                  </div>
                )}
                <div className={'contents-row' + (isCurrent ? ' current' : '')}>
                  <button
                    type="button"
                    className="contents-jump"
                    aria-current={isCurrent ? 'page' : undefined}
                    aria-label={`Go to page ${entry.num}${entry.pageTitle ? ': ' + entry.pageTitle : ''}`}
                    onClick={() => jump(entry.id)}
                  >
                    <span className="contents-num">{entry.num}</span>
                    <span className="contents-body">
                      <span className="contents-title-line">
                        <strong className={entry.pageTitle ? '' : 'untitled'}>
                          {entry.pageTitle || `Page ${entry.num}`}
                        </strong>
                        {isCurrent && <span className="contents-badge">Current</span>}
                      </span>
                      {entry.handouts.length > 0 && (
                        <span className="contents-handouts">
                          {entry.handouts.map((h) => (
                            <span key={h.id} className="contents-handout">
                              {h.title}
                            </span>
                          ))}
                        </span>
                      )}
                      {entry.inkText && <span className="contents-ink">{entry.inkText}</span>}
                    </span>
                  </button>
                  <div className="contents-row-tools">
                    <button
                      type="button"
                      className={'contents-icon' + (entry.bookmarked ? ' marked' : '')}
                      aria-pressed={entry.bookmarked}
                      aria-label={
                        entry.bookmarked ? `Remove bookmark on page ${entry.num}` : `Bookmark page ${entry.num}`
                      }
                      title={entry.bookmarked ? 'Remove bookmark' : 'Bookmark page'}
                      onClick={() => toggleBookmark(entry)}
                    >
                      {entry.bookmarked ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      className={'contents-icon' + (isEditing ? ' active' : '')}
                      aria-expanded={isEditing}
                      aria-label={`Edit page ${entry.num}`}
                      title="Edit title and section"
                      onClick={() => startEdit(entry)}
                    >
                      ✎
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <form
                    className="contents-edit"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveEdit(entry);
                    }}
                  >
                    <label>
                      <span className="label">Page title</span>
                      <input
                        className="field"
                        aria-label="Page title"
                        placeholder={`Page ${entry.num}`}
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        autoFocus
                      />
                    </label>
                    <label>
                      <span className="label">Section divider</span>
                      <input
                        className="field"
                        aria-label="Section divider"
                        placeholder="Start a section on this page…"
                        value={draftSection}
                        onChange={(e) => setDraftSection(e.target.value)}
                      />
                    </label>
                    <div className="row spread">
                      <button type="button" className="btn plain" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                      <button type="submit" className="btn go">
                        Save
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>

        <footer className="contents-foot">
          <button type="button" className="btn go" onClick={() => jump()}>
            + New page
          </button>
        </footer>
      </aside>
    </div>
  );
}
