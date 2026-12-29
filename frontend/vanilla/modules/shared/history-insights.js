import {el} from '../../js/dom.js';
import {api} from '../../js/api-client.js';

export const translate=ctx=>(uz,en,ru)=>ctx.uiLocale==='ru'||ctx.locale==='ru'?ru:ctx.locale==='uz'?uz:en;
const skills=['listening','reading','writing','speaking','grammar','vocabulary'];
const label=(ctx,key)=>ctx.dict.nav?.[key]??key;
const band=key=>key==='writing'||key==='speaking';

export function percentage(value,total){
 if(!Number.isFinite(value)||!Number.isFinite(total)||total<=0||value<0||value>total)return null;
 return Math.round(value*100/total);
}

function metric(t,key){
 if(band(key))return t('O‘rtacha band · 9 dan','Average band · out of 9','Средний балл · из 9');
 if(key==='grammar')return t('Yakunlangan yoki to‘g‘ri mashqlar','Completed or correct exercises','Выполнено или решено верно');
 if(key==='vocabulary')return t('To‘g‘ri baholangan javoblar','Correct graded answers','Верные оценённые ответы');
 return t('To‘g‘ri javoblar · aniqlik','Correct answers · accuracy','Верные ответы · точность');
}
function sampleLabel(t,key){
 if(key==='vocabulary')return t('Baholangan javoblar','Graded answers','Оценённые ответы');
 if(key==='grammar')return t('Natijali mashqlar','Exercises with results','Упражнения с результатом');
 return t('Baholangan urinishlar','Scored attempts','Оценённые попытки');
}
function resultLabel(t,key){
 return band(key)?t('O‘rtacha band','Average band','Средний балл'):
 key==='grammar'?t('Yakunlangan yoki to‘g‘ri / jami','Completed or correct / total','Выполнено или верно / всего'):
 t('To‘g‘ri / jami','Correct / total','Верно / всего');
}
const percentText=n=>n==null?'—':n+'%';
function valueText(key,score){
 if(percentage(score?.earned,score?.possible)===null)return '—';
 return band(key)?(score.earned/score.samples).toFixed(1)+' / 9':score.earned+' / '+score.possible;
}
function validScore(s){
 return s&&Number.isSafeInteger(s.samples)&&s.samples>=0&&Number.isFinite(s.earned)&&Number.isFinite(s.possible)&&
  (s.samples===0?s.earned===0&&s.possible===0:percentage(s.earned,s.possible)!==null);
}
function validate(data,key,period){
 if(!data||data.skill!==key||!validScore(data.summary)||data.unit!==(period==='all'?'month':'day')||
    !Array.isArray(data.series)||data.series.length>12)throw Error('invalid_history');
 let previous='',count=0;
 for(const item of data.series){
  if(!validScore(item)||!item.samples||!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||
     !Number.isFinite(Date.parse(item.date))||item.date<=previous)throw Error('invalid_history_series');
  previous=item.date;count+=item.samples;
 }
 if(count>data.summary.samples||Boolean(count)!==Boolean(data.summary.samples))throw Error('invalid_history_count');
 return data;
}
function dateLabel(ctx,date,unit){
 const language=ctx.uiLocale==='ru'||ctx.locale==='ru'?'ru':ctx.locale==='uz'?'uz':'en';
 if(language==='uz'){
  const [year,month,day]=date.split('-').map(Number),names=['Yan','Fev','Mar','Apr','May','Iyn','Iyl','Avg','Sen','Okt','Noy','Dek'];
  return unit==='month'?names[month-1]+' '+year:day+' '+names[month-1];
 }
 const options=unit==='month'?{month:'short',year:'2-digit'}:{day:'numeric',month:'short'};
 return new Intl.DateTimeFormat(language,{...options,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
}
const stat=(title,value,detail)=>el('div',{class:'la-history-kpi'},el('span',{},title),el('strong',{},value),detail?el('small',{},detail):null);

/** All percentages use the signed-in learner's module-specific numerator and
 * denominator. The chart does not contain other modules or invent zero results. */
export function historyChart(ctx,key,data){
 const t=translate(ctx),score=data.summary,rate=percentage(score.earned,score.possible),name=label(ctx,key);
 const focus=el('div',{class:'la-history-focus','data-skill':key},
  el('div',{class:'la-history-section-label'},t('NATIJA','RESULT','РЕЗУЛЬТАТ')),
  el('h2',{},name),
  el('div',{class:'la-history-dial',style:{background:'conic-gradient(var(--skill) '+(rate??0)+'%,var(--history-track) 0)'}},
    el('div',{},el('strong',{},percentText(rate)),el('small',{},valueText(key,score)))),
  el('span',{},metric(t,key)),
  el('small',{},rate===null?t('Baholangan natija hali yo‘q','No scored results yet','Пока нет оценённых результатов'):
    band(key)?t('Foiz: o‘rtacha band / 9','Percent: average band / 9','Процент: средний балл / 9'):
    t('Foiz haqiqiy baholangan natijalardan','Percent from actual graded results','Процент по оценённым результатам')));
 const last=data.series.at(-1),previous=data.series.at(-2),latest=last?percentage(last.earned,last.possible):null;
 const prior=previous?percentage(previous.earned,previous.possible):null;
 const delta=latest!==null&&prior!==null?latest-prior:null;
 const summary=el('div',{class:'la-history-kpis'},
  stat(sampleLabel(t,key),String(score.samples),t('Tanlangan davr','Selected period','Выбранный период')),
  stat(resultLabel(t,key),valueText(key,score),metric(t,key)),
  stat(t('So‘nggi baholangan davr','Latest scored period','Последний оценённый период'),percentText(latest),last&&dateLabel(ctx,last.date,data.unit)),
  stat(t('O‘zgarish','Change','Изменение'),delta===null?'—':(delta>0?'+':'')+delta+t(' f.p.',' pp',' п.п.'),
    t('Oldingi baholangan davrga nisbatan','Versus previous scored period','К предыдущему оценённому периоду')));
 const title=t('Natijalar dinamikasi','Performance trend','Динамика результатов');
 const sub=data.unit==='month'?t('So‘nggi 12 ta baholangan oy','Latest 12 scored months','Последние 12 месяцев с оценками'):
  t('So‘nggi 12 ta baholangan kun','Latest 12 scored days','Последние 12 дней с оценками');
 const trend=el('div',{class:'la-history-trend','data-skill':key},
  el('header',{class:'la-history-trend-header'},el('div',{},el('div',{class:'la-history-section-label'},t('TARIX','HISTORY','ИСТОРИЯ')),el('h2',{},title),el('p',{},sub)),
   el('span',{class:'la-history-skill-chip'},name)),summary);
 if(data.series.length){
  const grid=el('div',{class:'la-history-chart-wrap'},el('div',{class:'la-history-axis','aria-hidden':'true'},...['100%','50%','0%'].map(value=>el('span',{},value))));
  const bars=el('div',{class:'la-history-chart',role:'list',tabindex:'0','aria-label':title});
  for(const item of data.series){
   const result=percentage(item.earned,item.possible),date=dateLabel(ctx,item.date,data.unit);
   const description=date+' · '+percentText(result)+' · '+valueText(key,item)+' · '+item.samples+' '+sampleLabel(t,key);
   bars.append(el('div',{class:'la-history-chart-item',role:'listitem',title:description},
    el('div',{class:'la-history-chart-track'},el('span',{class:'la-history-chart-value'},percentText(result)),
     el('div',{class:'la-history-chart-fill',style:{height:result+'%'}})),
    el('time',{datetime:item.date},date),el('small',{},valueText(key,item)),el('span',{class:'sr-only'},description)));
  }
  grid.append(bars);trend.append(grid);
 }else trend.append(el('div',{class:'la-history-empty-chart'},el('span',{'aria-hidden':'true'},'—'),
  el('strong',{},t('Bu davrda baholangan natija yo‘q','No scored results in this period','Нет оценённых результатов за этот период')),
  el('p',{},t('Birinchi baholangan mashqdan keyin dinamika ko‘rinadi.','The trend appears after a scored activity.','График появится после оценённого задания.'))));
 return el('div',{class:'la-history-grid','data-history-skill':key},focus,trend);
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
   const data=await api.request('/api/learning/history-summary?period='+period+'&skill='+key,{signal:flight.signal,fresh:true});
   if(flight.signal.aborted)return;
   host.replaceChildren(historyChart(ctx,key,validate(data,key,period)));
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
