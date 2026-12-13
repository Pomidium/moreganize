import {pageScore} from '../kernel/policy.generated.ts';
import { words } from '../kernel/find.ts';
import type { Node } from '../kernel/log.ts';

export const isBook = (n: Node) => (n.kind === 'file' || n.kind === 'scan') && (n.meta.type === 'application/pdf' || /\.pdf$/i.test(n.meta.name));
export type Book = { pages: string[]; pending: number[]; labels: string[] | null };
export type Hit = { id: string; title: string; page: number; snippet: string; score: number; image?:boolean; preview?:string };
const filler = new Set('a an and are at can could cover discuss mention contain talk about section chapter book do doe does find for from get give go how i in is it look me my of on open page pdf please show take tell textbook that the this to up what where which with you'.split(' '));
export const pageNumber = (q: string) => /\b(?:page|pg|p)\.?\s*#?\s*(\d+)\b/i.exec(q)?.[1];

export function searchPages(book: Book, id: string, title: string, query: string, ask = false): Hit[] {
  const requested = ask && pageNumber(query);
  const terms = [...new Set(words(requested ? query.replace(/\b(?:page|pg|p)\.?\s*#?\s*\d+\b/i, '') : query))]
    .filter(t => !ask || !filler.has(t));
  const titleWords = new Set(words(title));
  if (requested) {
    const label = book.labels?.indexOf(requested) ?? -1;
    const page = label >= 0 ? label + 1 : Number(requested);
    if (page < 1 || page > book.pages.length) return [];
    return [{id,title,page,snippet:book.pages[page-1].slice(0,110),score:1 + terms.filter(t => titleWords.has(t)).length}];
  }
  const topic = terms.filter(t => !ask || !titleWords.has(t));
  if (!topic.length && ask && /\b(?:which|what) page/i.test(query)) topic.push(...terms);
  if (!topic.length) return [];
  const hits: Hit[] = [];
  const phrase = query.toLowerCase().trim().replace(/\s+/g,' ');
  for (const [i,raw] of book.pages.entries()) {
    const text = raw.replace(/\s+/g,' '), lower = text.toLowerCase();
    const positions = topic.map(t => lower.indexOf(t)).filter(p => p >= 0);
    if (!positions.length) continue;
    const exact = lower.indexOf(phrase);
    const tokens = new Set(words(text));
    const count = topic.filter(t => tokens.has(t)).length;
    const at = exact >= 0 ? exact : Math.min(...positions);
    const score = pageScore(count,topic.length,terms.length-topic.length,at,exact>=0,ask);
    if (!score) continue;
    const start = Math.max(0, at - 35);
    hits.push({id,title,page:i+1,score,snippet:(start ? '…' : '') + text.slice(start,start+110) + (text.length > start+110 ? '…' : '')});
  }
  return hits.sort((a,b) => b.score - a.score || a.page - b.page);
}

// Prefer a real heading over camera, scanner and generated download names.
export function fileTitle(filename: string, text: string) {
  const base = filename.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
  if (!/^(?:(?:img|dsc|scan(?:ned)?|download|document|untitled|file|screenshot|photo|image|pdf)\b[\d ().:-]*|[\d .:-]+|[a-f\d ]{20,})$/i.test(base)) return base;
  return text.split('\n').map(s => s.trim()).find(s => s.length <= 72 && /[a-z]{3}/i.test(s) && !/^(?:name|date|page|copyright|https?)\b/i.test(s)) || base;
}

export const isTextBook = (n: Node) => n.kind === 'file' && !isBook(n) &&
  (/^text\/|json|csv|markdown/.test(n.meta.type) || /\.(txt|md|csv|json)$/i.test(n.meta.name));

// Stable breaks across screen sizes. Use the original file, not the abbreviated search text.
export function textPages(text: string) {
  const pages: string[] = [];
  for (const section of text.split('\f')) {
    let start = 0;
    while (section.length-start > 1400) {
      const limit = start+1400;
      const tail = section.slice(limit-280,limit);
      const newline = tail.lastIndexOf('\n');
      const cut = newline >= 0 ? newline : tail.lastIndexOf(' ');
      let end = cut >= 0 ? limit-tail.length+cut+1 : limit;
      if (/[\uD800-\uDBFF]/.test(section[end-1])) end--;
      pages.push(section.slice(start,end));
      start = end;
    }
    pages.push(section.slice(start));
  }
  return pages;
}

export const isImageFile = (n: Node) => (n.kind==='file'||n.kind==='scan') && /^image\//.test(n.meta.type);
