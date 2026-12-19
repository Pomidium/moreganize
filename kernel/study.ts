import { lessonTerms, positiveText } from './meaning.ts';
import type { Node } from './log.ts';

// General subjects, not a guess at the student's particular class or level.
const subjects:Record<string,string> = {
  biology:'photosynthesis cellular-respiration cell-division cell-structure genetics enzymes-proteins evolution-ecology anatomy-physiology',
  chemistry:'atomic-structure chemical-bonding stoichiometry acids-bases thermochemistry gas-laws organic-chem redox',
  physics:'kinematics dynamics energy-momentum waves-optics electricity-magnetism modern-physics',
  algebra:'quadratics polynomials linear-algebra functions', geometry:'geometry', trigonometry:'trigonometry',
  calculus:'calculus', statistics:'statistics-prob', history:'us-founding us-civil-war us-modern world-history',
  government:'government-civics', economics:'economics', english:'literary-analysis literature-works',
  'computer-science':'programming',psychology:'psychology',
};
const subjectOf = new Map(Object.entries(subjects).flatMap(([subject,list])=>list.split(' ').map(t=>[t,subject] as const)));
// Don't turn "current events", "basic notes", "cell phone", etc. into a class.
const ambiguous = new Set(('cell translation inheritance dominant replication transcription virus evolution adaptation selection basic base indicator endpoint buffer element compound polar equilibrium reduction friction tension gravity vector frequency reflection current resistance circuit power factor root zero vertex slope composition equation log domain theorem sin cos tan limits integration continuity combination revolution election congress colony treaty constitution democracy senate argument essay citation draft python java array database conditioning vocabulary').split(' '));
const diagnostic = new Set(('organic compounds|wave travel|mitosis|meiosis|photosynthesis|osmosis|glycolysis|punnett square|cellular respiration|stoichiometry|limiting reactant|titration|ionic bond|electron configuration|free body diagram|kinematics|quadratic|parabola|polynomial|system of equations|pythagorean|law of sines|antiderivative|taylor series|confidence interval|treaty of versailles|declaration of independence|iambic|soliloquy|shakespeare|binary search|linked list').split('|'));
export type Study = {topics:string[]; subject?:string; evidence:string[]; strong:boolean; unit?:string; chapter?:string};
const cache = new WeakMap<Node,{about:string;info:Study}>();
export function study(n:Node,about:string):Study {
  const hit=cache.get(n);
  if (hit?.about===about) return hit.info;
  // Bound work on textbooks. Unit and chapter headings come from the front,
  // never a reference to a different chapter buried in the body.
  const raw=about || [n.title,n.meta.name??'',n.text.slice(0,6000)].join('\n');
  const heading=positiveText(about || [n.title,n.meta.name??'',n.text.slice(0,180)].join('\n')).replace(/[_-]/g,' ');
  const unit=heading.match(/\bunit\s*[:#]?\s*(\d{1,3}[a-z]?)\b/i)?.[1];
  const chapter=heading.match(/\b(?:chapter|ch)\s*[:#]?\s*(\d{1,3}[a-z]?)\b/i)?.[1];
  const topics:string[]=[];
  const votes=new Map<string,Set<string>>();
  for(const [topic,terms] of lessonTerms(raw)) {
    const clues=[...terms].filter(t=>!ambiguous.has(t));
    if(!clues.length) continue;
    topics.push(topic);
    const course=subjectOf.get(topic);
    if (!course) continue;
    if(!votes.has(course)) votes.set(course,new Set());
    for(const clue of clues) votes.get(course)!.add(clue);
  }
  // Tangent and secant are also lines intersecting a circle. They are
  // not, by themselves, proof the student is doing trigonometry.
  const trig=votes.get('trigonometry');
  if(trig?.has('tangent')&&trig.has('secant')&&trig.size===2){
    votes.delete('trigonometry');
    if(/\bcircle\b/i.test(positiveText(raw))){
      const geometry=votes.get('geometry')??new Set<string>();
      geometry.add('circle');geometry.add('secant');votes.set('geometry',geometry);
    }
  }
  const ranked=[...votes].map(([subject,terms])=>{
    const evidence=[...terms].filter(t=>![...terms].some(other=>other!==t && other.split(' ').includes(t)));
    return {subject,evidence,strong:evidence.length>=2 || evidence.some(t=>diagnostic.has(t))};
  }).sort((a,b)=>Number(b.strong)-Number(a.strong)||b.evidence.length-a.evidence.length);
  const [best,second]=ranked;
  const clear=best && (!second || (best.strong && !second.strong && best.evidence.length>=3));
  const info:Study={topics,unit,chapter,subject:clear?best.subject:undefined,strong:!!clear && best.strong,evidence:clear?best.evidence:[]};
  cache.set(n,{about,info});
  return info;
}
