import {h} from '../../js/native.js';
import {companion} from './companion.js';

/** Explicitly requested, keyboard-accessible turntable; no eager GPU or model request. */
export function modelPanel({root,signal,locale,loadRenderer=()=>import('../../js/vendor/riwi-3d/renderer.mjs')}){
 const uz=locale==='uz',t=(en,uzbek)=>uz?uzbek:en;
 let lifetime,active;
 const toggle=h('button',{type:'button',class:'riwi-model-toggle','aria-expanded':'false','data-riwi-model-open':''},'RIWI 3D');
 const poster=companion();
 const surface=h('div',{class:'riwi-model-surface'},poster);
 const status=h('p',{class:'riwi-model-status',role:'status'});
 const rotation=h('input',{type:'range',min:0,max:360,step:5,value:0,'aria-label':t('Rotate RIWI','RIWI’ni aylantirish'),disabled:true,'data-riwi-model-angle':''});
 const panel=h('section',{class:'riwi-model-panel',hidden:true,'aria-label':'RIWI 3D','data-riwi-model-panel':''},
  surface,status,h('div',{class:'riwi-model-controls'},h('span',{},'0°'),rotation,h('span',{},'360°')));
 function stop(){
  lifetime?.abort();lifetime=null;active?.dispose();active=null;
  panel.hidden=true;toggle.setAttribute('aria-expanded','false');
  poster.hidden=false;rotation.disabled=true;rotation.value='0';delete panel.dataset.riwiModelReady;
 }
 function failed(controller){
  if(lifetime!==controller||controller.signal.aborted)return;
  active?.dispose();active=null;poster.hidden=false;rotation.disabled=true;delete panel.dataset.riwiModelReady;
  status.textContent=t('3D is unavailable on this device.','Bu qurilmada 3D ko‘rinishi mavjud emas.');
 }
 async function start(){
  if(signal?.aborted)return;
  panel.hidden=false;toggle.setAttribute('aria-expanded','true');
  poster.hidden=false;rotation.disabled=true;status.textContent=t('Loading 3D…','3D yuklanmoqda…');
  const controller=new AbortController();lifetime=controller;
  try{
   const {openMascot}=await loadRenderer();
   if(controller.signal.aborted)return;
   const model=await openMascot(surface,{signal:controller.signal,onLoss:()=>failed(controller)});
   if(controller.signal.aborted){model.dispose();return;}
   active=model;poster.hidden=true;rotation.disabled=false;status.textContent=t('Rotate RIWI to see all sides.','RIWI’ni barcha tomondan ko‘ring.');
   panel.dataset.riwiModelReady=String(model.triangles);model.rotate(0);
  }catch{failed(controller);}
 }
 toggle.addEventListener('click',()=>panel.hidden?void start():stop(),{signal});
 rotation.addEventListener('input',()=>active?.rotate(rotation.value),{signal});
 signal?.addEventListener('abort',stop,{once:true});
 // A drawer can close without aborting the route; do not keep a GPU context alive.
 root.closest('dialog')?.addEventListener('close',stop,{signal});
 return {toggle,panel,stop};
}
