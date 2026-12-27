import {el,listen} from '../../js/dom.js';

/** Keep accessible names when labels disappear. A body-level tip escapes the scrolling list. */
export function compactSidebar({root,panel,kind,locale,signal,onChange}){
 const uz=locale==='uz',key='la-sidebar-compact-'+kind;
 const toggle=el('button',{type:'button','data-sidebar-toggle':kind,'aria-controls':panel.id},
  el('span',{'aria-hidden':'true'}));
 const tip=el('div',{class:'la-sidebar-tip',role:'tooltip'});
 let preferred=false,temporary=false,enabled=true,current=null;
 try{preferred=window.localStorage.getItem(key)==='1';}catch{}
 function hide(){tip.remove();current=null;}
 function position(){
  if(!current)return;
  const rect=current.getBoundingClientRect();
  tip.style.left=Math.min(rect.right+12,window.innerWidth-tip.offsetWidth-8)+'px';
  tip.style.top=Math.max(8,Math.min(rect.top+(rect.height-tip.offsetHeight)/2,window.innerHeight-tip.offsetHeight-8))+'px';
 }
 function show(event){
  if(!root.hasAttribute('data-icons-only')||event.pointerType==='touch')return;
  const item=event.target.closest?.('[data-rail-label]');
  if(!item||current===item)return;
  current=item;tip.textContent=item.dataset.railLabel;
  document.body.append(tip);position();
 }
 function render(){
  const compact=enabled&&(temporary||preferred);
  if(!compact||panel.hidden)hide();
  const label=compact?(uz?'Panelni kengaytirish':'Expand sidebar'):(uz?'Panelni yig‘ish':'Collapse sidebar');
  toggle.hidden=!enabled;
  toggle.setAttribute('aria-expanded',String(!compact));
  toggle.setAttribute('aria-label',label);
  toggle.title=label;
  toggle.firstChild.textContent=compact?'›':'‹';
  if(root.hasAttribute('data-icons-only')!==compact){
   root.toggleAttribute('data-icons-only',compact);onChange?.(compact);
  }
 }
 function change(){
  preferred=!root.hasAttribute('data-icons-only');temporary=false;
  try{window.localStorage.setItem(key,preferred?'1':'0');}catch{}
  render();
 }
 listen(toggle,'click',change,signal);
 for(const name of ['pointerover','focusin'])listen(panel,name,show,signal);
 for(const name of ['pointerout','focusout'])listen(panel,name,event=>{
  if(!current?.contains(event.relatedTarget))hide();
 },signal);
 listen(panel,'click',hide,signal);
 listen(root,'transitionend',position,signal);
 listen(document,'keydown',event=>{if(event.key==='Escape')hide();},signal);
 listen(window,'resize',hide,signal);
 document.addEventListener('scroll',hide,true);
 signal.addEventListener('abort',()=>{hide();document.removeEventListener('scroll',hide,true);},{once:true});
 render();
 return {toggle,change,hide,update(available,focus){
  enabled=available;
  if(focus!==undefined)temporary=focus;
  render();
 }};
}
