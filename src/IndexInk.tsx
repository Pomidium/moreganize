import {useState} from 'react';
import {contentId,type Op} from '../kernel/log.ts';
import {commit,now,settings} from './store.ts';
import {readWriting} from './world.ts';

export type InkClip={board:string;name:string;ids:string[];image:string};
export function IndexInk({clip,close,saved}:{clip:InkClip;close:()=>void;saved:(batch:string)=>void}){
  const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const transcribe=async()=>{
    setBusy(true);setError('');
    try{
      const value=await readWriting(clip.image);
      if(!value)throw Error('No readable words. Try fewer strokes or type a description.');
      setText(value);
    }catch(e){setError(e instanceof Error?e.message:'Could not read this selection.');}
    finally{setBusy(false);}
  };
  const save=async()=>{
    const value=text.trim();if(!value||busy)return;
    setBusy(true);
    const id='writing:'+await contentId('writing',clip.board,JSON.stringify([...clip.ids].sort()));
    const batch='writing:'+crypto.randomUUID();
    const node={id,kind:'handwriting',title:value.slice(0,65),text:value,meta:{location:clip.name}};
    const ops:Op[]=[{op:'add',node},{op:'set',node:id,field:'inkSource',value:JSON.stringify([clip.board,clip.ids])}];
    if(!now().state.nodes.has(id))ops.push({op:'set',node:id,field:'added',value:String(Date.now())});
    commit('user',ops,batch);saved(batch);
  };
  return <div className="sheet" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')close();}}>
    <form role="dialog" aria-label="Index handwriting" className="box index-ink" onSubmit={e=>{e.preventDefault();void save();}}>
      <h2>Searchable handwriting</h2>
      <div>{clip.name} · {clip.ids.length} strokes</div>
      <img src={'data:image/png;base64,'+clip.image} alt="Writing to index"/>
      <div className="hint">Save a searchable copy of the words, linked to these strokes. Later edits to the drawing won’t change the saved text.</div>
      {settings().key?<><button className="btn" type="button" disabled={busy||!!text} onClick={transcribe}>{busy?'Working…':'Transcribe with AI'}</button>
        <div className="hint">Transcribe sends only the preview to your AI provider. Check the result before saving.</div></>:<p className="hint">Add an AI key in Settings for transcription, or enter a description below.</p>}
      {error&&<p role="alert">{error}</p>}
      <textarea className="field" aria-label="Searchable words" placeholder="Words or description of this drawing" rows={4} disabled={busy} maxLength={4000} value={text} onChange={e=>setText(e.target.value)}/>
      <div className="row spread"><button className="btn plain" type="button" onClick={close}>Cancel</button><button className="btn go" disabled={busy||!text.trim()}>Save to Library</button></div>
    </form>
  </div>;
}
