import {el} from '../../js/dom.js';
import {api} from '../../js/api-client.js';

export const translate=ctx=>(uz,en,ru)=>ctx.uiLocale==='ru'||ctx.locale==='ru'?ru:ctx.locale==='uz'?uz:en;
const skills=['listening','reading','writing','speaking','grammar','vocabulary'];
const path=key=>'/app/'+key+(['grammar','vocabulary'].includes(key)?'?tab=history':'/history');
const label=(ctx,key)=>ctx.dict.nav?.[key]??key;
const band=key=>key==='writing'||key==='speaking';

export function percentage(value,total){
 if(!Number.isFinite(value)||!Number.isFinite(total)||total<=0||value<0||value>total)return null;
 return Math.round(value*100/total);
}

function metric(t,key){
 if(band(key))return t('O‘rtacha baho / 9','Average band / 9','Средний балл / 9');
 if(key==='grammar')return t('Yakunlangan yoki to‘g‘ri mashqlar','Completed or correct exercises','Выполнено или решено верно');
 if(key==='vocabulary')return t('To‘g‘ri javoblar · takrorlash va test','Correct review and quiz answers','Верные ответы в повторении и тестах');
 return t('To‘g‘ri javoblar','Correct answers','Правильные ответы');
}

function chart(ctx,key,summary,period){
 const t=translate(ctx),focus=summary[key],rate=percentage(focus?.earned,focus?.possible);
 const number=v=>v==null?'—':v+'%';
 const value=rate==null?t('Baholangan natija yo‘q','No scored results','Нет оценок'):
  band(key)?(focus.earned/focus.samples).toFixed(1)+' / 9':focus.earned+' / '+focus.possible;
 const dial=el('div',{class:'la-history-dial',style:{background:
   'conic-gradient(var(--skill) '+(rate??0)+'%,var(--history-track) 0)'}},
    el('div',{},el('strong',{},number(rate)),el('small',{},value)));
 const focusCard=el('div',{class:'la-history-focus','data-skill':key},
  el('h2',{},label(ctx,key)),dial,el('span',{},metric(t,key)),
  rate===null?null:el('small',{},t('Hisobga olindi','Included','Учтено')+' · '+focus.samples));
 const bars=el('div',{class:'la-history-skills'},el('h2',{},t('Ko‘nikmalar','Skills overview','Все навыки')));
 for(const skill of skills){
  const item=summary[skill],score=percentage(item?.earned,item?.possible);
  const desc=metric(t,skill);
  const link=el('a',{'data-skill':skill,'aria-current':key===skill?'page':null,title:desc,
    href:path(skill)+(period==='all'?'':(path(skill).includes('?')?'&':'?')+'period='+period)},
    el('span',{},label(ctx,skill)),el('span',{class:'la-history-bar','aria-hidden':'true'},
      el('i',{style:{width:(score??0)+'%'}})),el('strong',{},number(score)),el('span',{class:'sr-only'},desc));
  bars.append(link);
 }
 return el('div',{class:'la-history-grid'},focusCard,bars);
}

/** A failed summary must never hide a recording, a revision link or past results. */
export function insights(ctx,key){
 const host=el('div',{class:'la-insights'}),t=translate(ctx);
 let current;
 const stop=()=>current?.abort();
 ctx.signal.addEventListener('abort',stop,{once:true});
 async function load(period){
  if(ctx.signal.aborted||!skills.includes(key))return;
  stop();
  const flight=current=new window.AbortController();
  host.setAttribute('aria-busy','true');
  host.replaceChildren(el('div',{class:'la-history-pending',role:'status'},ctx.dict.common.loading));
  try{
   const data=await api.request('/api/learning/history-summary?period='+period,{signal:flight.signal,fresh:true});
   if(flight.signal.aborted)return;
   if(!data?.skills||!skills.every(k=>Number.isSafeInteger(data.skills[k]?.samples)))throw Error('invalid_history');
   host.replaceChildren(chart(ctx,key,data.skills,period));
  }catch{
   if(flight.signal.aborted)return;
   const retry=el('button',{type:'button',class:'btn-secondary'},ctx.dict.globalDictionary.retry);
   retry.addEventListener('click',()=>load(period));
   host.replaceChildren(el('div',{class:'la-history-unavailable',role:'alert'},
     t('Diagramma yuklanmadi','Chart unavailable','Не удалось загрузить график'),retry));
  }finally{if(!flight.signal.aborted)host.removeAttribute('aria-busy');}
 }
 return {host,load};
}
