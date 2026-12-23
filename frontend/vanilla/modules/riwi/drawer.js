import {el,listen} from '../../js/dom.js';
import {rememberSiteSurface} from '../../js/riwi-site-context.js';

/** Lazy, account-scoped instance of the real tutor. The full-page URL stays usable. */
export function bindTutorDrawer(host,context,closeMenu){
 const {session,signal,locale}=context;
 if(!['student','owner','teacher','admin'].includes(session?.user?.role))return ()=>{};
 let dialog,opening=false,version=0;
 function close(){
  version++;opening=false;
  if(dialog?.open)dialog.close();
 }
 listen(host,'click',async event=>{
  const trigger=event.target.closest?.('[data-coach-fab]');
  if(!trigger||event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.defaultPrevented)return;
  event.preventDefault();
  if(opening||dialog?.open)return;
  closeMenu();
  const ticket=++version;
  try{
   if(!dialog){
    opening=true;
    const {mount}=await import('./index.js');
    if(signal.aborted||ticket!==version)return;
    const button=el('button',{type:'button',class:'riwi-close-drawer','aria-label':locale==='uz'?'Yopish':'Close'},'×');
    const root=el('div',{class:'riwi-drawer-content'});
    dialog=el('dialog',{class:'riwi-drawer','aria-label':'RIWI'},button,root);
    host.append(dialog);
    listen(button,'click',close,signal);
    listen(dialog,'click',e=>{if(e.target===dialog)close();},signal);
    listen(dialog,'close',()=>host.querySelector('[data-utilities-launcher]')?.focus({preventScroll:true}),signal);
    mount({...context,root});
   }
   try{rememberSiteSurface(document.querySelector('#root'),window,location.pathname,session.user.role==='owner');}catch{}
   dialog.showModal();
   if(innerWidth>760)dialog.querySelector('textarea')?.focus({preventScroll:true});
  }catch{
   dialog?.remove();dialog=null;
   if(!signal.aborted&&ticket===version)void context.navigate('/app/riwi');
  }finally{if(ticket===version)opening=false;}
 },signal);
 signal.addEventListener('abort',()=>{close();dialog?.remove();},{once:true});
 return close;
}
