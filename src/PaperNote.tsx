import {useState} from 'react';
import {outline,prefix,readMark} from './markup.ts';
import {commit,now,settings} from './store.ts';
import {readWriting} from './world.ts';

// Render only the pen layer, never the page or its metadata. The preview
// and the image sent on request are the same snapshot.
function preview(id:string,page:number){
  const paths:Path2D[]=[];
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [key,value] of now().state.fields.get(id)??[]){
    if(!value||!key.startsWith(prefix(page)))continue;
    const mark=readMark(value);if(!mark)continue;
    paths.push(new Path2D(outline(mark)));
    for(const [x,y] of mark.points){
      left=Math.min(left,x-mark.size);right=Math.max(right,x+mark.size);
      top=Math.min(top,y-mark.size);bottom=Math.max(bottom,y+mark.size);
    }
  }
  if(!paths.length)return '';
  const w=right-left+32,h=bottom-top+32,scale=Math.min(2,1800/Math.max(w,h));
  const c=document.createElement('canvas');c.width=Math.ceil(w*scale);c.height=Math.ceil(h*scale);
  const g=c.getContext('2d')!;g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
  g.scale(scale,scale);g.translate(16-left,16-top);g.fillStyle='black';
  for(const path of paths)g.fill(path);
  return c.toDataURL('image/png');
}

export function PaperNote({id,page,close}:{id:string;page:number;close:()=>void}){
  const field='paperNote:'+page;
  const [start]=useState(()=>now().state.fields.get(id)?.get(field)??'');
  const [value,edit]=useState(start);
  const [image]=useState(()=>preview(id,page));
  const [busy,wait]=useState(false),[error,warn]=useState('');
  async function transcribe(){
    wait(true);warn('');
    try{
      const text=await readWriting(image.split(',')[1],true);
      if(!text)warn('No readable writing. You can type a few words instead.');
      else edit(text.slice(0,4000));
    }catch{warn('Could not read this writing. Your strokes are safe.');}
    finally{wait(false);}
  }
  return <div className="sheet" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')close();}}>
    <form className="box index-ink" role="dialog" aria-label="Searchable paper note" onSubmit={e=>{
      e.preventDefault();if(busy)return;
      if((now().state.fields.get(id)?.get(field)??'')!==start){warn('This note changed elsewhere. Reopen it to check the latest version.');return;}
      if(value.trim()!==start)commit('user',[{op:'set',node:id,field,value:value.trim()}]);
      close();
    }}>
      <h2>Searchable note · Page {page}</h2>
      {image&&<img src={image} alt="Snapshot of your ink"/>}
      <div className="hint">Search for this sheet by the words you save. Editing the ink later won’t change this note.</div>
      {image&&settings().key&&<><button type="button" className="btn" onClick={transcribe} disabled={busy||!!value}>{busy?'Reading…':'Transcribe with AI'}</button>
        <div className="hint">Transcribe sends only this ink preview to your AI provider. Check the words before saving.</div></>}
      <textarea className="field" aria-label="Paper note" placeholder="Words you wrote or want to remember" maxLength={4000} rows={3} autoFocus={!image} value={value} disabled={busy} onChange={e=>edit(e.target.value)}/>
      {error&&<div role="alert">{error}</div>}
      <div className="row spread"><button className="btn plain" type="button" onClick={close}>Cancel</button><button className="btn go" disabled={busy||value.trim()===start}>{start&&!value.trim()?'Remove note':'Save note'}</button></div>
    </form>
  </div>;
}
