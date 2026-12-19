import type {State,Op} from '../kernel/log.ts';
import {isBook,isImageFile} from './pages.ts';

// Bounds include the Excalidraw drag handle and the attached working surface.
export function surfacePositions(s:State, board:string, ids:string[], anchor:{x:number;y:number}):Op[] {
  const selected=new Set(ids), field='at:'+board;
  const cols=Math.min(ids.length,3), rows=Math.ceil(ids.length/cols);
  if(!cols)return [];
  const width=cols*366-36,height=rows*532-35;
  let x=Math.round(anchor.x-width/2);
  let y=Math.round(anchor.y-height/2);
  const obstacles:{left:number;right:number;top:number;end:number;large:boolean}[]=[];
  for(const [id,fields] of s.fields){
    const at=fields.get(field);
    if(!at||selected.has(id))continue;
    const [left,top]=at.split(',').map(Number);
    if(!Number.isFinite(left+top))continue;
    const large=fields.get('desk:'+board)==='1'||s.nodes.get(id)?.kind==='board';
    obstacles.push({left,right:left+(large?366:268),top,end:top+(large?532:124),large});
  }
  // When a second paper is brought up independently, leave the first one
  // exactly where it was and try the empty space beside it before a new row.
  if(ids.length===1){
    const beside=obstacles.find(o=>o.large&&o.left<=anchor.x&&o.right>=anchor.x&&o.top<=anchor.y&&o.end>=anchor.y);
    if(beside){
      const free=[beside.right,beside.left-366].find(px=>!obstacles.some(o=>
        o.left<px+358&&o.right>px&&o.top<beside.end&&o.end>beside.top));
      if(free!==undefined){x=free;y=beside.top;}
    }
  }
  for(const o of obstacles.sort((a,b)=>a.top-b.top)){
    if(o.left>=x+width+28||o.right<=x)continue;
    if(o.top>y+height+28)break;
    y=Math.max(y,o.end);
  }
  const ops:Op[]=[];
  ids.forEach((node,i)=>{
    ops.push({op:'set',node,field,value:`${x+i%cols*366},${y+Math.floor(i/cols)*532}`});
    const n=s.nodes.get(node);
    if(n&&(isBook(n)||isImageFile(n))&&!s.nodes.get(board)?.meta.notebook)
      ops.push({op:'set',node,field:'desk:'+board,value:'1'});
  });
  return ops;
}

export function surfaceView(s:State,board:string,ids:string[],width:number,height:number){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,large=false;
  for(const id of ids){
    const fields=s.fields.get(id),pos=fields?.get('at:'+board);
    if(!pos)continue;
    const [x,y]=pos.split(',').map(Number);
    if(!Number.isFinite(x+y))continue;
    const big=fields?.get('desk:'+board)==='1'||s.nodes.get(id)?.kind==='board';
    large ||= big;
    left=Math.min(x,left);top=Math.min(y,top);right=Math.max(right,x+(big?330:240));bottom=Math.max(bottom,y+(big?497:96));
  }
  if(!large||!width||!height)return;
  const z=Math.max(.1,Math.min(1,(width-(width<650?112:195))/(right-left),(height-270)/(bottom-top)));
  return {scrollX:width/(2*z)-(left+right)/2,scrollY:(height/2-24)/z-(top+bottom)/2,zoom:{value:z}};
}
