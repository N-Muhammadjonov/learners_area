const LANDING_MARKUP='<div id="page"></div><dialog id="modal" aria-labelledby="dialogTitle"></dialog>';
/** Mount only when the router commits this view, never on authenticated redirects. */
export async function mountLanding({root,signal}){
 const style=document.createElement('link');
 style.rel='stylesheet';style.href='/modules/ascent/stage.css';
 style.media='not all';style.dataset.landingStyles='';
 const ready=new Promise((resolve,reject)=>{
   style.onload=resolve;style.onerror=()=>reject(new Error('Landing stylesheet failed'));
   signal.addEventListener('abort',resolve,{once:true});
 });
 document.head.append(style);
 const container=document.createElement('div');
 container.dataset.nativeLanding='ascent';
 container.innerHTML=LANDING_MARKUP;
 const hidden=new Map(),doc=document.documentElement;
 let prior,started=false;
 const observer=new MutationObserver(start);
 signal.addEventListener('abort',()=>{
   observer.disconnect();style.remove();
   for(const [node,media] of hidden)node.media=media;
   if(prior){
    doc.lang=prior.lang;
    for(const [name,on] of prior.classes)doc.classList.toggle(name,on);
   }
 },{once:true});
 let initializeLanding;
 try{
   const [runtime]=await Promise.all([import('./ascent/runtime.js'),ready]);
   initializeLanding=runtime.initializeLanding;
 }catch(error){style.remove();throw error}
 if(signal.aborted)return;
 root.replaceChildren(container);
 function start(){
   if(started||!container.isConnected||signal.aborted)return;
   started=true;observer.disconnect();
   prior={lang:doc.lang,classes:['still','has-modal','hidden-tab','dawn'].map(k=>[k,doc.classList.contains(k)])};
   for(const link of document.querySelectorAll('head link[rel=stylesheet]:not([data-landing-styles])')){
     hidden.set(link,link.media);link.media='not all';
   }
   style.media='all';initializeLanding(container,signal);
 }
 observer.observe(document.documentElement,{subtree:true,childList:true});start();
}
