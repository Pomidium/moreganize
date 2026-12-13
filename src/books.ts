import { get, set } from 'idb-keyval';
import { titleOf } from '../kernel/find.ts';
import type { State } from '../kernel/log.ts';
import { getBlob } from './store.ts';
import { isBook, pageNumber, searchPages, type Book, type Hit } from './pages.ts';
import { readPdf } from './text.ts';

const key = (id:string) => 'mg.pdf.pages.1:' + id;
export const cachedBook=(id:string)=>get<Book>(key(id)).catch(()=>undefined);
export const saveBook = (id:string, book:Book) => set(key(id),book);
export async function pdfBytes(id:string) {
  const blob = await getBlob(id);
  if (!(blob instanceof Blob)) throw Error('PDF not on this device. Add the original file again.');
  return blob.arrayBuffer();
}
export async function indexBook(id:string, bytes?:ArrayBuffer, progress?:(done:number,total:number)=>void) {
  const cached = await cachedBook(id);
  if (cached) return cached;
  const book = await readPdf(bytes ?? await pdfBytes(id),progress);
  await saveBook(id,book).catch(() => {});
  return book;
}
export async function searchBooks(state:State, query:string) {
  const hits: Hit[] = [];
  let unavailable = 0, pending = 0, count = 0;
  if (/\bnotebook\b/i.test(query)) return {hits,unavailable,pending,count};
  for (const n of state.nodes.values()) if (isBook(n)) {
    count++;
    try {
      const book = await indexBook(n.id);
      pending += book.pending.length;
      hits.push(...searchPages(book,n.id,titleOf(state,n),query,true).slice(0,4));
    } catch { unavailable++; }
  }
  hits.sort((a,b) => b.score-a.score);
  const best = pageNumber(query) ? hits.filter(h=>h.score===hits[0].score) : hits;
  return {hits:best.slice(0,6),unavailable,pending,count};
}
