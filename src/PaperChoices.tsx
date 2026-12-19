import { useEffect, useMemo, useRef, useState } from 'react';
import type { Node, State } from '../kernel/log.ts';
import { aboutOf, dateOf, titleOf } from '../kernel/find.ts';
import { isBook, isImageFile } from './pages.ts';
import { getBlob } from './store.ts';
import { openPdf, type Pdf } from './text.ts';
import './paperChoices.css';

const PAGE_SIZE = 3;

const sameYearFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const otherYearFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function formatDate(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return d.getFullYear() === new Date().getFullYear() ? sameYearFmt.format(d) : otherYearFmt.format(d);
}

function badgeFor(node: Node): string {
  if (isBook(node)) return node.meta.pages ? `PDF · ${node.meta.pages}p` : 'PDF';
  if (node.kind === 'scan') return 'Scan';
  if (isImageFile(node)) return 'Photo';
  return node.kind === 'file' ? 'File' : '';
}

function ChoiceThumb({ id, node }: { id: string; node: Node }) {
  const isPdf = isBook(node);
  const isImage = isImageFile(node);
  const badge = badgeFor(node);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'image' | 'pdf' | 'missing'>('loading');

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    let pdfDoc: Pdf | null = null;
    let cancelRender: (() => void) | null = null;

    setImgUrl(null);
    setStatus('loading');

    void (async () => {
      const blob = await getBlob(id);
      if (!active) return;
      if (!(blob instanceof Blob)) {
        setStatus('missing');
        return;
      }

      const pdf = isPdf || blob.type === 'application/pdf';
      const img = !pdf && (isImage || blob.type.startsWith('image/'));

      if (img) {
        objectUrl = URL.createObjectURL(blob);
        setImgUrl(objectUrl);
        setStatus('image');
        return;
      }

      if (pdf) {
        const bytes = await blob.arrayBuffer();
        if (!active) return;
        pdfDoc = await openPdf(bytes);
        if (!active) {
          void pdfDoc.loadingTask.destroy();
          pdfDoc = null;
          return;
        }
        const page = await pdfDoc.getPage(1);
        if (!active) {
          page.cleanup();
          return;
        }
        try {
          const canvas = canvasRef.current;
          if (!canvas || !active) return;
          const base = page.getViewport({ scale: 1 });
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = Math.min(340, Math.max(180, Math.round(210 * dpr)));
          const scale = Math.min(2, targetW / Math.max(base.width, 1), 640 / Math.max(base.height, 1));
          const viewport = page.getViewport({ scale });
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          const task = page.render({ canvas, viewport });
          cancelRender = () => task.cancel();
          await task.promise;
          cancelRender = null;
          if (active) setStatus('pdf');
        } finally {
          page.cleanup();
          const done = pdfDoc;
          pdfDoc = null;
          if (done) void done.loadingTask.destroy();
        }
        return;
      }

      setStatus('missing');
    })().catch(() => {
      if (active) setStatus('missing');
    });

    return () => {
      active = false;
      cancelRender?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (pdfDoc) {
        void pdfDoc.loadingTask.destroy();
        pdfDoc = null;
      }
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [id, isPdf, isImage]);

  return (
    <span className={`paper-choice-thumb${status === 'loading' ? ' loading' : ''}`} aria-hidden="true">
      {status === 'image' && imgUrl && (
        <img
          className="paper-choice-media"
          src={imgUrl}
          alt=""
          decoding="async"
          onError={() => setStatus('missing')}
        />
      )}
      <canvas
        ref={canvasRef}
        className="paper-choice-media paper-choice-canvas"
        hidden={status !== 'pdf'}
      />
      {(status === 'missing' || status === 'loading') && (
        <span className="paper-choice-fallback">
          <span className="paper-choice-sheet">
            <i />
            <i />
            <i />
          </span>
          {status === 'missing' && (
            <span className="paper-choice-missing">{badge || 'Sheet'}</span>
          )}
        </span>
      )}
      {badge && <span className="paper-choice-badge">{badge}</span>}
    </span>
  );
}

export function PaperChoices({
  state,
  choices,
  choose,
}: {
  state: State;
  choices: { id: string; why: string }[];
  choose: (id: string) => void;
}) {
  const items = useMemo(
    () =>
      choices
        .map((c) => {
          const node = state.nodes.get(c.id);
          return node ? { id: c.id, why: c.why.trim(), node } : null;
        })
        .filter((x): x is { id: string; why: string; node: Node } => x !== null),
    [state, choices],
  );

  const listKey = useMemo(() => items.map((i) => i.id).join('\0'), [items]);
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(0);
  }, [listKey]);

  if (!items.length) return null;

  const totalPages = Math.ceil(items.length / PAGE_SIZE);
  const safePage = Math.min(page, totalPages - 1);
  const start = safePage * PAGE_SIZE;
  const visible = items.slice(start, start + PAGE_SIZE);

  return (
    <div className="paper-choices" role="region" aria-label="Matching papers">
      <div className="paper-choices-grid">
        {visible.map(({ id, why, node }) => {
          const title = titleOf(state, node) || node.meta.name || 'Untitled';
          const date = formatDate(dateOf(state, node));
          const repeated=items.some(i=>i.id!==id&&titleOf(state,i.node)===title);
          const detail=aboutOf(state,node)||(!node.meta.index&&node.text.slice(0,500).split(/\n/).map(x=>x.trim()).find(x=>
            x!==title&&/[a-z]{3}/i.test(x)&&!/^((name|period|teacher|date|page)\b|©)/i.test(x)&&!items.some(i=>i.id!==id&&i.node.text.slice(0,500).includes(x))));
          const label=detail&&(repeated||/^((scan|photo|image|img)[ _-]*\d*|untitled)/i.test(title))?detail:title;
          return (
            <button
              key={id}
              type="button"
              className="paper-choice"
              data-choice={id}
              onClick={() => choose(id)}
            >
              <ChoiceThumb id={id} node={node} />
              <span className="paper-choice-body">
                <span className="paper-choice-title" title={title}>{label}</span>
                {why && <span className="paper-choice-why">{why}</span>}
                {date && <span className="paper-choice-date">{date}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {totalPages > 1 && (
        <div className="paper-choices-pager">
          <button
            type="button"
            className="btn plain paper-choices-nav"
            aria-label="Previous matches"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Prev
          </button>
          <span className="paper-choices-count" aria-live="polite">
            {start + 1}–{Math.min(start + PAGE_SIZE, items.length)} of {items.length}
          </span>
          <button
            type="button"
            className="btn plain paper-choices-nav"
            aria-label="Next matches"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
