import {useEffect, useState} from 'react';
import {ensureSaved} from './store.ts';

import {localPreview,localRelease} from './gate.ts';

// The Mac serves live HTML first. Hosted offline installations still switch
// only when their worker has cached a complete release.
const release=document.documentElement.dataset.release;
const workers=navigator.serviceWorker;
let registration:Promise<ServiceWorkerRegistration>|undefined;
function register(){
  return registration??=workers.register('./sw.js',{updateViaCache:'none'}).catch(error=>{
    registration=undefined;throw error;
  });
}
function installed(worker:ServiceWorker):Promise<string>{
  return new Promise((resolve,reject)=>{
    const {port1,port2}=new MessageChannel();
    const timeout=setTimeout(()=>{port1.close();reject(Error('No version reply'));},5000);
    port1.onmessage=e=>{clearTimeout(timeout);port1.close();resolve(e.data);};
    worker.postMessage('moreganize-release',[port2]);
  });
}

export function useUpdates(flush:()=>void){
  const [ready,setReady]=useState(false);
  const [target,setTarget]=useState('');
  const [later,dismiss]=useState(false);
  const [message,say]=useState('');
  const [saving,setSaving]=useState(false);
  const [requests,request]=useState(0);
  useEffect(()=>{
    if(release && localPreview){
      let stopped=false,checking=false,last='';
      function cacheRelease(){
        if(workers)void register().then(reg=>{
          if(!stopped && reg.active && !reg.installing && !reg.waiting)return reg.update();
        }).catch(()=>{ /* Keep the previous offline copy if installation fails. */ });
      }
      async function checkLocal(){
        if(checking || document.hidden)return;
        if(!navigator.onLine){last='';setReady(false);say('Offline. Updates will resume when you reconnect.');return;}
        checking=true;
        try{
          const active=await localRelease();
          if(stopped)return;
          const changed=active!==release;
          setTarget(active);setReady(changed);
          if(active!==last){
            dismiss(false);
            say(changed?'Update ready.':'You’re up to date.');
            last=active;
            cacheRelease();
          }
        }catch{
          if(!stopped){last='';setReady(false);say('Local server unavailable. You can keep working offline.');}
        }finally{checking=false;}
      }
      const timer=setInterval(checkLocal,5000);
      window.addEventListener('online',checkLocal);
      document.addEventListener('visibilitychange',checkLocal);
      void checkLocal();
      return ()=>{stopped=true;clearInterval(timer);window.removeEventListener('online',checkLocal);document.removeEventListener('visibilitychange',checkLocal);};
    }
    if(!release || !workers){if(requests)say('Reopen Moreganize online to check for updates.');return;}
    let stopped=false, last=0, checking=false;
    const unavailable=()=>{if(!stopped)say('Couldn’t check for updates. Try again when you’re online.');};
    async function compare(){
      const worker=workers.controller;
      if(!worker)return;
      try{
        const version=await installed(worker);
        if(stopped || worker!==workers.controller)return;
        setReady(version!==release);
        say(version===release?'You’re up to date.':'Update ready.');
      }catch{unavailable();}
    }
    async function check(){
      if(checking)return;
      checking=true;last=Date.now();
      try{
        const reg=await register();
        if(stopped)return;
        // Registering the same URL may simply return a cached registration.
        if(reg.active && !reg.installing && !reg.waiting)await reg.update();
        if(stopped)return;
        const pending=reg.installing??reg.waiting;
        if(pending){
          say('Downloading update…');
          pending.addEventListener('statechange',()=>{
            if(stopped)return;
            if(pending.state==='redundant')unavailable();
            if(pending.state==='activated')void compare();
          });
        }else if(workers.controller)await compare();
        else say('Reopen Moreganize to finish updating.');
      }catch{unavailable();}finally{checking=false;}
    }
    const resume=()=>{if(!document.hidden && Date.now()-last>60_000)void check();};
    workers.addEventListener('controllerchange',compare);
    window.addEventListener('online',check);
    document.addEventListener('visibilitychange',resume);
    const timer=setInterval(resume,15*60_000);
    void check();
    return ()=>{
      stopped=true;clearInterval(timer);
      workers.removeEventListener('controllerchange',compare);
      window.removeEventListener('online',check);
      document.removeEventListener('visibilitychange',resume);
    };
  },[requests]);
  async function refresh(resumeSetup=false){
    if(!ready || saving)return;
    setSaving(true);
    try{
      flush();await ensureSaved('Update');
      if(resumeSetup){const url=new URL(location.href);url.searchParams.set('setup','resume');location.replace(url);}
      else location.reload();
    }
    catch{setSaving(false);say('Not saved yet. Keep this tab open and retry after saving.');}
  }
  return {ready,later,message:ready && !message.startsWith('Not saved')?(target?`Update ready · ${target}`:'Update ready.'):message,saving,refresh:()=>refresh(),refreshSetup:()=>refresh(true),postpone:()=>dismiss(true),check:()=>{say('Checking…');request(n=>n+1);}};
}
