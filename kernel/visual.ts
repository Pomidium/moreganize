// Search clues, not labels of record. Work on a small white-backed page raster.
const colors=['red','orange','yellow','green','blue','purple','pink'] as const;
export type Clue=typeof colors[number]|'axes'|'grid'|'ruled'|'landscape'|'portrait';
type Line={at:number;start:number;end:number};
function lines(mask:Uint8Array,w:number,h:number,vertical:boolean){
  const length=vertical?h:w,count=vertical?w:h,minimum=Math.max(24,Math.round(length*0.18));
  const out:Line[]=[];
  for(let row=0;row<count;row++){
    let start=-1,end=-1;
    for(let x=0;x<=length+2;x++){
      if(x<length&&mask[vertical?x*w+row:row*w+x]){
        if(start<0)start=x;
        end=x;
      }else if(start>=0&&(x-end>1||x>=length)){
        if(end-start>=minimum){
          const prev=out.at(-1);
          if(prev&&row-prev.at<=2&&Math.abs(prev.start-start)<6&&Math.abs(prev.end-end)<6)prev.at=row;
          else out.push({at:row,start,end});
        }
        start=-1;
      }
    }
  }
  return out;
}
export function inspectPage(w:number,h:number,pixels:Uint8ClampedArray):Clue[]{
  const result:Clue[]=[],mask=new Uint8Array(w*h),counts=new Uint32Array(colors.length);
  if(w>h)result.push('landscape');else if(h>w)result.push('portrait');
  for(let i=0;i<mask.length;i++){
    const r=pixels[4*i],g=pixels[4*i+1],b=pixels[4*i+2];
    const high=Math.max(r,g,b),spread=high-Math.min(r,g,b);
    if(high<206||spread>70)mask[i]=1;
    if(high<85||spread<55||spread*4<high)continue;
    const hue=(360+60*(high===r?(g-b)/spread:high===g?2+(b-r)/spread:4+(r-g)/spread))%360;
    counts[hue<16||hue>=345?0:hue<42?1:hue<70?2:hue<168?3:hue<256?4:hue<298?5:6]++;
  }
  colors.forEach((c,i)=>{if(counts[i]>=Math.max(24,w*h/1100))result.push(c);});
  const horizontal=lines(mask,w,h,false),vertical=lines(mask,w,h,true);
  const rows=new Set<number>(),cols=new Set<number>();
  for(const a of horizontal)for(const b of vertical){
    if(a.at<5||b.at<5||a.at>h-5||b.at>w-5)continue;
    if(b.at>=a.start-4&&b.at<=a.end+4&&a.at>=b.start-4&&a.at<=b.end+4){rows.add(a.at);cols.add(b.at);}
  }
  if(rows.size>=3&&cols.size>=3)result.push('grid');
  else if(rows.size&&cols.size&&(rows.size===1||cols.size===1))result.push('axes');
  else if(horizontal.length>=4&&!cols.size)result.push('ruled');
  return result;
}
const numbers='zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const ordinals='zero first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ');
const number=(v:string)=>Math.max(numbers.indexOf(v),ordinals.indexOf(v),Number.parseInt(v)||0);
// Dates are hints, not filters: the scan may have been saved days after class.
export type VisualQuery={page:number;groups:Clue[][];terms:string[];daysAgo?:number;added:boolean;pdfOnly:boolean};
function age(q:string){
  if(/\byesterday\b/.test(q))return 1;
  if(/\btoday\b/.test(q))return 0;
  const match=q.match(/\b(\d+|[a-z]+) (day|week|month)s? ago\b/)||q.match(/\b(last) (week|month)\b/);
  if(!match)return;
  const n=['a','one','last'].includes(match[1])?1:number(match[1]);
  if(n>0&&n<=365)return n*(match[2]==='week'?7:match[2]==='month'?30:1);
}

export function visualQuery(input:string):VisualQuery|null{
  const q=input.toLowerCase();
  // Leave board actions, tags and ordinary subject searches to the normal agent.
  if(!/\b(worksheets?|sheets?|pdfs?|pages?|pictures?|photos?|scans?|scanned|images?|files?|documents?|handouts?|packets?|textbooks?|looks? like|visually)\b/.test(q)||/\b(draw|create|make|tag|rename|organize|move|remind|link|delete|change|color my|notebook)\b/.test(q))return null;
  if(/\b(graph theory|periodic table|table of contents|red blood|red shift|blue light|greenhouse|plot summary|about graphs?|about tables?|about color|without|except|not)\b/.test(q))return null;
  // A named topic or an attachment is a stronger clue than the incidental
  // words “green”, “chart” or “table”. Keep explicit appearance queries.
  if(/\b(?:attached to|linked to|sent by|truth tables?|multiplication tables?|sheet about|worksheet about|notes on)\b/.test(q)&&!/(?:looks? like|visually|colou?red|on page)\b/.test(q))return null;
  const groups:Clue[][]=[];
  for(const c of colors)if(new RegExp('\\b'+c+'\\b').test(q))groups.push([c]);
  if(/\b(graphs?|charts?|plots?|axes)\b/.test(q)&&!(/\bgraph paper\b/.test(q)))groups.push(['axes','grid']);
  if(/\b(tables?|grid|graph paper)\b/.test(q))groups.push(['grid']);
  if(/\b(lined|ruled)\b/.test(q))groups.push(['ruled']);
  if(/\blandscape\b/.test(q))groups.push(['landscape']);
  if(/\bportrait\b/.test(q))groups.push(['portrait']);
  if(!groups.length)return null;
  const after=q.match(/\b(?:page|pg)\.?\s*#?\s*(\d+|[a-z]+)\b/)?.[1];
  const before=q.match(/\b(\d+(?:st|nd|rd|th)|[a-z]+)\s+page\b/)?.[1];
  const page=number(after||'')||number(before||'');
  if(after==='0'||!Number.isSafeInteger(page))return null;
  const ignore=new Set(('the that with from find get have show open look like sheet worksheet packet page graph graphs chart plot table grid paper this which where what please there picture file photo image scan document handout textbook second third fourth green blue yellow purple orange pink landscape portrait lined ruled last days weeks months week month yesterday today scanned uploaded added around about '+numbers.join(' ')+' '+ordinals.join(' ')).split(' '));
  const terms=[...new Set(q.match(/[a-z]{4,}/g)??[])].filter(t=>!ignore.has(t));
  return {page,groups,terms,daysAgo:age(q),added:/\b(scanned|uploaded|added|imported)\b/.test(q),pdfOnly:/\bpdfs?\b/.test(q)};
}
export function visualScore(q:VisualQuery,clues:Clue[],context:string,at:number|null=null,now=Date.now()){
  if(!q.groups.every(group=>group.some(c=>clues.includes(c))))return 0;
  const text=context.toLowerCase();
  let bonus=0;
  if(at!==null&&q.daysAgo!==undefined){
    const day=(d:Date)=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
    const gap=Math.abs((day(new Date(now))-day(new Date(at)))/86400000-q.daysAgo);
    bonus=gap===0?6:gap<=2?4:gap<=5?2:0;
  }
  return 1+bonus+q.terms.filter(t=>text.includes(t)).length*5+(clues.includes('axes')&&q.groups.some(g=>g.includes('axes'))?2:0);
}
