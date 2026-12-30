import {el} from '../../js/dom.js';
import {api} from '../../js/api-client.js';
import {enableTypeView,typeBreakdown} from './history-question-types.js';

export const translate=ctx=>(uz,en,ru)=>ctx.uiLocale==='ru'||ctx.locale==='ru'?ru:ctx.locale==='uz'?uz:en;
const skills=['listening','reading','writing','speaking','grammar','vocabulary'];
const label=(ctx,key)=>ctx.dict.nav?.[key]??key;
const band=key=>key==='writing'||key==='speaking';

export function percentage(value,total){
 if(!Number.isFinite(value)||!Number.isFinite(total)||total<=0||value<0||value>total)return null;
 return Math.round(value*100/total);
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
function validRange({period,start,end}){
 if(period==='all')return start===null&&end===null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start)))return false;
 const date=new Date(start);
 if(date.toISOString().slice(0,10)!==start)return false;
 if(period==='week'&&date.getUTCDay()===1)date.setUTCDate(date.getUTCDate()+6);
 else if(period==='month'&&date.getUTCDate()===1)date.setUTCMonth(date.getUTCMonth()+1,0);
 else return false;
 return date.toISOString().slice(0,10)===end;
}
function validate(data,key,period){
 if(!data||data.skill!==key||!validScore(data.summary)||data.unit!==(period==='all'?'month':'day')||
    !Array.isArray(data.series)||data.series.length>({week:7,month:31,all:12})[period])throw Error('invalid_history');
 const avg=data.average;
 if(!avg||avg.period!==period||!validRange(avg)||avg.unit!==(['grammar','vocabulary'].includes(key)?'practice9':'band')||
    !Number.isSafeInteger(avg.count)||avg.count<0||
    (avg.count===0?avg.value!==null:percentage(avg.value,9)===null))throw Error('invalid_history_average');
 let previous='',count=0;
 for(const item of data.series){
  if(!validScore(item)||!item.samples||!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||
     !Number.isFinite(Date.parse(item.date))||new Date(item.date).toISOString().slice(0,10)!==item.date||
     (period!=='all'&&(item.date<avg.start||item.date>avg.end))||
     (data.unit==='month'&&!item.date.endsWith('-01'))||item.date<=previous)throw Error('invalid_history_series');
  previous=item.date;count+=item.samples;
 }
 if(count>data.summary.samples||((period!=='all'||data.series.length<12)&&count!==data.summary.samples))throw Error('invalid_history_count');
 return data;
}
function dateLabel(ctx,date,unit,compact=false){
 const language=ctx.uiLocale==='ru'||ctx.locale==='ru'?'ru':ctx.locale==='uz'?'uz':'en';
 if(language==='uz'){
  const [year,month,day]=date.split('-').map(Number),names=['Yan','Fev','Mar','Apr','May','Iyn','Iyl','Avg','Sen','Okt','Noy','Dek'];
  return unit==='month'?names[month-1]+(compact?'':' '+year):day+' '+names[month-1];
 }
 const options=unit==='month'?{month:'short',year:compact?undefined:'numeric'}:{day:'numeric',month:'short'};
 return new Intl.DateTimeFormat(language,{...options,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
}
const stat=(title,value,detail)=>el('div',{class:'la-history-kpi'},el('span',{},title),el('strong',{},value),detail?el('small',{},detail):null);

function averageFocus(ctx,key,{period,start,end,value,count,unit}){
 const t=translate(ctx),objective=['reading','listening'].includes(key);
 const title={
  week:t('Haftalik o‘rtacha','Weekly average','За неделю'),
  month:t('Oylik o‘rtacha','Monthly average','За месяц'),
  all:t('Umumiy o‘rtacha','Overall average','Средний балл')
 }[period];
 const dates=period==='all'?t('Barcha davrlar','All time','За всё время'):
  dateLabel(ctx,start,'day')+' – '+dateLabel(ctx,end,'day');
 const display=value==null?'—':value.toFixed(Number.isInteger(value*10)?1:2);
 const scale=unit==='practice9'?t('Mashq bahosi','Practice score','Балл за практику'):'IELTS Band';
 const samples=objective?t('40 savollik testlar','40-question tests','Тесты из 40 вопросов'):sampleLabel(t,key);
 const detail=value==null?(objective?
  t('40 savollik test natijasi yo‘q','No eligible 40-question tests','Нет результатов тестов из 40 вопросов'):
  t('Baholangan natija yo‘q','No graded results','Нет оценённых результатов')):samples+' · '+count;
 return el('div',{class:'la-history-focus','data-skill':key,'data-average-period':period,'data-average-unit':unit},
  el('div',{class:'la-history-section-label'},title),
  el('h2',{},label(ctx,key)),
  el('div',{class:'la-history-dial',style:{background:'conic-gradient(var(--skill) '+((value??0)*40)+'deg,var(--history-track) 0deg)'}},
   el('div',{},el('strong',{},display),el('small',{},scale))),
  el('span',{class:'la-history-range'},dates),
  el('small',{},detail));
}


function changes(data){
 const last=data.series.at(-1),previous=data.series.at(-2);
 if(!previous)return null;
 // Round the difference once. Two already rounded percentages can be a full point off.
 const delta=Math.round(1000*(last.earned/last.possible-previous.earned/previous.possible))/10;
 const best=data.series.reduce((a,b)=>a.earned/a.possible>b.earned/b.possible?a:b);
 return {last,previous,best,delta};
}

function browseChart(bars,buttons,signal){
 if(!window.ResizeObserver)return;
 const [older,newer]=buttons.children;
 const update=()=>{
  const end=bars.scrollWidth-bars.clientWidth;
  buttons.hidden=end<=1;
  older.disabled=bars.scrollLeft<=1;
  newer.disabled=bars.scrollLeft>=end-1;
 };
 // Start at the newest visible result. Preserve a learner's position while browsing.
 let pinned=true,step=0;
 bars.addEventListener('scroll',()=>{update();pinned=newer.disabled;});
 older.addEventListener('click',()=>{bars.scrollLeft-=step;});
 newer.addEventListener('click',()=>{bars.scrollLeft+=step;});
 const observer=new window.ResizeObserver(()=>{
  // Fit whole columns at rest, including on narrow phones.
  const width=bars.clientWidth;
  if(!width)return;
  const gap=parseFloat(getComputedStyle(bars).columnGap)||0;
  const min=width<480?58:41;
  const columns=Math.min(bars.childElementCount,Math.max(1,Math.floor((width+gap)/(min+gap))));
  const stride=(width+gap)/columns;
  step=stride*Math.max(1,columns-1);
  bars.style.gridAutoColumns=(stride-gap)+'px';
  if(pinned)bars.scrollLeft=bars.scrollWidth;
  update();
 });
 observer.observe(bars);
 signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
}

/** Totals and trends belong to one module, even when a learner has mixed activity. */
export function historyChart(ctx,key,data,signal=ctx.signal){
 const t=translate(ctx),score=data.summary;
 const month=data.unit==='month',comparison=changes(data),last=data.series.at(-1);
 const dateOf=point=>dateLabel(ctx,point.date,data.unit);
 const rateOf=point=>percentText(percentage(point.earned,point.possible));
 const focus=averageFocus(ctx,key,data.average);
 const title=t('Natijalar dinamikasi','Performance trend','Динамика результатов');
 const sub=last?(comparison?dateOf(data.series[0])+' – ':'')+dateOf(last):'';
 const buttons=el('div',{class:'la-history-browse',hidden:true},
  el('button',{type:'button','aria-label':t('Oldingi sanalar','Earlier dates','Предыдущие даты')},'‹'),
  el('button',{type:'button','aria-label':t('Keyingi sanalar','Later dates','Следующие даты')},'›'));
 const trend=el('div',{class:'la-history-trend','data-skill':key},
  el('header',{class:'la-history-trend-header'},
   el('div',{},el('h2',{},title),sub?el('p',{},sub):null),buttons));
 if(last){
  const summary=el('div',{class:'la-history-kpis'},
    stat(sampleLabel(t,key),String(score.samples),comparison?valueText(key,score):null));
  if(comparison){
   const {best,previous,delta}=comparison;
   const suffix=t(' foiz bandi',' pp',' п.п.');
   const change=stat(t('O‘zgarish','Change','Изменение'),(delta>0?'+':'')+delta+suffix,
    t('Taqqoslash','Compared with','Сравнение')+' · '+dateOf(previous));
   change.dataset.direction=delta>0?'up':delta<0?'down':'same';
   summary.append(
    stat(month?t('Eng yaxshi oy','Best month','Лучший месяц'):t('Eng yaxshi kun','Best day','Лучший день'),rateOf(best),dateOf(best)),
    stat(month?t('So‘nggi oy','Latest month','Последний месяц'):t('So‘nggi kun','Latest day','Последний день'),rateOf(last),dateOf(last)),change);
  }else summary.append(stat(resultLabel(t,key),valueText(key,score),null));
  trend.append(summary);
  const grid=el('div',{class:'la-history-chart-wrap'},el('div',{class:'la-history-axis','aria-hidden':'true'},...['100%','50%','0%'].map(value=>el('span',{},value))));
  const bars=el('div',{class:'la-history-chart',role:'list',tabindex:'0','aria-label':title});
  for(const item of data.series){
   const date=dateOf(item),text=rateOf(item);
   const description=date+' · '+text+' · '+valueText(key,item)+' · '+sampleLabel(t,key)+' · '+item.samples;
   const fill=el('div',{class:'la-history-chart-fill'});
   fill.style.setProperty('--score',text);
   bars.append(el('div',{class:'la-history-chart-item',role:'listitem',title:description,'aria-label':description},
    el('div',{class:'la-history-chart-track'},el('span',{class:'la-history-chart-value'},text),
     fill),
    el('time',{datetime:item.date,title:date},dateLabel(ctx,item.date,data.unit,true)),el('small',{},valueText(key,item))));
  }
  grid.append(bars);trend.append(grid);
  if(comparison)browseChart(bars,buttons,signal);
  else grid.classList.add('la-history-single');
 }else trend.append(el('div',{class:'la-history-empty-chart'},
  el('strong',{},t('Bu davrda baholangan natija yo‘q','No scored results in this period','Нет оценённых результатов за этот период')),
  el('p',{},t('Birinchi baholangan mashqdan keyin diagramma chiqadi.','The trend appears after a scored activity.','График появится после оценённого задания.'))));
 if(last&&(key==='listening'||key==='reading')){
  const breakdown=typeBreakdown(t,data.questionTypes,score);
  if(breakdown)enableTypeView(t,trend,breakdown);
  else if(Array.isArray(data.questionTypes)&&!data.questionTypes.length)
   trend.append(el('small',{class:'la-types-note'},t('Bu natijalarda savol turlari saqlanmagan.',
    'Question types are unavailable for these results.','Типы заданий для этих результатов недоступны.')));
 }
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
   host.replaceChildren(historyChart(ctx,key,validate(data,key,period),flight.signal));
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
