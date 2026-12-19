// Derived, read-only evidence for recall. Correcting probable OCR substitutions
// here never changes the original text, the title, or the filing decision.
import {aboutOf,titleOf,words} from './find.ts';
import type {State,Node} from './log.ts';

export function foldedWords(text:string){
  const simple=text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  const repaired=simple.replace(/\b(?:[a-z] ){3,}[a-z]\b/g,word=>word.replaceAll(' ',''))
    .replace(/[a-z0-9@|]+/g,word=>{
      if(!/[a-z].*[a-z]/.test(word))return word;
      return word.replace(/[01@|3458]/g,c=>({'0':'o','1':'i','@':'a','|':'i','3':'e','4':'a','5':'s','8':'b'}[c]??c));
    });
  // I/l and rn/m can be visually indistinguishable. Only use these
  // as secondary evidence and never turn numbers or coordinates into words.
  return new Set(words(repaired).map(fold));
}
export const fold=(w:string)=>w.replaceAll('l','i').replaceAll('rn','m');

export function annotationWords(fields?:Map<string,string>){
  const notes:string[]=[];
  for(const [name,value] of fields??[]){
    if(!value)continue;
    if(name.startsWith('paperNote:'))notes.push(value);
    if(!name.startsWith('markup:'))continue;
    // Some sources supply textual annotations. Pen coordinates are not text.
    if(!/^\s*[\[{]/.test(value)){notes.push(value);continue;}
    if(!value.includes('"text"')&&!value.includes('"transcript"'))continue;
    try{const mark=JSON.parse(value);const text=mark?.text??mark?.transcript;if(typeof text==='string')notes.push(text);}catch{/* malformed ink */}
  }
  return notes.join(' ').slice(0,6000);
}

type Related={id:string;title:string;tokens:Set<string>;role:Set<string>};
type Evidence={noisy:Set<string>;body:Set<string>;roots:Set<string>;notes:Set<string>;links:Related[]};
const cache=new WeakMap<State,Map<string,Evidence>>();
export function paperEvidence(s:State){
  const prior=cache.get(s);if(prior)return prior;
  const rows=new Map<string,Evidence>();
  for(const [id,n] of s.nodes){
    const notes=annotationWords(s.fields.get(id));
    const body=foldedWords([titleOf(s,n),aboutOf(s,n),n.text.slice(0,6000)].join(' '));
    const roots=new Set<string>();
    for(const word of body)if(word.length>=6)roots.add(word.slice(0,-1));
    // Broken curves often turn e into c on a photocopy. Keep secondary
    // matches separate so exact spelling always has priority.
    const noisy=new Set([...body].filter(w=>w.length>=5&&w.includes('c')).map(w=>w.replaceAll('c','e')));
    rows.set(id,{body,noisy,roots,notes:foldedWords(notes),links:[]});
  }
  function link(from:string,n:Node|undefined,label:string){
    const row=rows.get(from);if(!n||!row||n.id===from||row.links.length>=40)return;
    if(s.fields.get(from)?.get('dismiss:'+n.id)==='1'||s.fields.get(n.id)?.get('dismiss:'+from)==='1')return;
    const title=titleOf(s,n);
    const extra=n.kind==='scan'||n.kind==='file'?'':n.text.slice(0,600);
    const tokens=foldedWords([title,n.meta.course,n.meta.sender,aboutOf(s,n),extra].join(' '));
    row.links.push({id:n.id,title,tokens,role:foldedWords(label.replace(/[-_]/g,' '))});
    if(n.kind==='handwriting')for(const w of rows.get(n.id)!.body)row.notes.add(w);
  }
  for(const e of s.edges){link(e.from,s.nodes.get(e.to),e.label);link(e.to,s.nodes.get(e.from),e.label);}
  cache.set(s,rows);return rows;
}

// Use one coherent source rather than joining fragments from unrelated mail.
export function linkEvidence(row:Evidence,terms:string[],anchor:string|undefined,relational:boolean){
  let score=0,why='';
  for(const link of row.links){
    const anchored=anchor===link.id;
    const hits=terms.filter(t=>link.tokens.has(fold(t)));
    const role=terms.some(t=>link.role.has(fold(t)));
    const weight=(anchored?95:0)+(role&&(anchored||hits.length)?(relational?130:32):0)+Math.min(4,hits.length)*(relational?44:8);
    if(weight>score){score=weight;why='Linked to '+link.title.slice(0,55);}
  }
  return {score,why};
}
