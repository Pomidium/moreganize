// Numeric column adapter. Index zero is reserved for missing IDs.
import {unionRows} from './policy.generated.ts';
export class Slots {
  readonly keys = new Map<string,number>();
  id(key:string) {
    let n = this.keys.get(key);
    if (n === undefined) { n = this.keys.size + 1; this.keys.set(key,n); }
    return n;
  }
  get size() { return this.keys.size + 1; }
}

// A single Truss set operation for merging logs and selecting unsent changes.
export function unseen<T>(rows:T[], key:(item:T)=>string, known:{has(id:string):boolean}) {
  const slots = new Slots();
  const ids = Uint32Array.from(rows,item=>slots.id(key(item)));
  const seen = new Uint8Array(slots.size);
  for (const [id,k] of slots.keys) seen[k] = Number(known.has(id));
  const selected = new Uint32Array(rows.length);
  const used = unionRows(ids,seen,selected);
  return Array.from(selected.subarray(0,used),i=>rows[i]);
}
