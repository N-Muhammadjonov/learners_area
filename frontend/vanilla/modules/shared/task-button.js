import {el} from '../../js/dom.js';

// Request owners keep validation, disabling, retry keys and error details.
// The indicator never infers completion from elapsed time or a disabled button.
const active=new WeakMap();
const words={
 save:[['Saqlanmoqda','Saving'],['Saqlandi','Saved']],
 pay:[['Yozilmoqda','Recording'],['Yozildi','Recorded']],
 create:[['Yaratilmoqda','Creating'],['Tayyor','Ready']],
 refresh:[['Yangilash','Refreshing'],['Yangilandi','Updated']],
 check:[['Tekshiruv','Checking'],['Tekshirildi','Checked']],
 report:[['Tayyorlanmoqda','Preparing'],['Tayyor','Ready']],
 copy:[['Nusxalash','Copying'],['Nusxalandi','Copied']],
 review:[['Tahlil qilinmoqda','Reviewing'],['Tayyor','Ready']],
};

export function beginTask(button,{signal,locale},kind='save'){
 active.get(button)?.();
 const old=[...button.childNodes],width=button.style.minWidth;
 const prevBusy=button.getAttribute('aria-busy');
 const index=locale==='uz'?0:1;
 const [busy,ready]=words[kind];
 let timer,finished=false;
 function reset(){
  if(active.get(button)!==reset)return;
  clearTimeout(timer);
  signal?.removeEventListener('abort',reset);
  active.delete(button);
  button.style.minWidth=width;
  delete button.dataset.taskState;
  if(prevBusy===null)button.removeAttribute('aria-busy');
  else button.setAttribute('aria-busy',prevBusy);
  button.replaceChildren(...old);
 }
 function draw(state,text){
  const pulses=el('span',{class:'la-task-mark','aria-hidden':'true'},
   state==='busy'?[el('i'),el('i'),el('i')]:state==='ready'?'✓':'!');
  button.dataset.taskState=state;
  button.setAttribute('aria-busy',String(state==='busy'));
  button.replaceChildren(pulses,el('span',{},text));
 }
 function finish(ok){
  if(finished||active.get(button)!==reset)return;
  finished=true;
  draw(ok?'ready':'error',ok?ready[index]:['Xatolik','Failed'][index]);
  timer=setTimeout(reset,1600);
 }
 active.set(button,reset);
 const actual=button.getBoundingClientRect().width;
 if(actual>0)button.style.minWidth='min(100%, '+Math.ceil(actual)+'px)';
 draw('busy',busy[index]);
 if(signal?.aborted)reset();
 else signal?.addEventListener('abort',reset,{once:true});
 return {done:()=>finish(true),fail:()=>finish(false),reset};
}
