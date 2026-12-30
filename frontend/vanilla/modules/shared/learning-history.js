import {el} from '../../js/dom.js';
import {insights,percentage,translate} from './history-insights.js';
import {api} from '../../js/api-client.js';

const day=86400000,offset=5*3600000;
export function periodStart(period,now=Date.now()){
 // The academy uses Tashkent time, including for students abroad.
 const d=new Date(now+offset);
 const midnight=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-offset;
 if(period==='week')return midnight-((d.getUTCDay()+6)%7)*day;
 if(period==='month')return midnight-(d.getUTCDate()-1)*day;
 return -Infinity;
}
export function periodEnd(period,start){
 if(period==='week')return start+7*day;
 if(period==='month')return periodStart('month',start+31*day);
 return Infinity;
}

export function historyLabel(ctx){return ctx.dict.common.history;}

export function examHistory(ctx,rows,skill){
 const t=translate(ctx);
 return learningHistory(ctx,rows.map(({attempt:a,test,passage})=>({
  title:(skill==='listening'?test:passage).title,date:a.submittedAt??a.startedAt,
  result:a.status==='completed'&&percentage(a.score,a.totalQuestions)!==null?a.score+' / '+a.totalQuestions:'—',
  status:a.status==='completed'?t('Tugallangan','Completed','Завершено'):t('Davom etmoqda','In progress','В процессе'),
  rate:a.status==='completed'?percentage(a.score,a.totalQuestions):null,
  href:'/app/'+skill+'/attempts/'+encodeURIComponent(a.id)
 })),{skill});
}

/** One keyboard-accessible results table, using the existing review URLs and
 * keeping audio, transcript and retry controls inside the Speaking details. */
export function learningHistory(ctx,rows,{request,skill}={}){
 const {signal}=ctx,t=translate(ctx),packs=skill==='vocabulary',stats=insights(ctx,skill);
 const title=packs?t('To‘plamlar','Collections','Подборки'):t('Urinishlar','Attempts','Попытки');
 const resultTitle=['writing','speaking'].includes(skill)?t('Taxminiy band','Estimated band','Оценочный балл'):t('Natija','Result','Результат');
 const dates=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tashkent',day:'2-digit',month:'2-digit',year:'numeric'});
 const controls=el('div',{class:'la-history-filters',role:'group','aria-label':t('Davr','Period','Период')});
 const count=el('span',{class:'meta-text','aria-live':'polite'});
 const body=el('div',{class:'la-history-list'});
 const paging=el('div',{class:'la-history-pages'});
 const host=el('section',{class:'la-history','data-learning-history':'','data-skill':skill,'aria-label':title},
  controls,stats.host,el('div',{class:'panel la-history-panel'},
   el('header',{},el('h2',{class:'card-title'},title),count),
   el('div',{class:'la-history-line la-history-labels'},[packs?t('To‘plam','Collection','Подборка'):t('Mashq','Exercise','Задание'),packs?t('So‘nggi sana','Last used','Последний раз'):t('Sana','Date','Дата'),resultTitle,packs?t('Javoblar','Answers','Ответы'):t('Holat','Status','Статус')].map(s=>el('span',{},s))),
   body,paging));
 let selected='all',page=1,requestLife,rollover;
 // Refresh the list and both cards together. Browser timers cap out before a full month.
 function schedule(end){
  window.clearTimeout(rollover);
  if(!Number.isFinite(end)||signal.aborted)return;
  rollover=window.setTimeout(()=>{
   if(Date.now()<end)schedule(end);
   else void show(selected,1,true);
  },Math.min(end-Date.now()+1000,2147483647));
 }
 const buttons=new Map();
 const action=(text,onClick)=>{const b=el('button',{type:'button',class:'btn-secondary'},text);b.addEventListener('click',onClick);return b;};
 function line(row){
  const when=Date.parse(row.date);
  const content=[el('strong',{},row.title,row.group?el('small',{class:'la-history-source'},row.group):null),el('time',{datetime:row.date},Number.isFinite(when)?dates.format(when).replaceAll('/','.'):'—'),
   el('span',{class:'la-history-result'},row.result,row.rate!=null?el('b',{},row.rate+'%'):null),el('span',{class:'la-history-status'},row.status)];
  const attrs={class:'la-history-line'};
  if(row.detail)return el('details',{},el('summary',attrs,content),row.detail);
  return row.href?el('a',{...attrs,href:row.href},content):el('div',attrs,content);
 }
 async function show(period,next=1,refresh=false){
  if(signal.aborted)return;
  if(refresh||(page===1&&next===1)||period!==selected)void stats.load(period);
  selected=period;page=next;
  const start=periodStart(period),end=periodEnd(period,start);
  schedule(end);
  for(const [key,b] of buttons)b.setAttribute('aria-pressed',String(key===selected));
  for(const player of body.querySelectorAll('audio'))if(!player.paused)player.pause();
  paging.replaceChildren();
  let items,more,empty;
  if(request){
   requestLife?.abort();
   const life=requestLife=new window.AbortController();
   body.replaceChildren(el('p',{role:'status'},ctx.dict.common.loading));count.textContent='';
   try{
    const result=await request(selected,page,life.signal,()=>{
     if(!life.signal.aborted)void show(period,next,true);
    });
    if(life.signal.aborted)return;
    items=result.rows;more=result.more;empty=result.empty;
   }catch{
    if(life.signal.aborted)return;
    body.replaceChildren(el('p',{role:'alert'},ctx.dict.auth.errorServer),
     action(ctx.dict.globalDictionary.retry,()=>show(period,next)));return;
   }
   count.textContent=page>1||more?t('Sahifa ','Page ','Страница ')+page:String(items.length);
  }else{
   const filtered=period==='all'?rows:rows.filter(r=>{
    const when=Date.parse(r.date);
    return when>=start&&when<end;
   });
   items=filtered.slice((page-1)*50,page*50);more=page*50<filtered.length;
   count.textContent=String(filtered.length);
  }
  body.replaceChildren(...items.map(line));
  if(!items.length)body.append(empty??el('p',{class:'meta-text'},t('Bu davrda urinishlar yo‘q.','No attempts in this period.','Нет попыток за этот период.')));
  if(page>1)paging.append(action(t('Oldingi','Previous','Назад'),()=>show(selected,page-1)));
  if(more)paging.append(action(t('Keyingi','Next','Далее'),()=>show(selected,page+1)));
 }
 for(const [key,label] of [['all',t('Barchasi','All','Все')],['week',t('Bu hafta','This week','За неделю')],['month',t('Bu oy','This month','За месяц')]]){
  const b=action(label,()=>{if(selected!==key)void show(key);});
  b.dataset.period=key;buttons.set(key,b);controls.append(b);
 }
 signal.addEventListener('abort',()=>{requestLife?.abort();window.clearTimeout(rollover);},{once:true});
 const start=ctx.url?.searchParams.get('period');
 void show(buttons.has(start)?start:'all');return host;
}

export function practiceHistory(ctx,skill){
 const t=translate(ctx);
 const outcomes={correct:t('To‘g‘ri','Correct','Верно'),incorrect:t('Xato','Incorrect','Ошибка'),
  completed:t('Tugallangan','Completed','Выполнено'),practiced:t('Mashq qilindi','Practiced','Практика'),
  mostly_correct:t('Deyarli to‘g‘ri','Mostly correct','Почти верно'),
  needs_correction:t('Tuzatish kerak','Needs correction','Нужны исправления')};
 return learningHistory(ctx,[],{skill,async request(period,page,signal){
  const result=await api.request('/api/learning/history/'+skill+'?period='+period+'&page='+page,{signal,fresh:true});
  if(result.skill!==skill||!Array.isArray(result.rows)||typeof result.more!=='boolean')throw Error('invalid_history_page');
  if(skill==='vocabulary'){
   const labels={pack:t('Mavzuli to‘plam','Topic pack','Тематический набор'),
    folder:t('Papka yoki fayl','Folder or file','Папка или файл'),other:t('Boshqa','Other','Другое')};
   return {more:result.more,rows:result.rows.map(row=>({
    title:row.title||t('Shaxsiy lug‘at','Personal vocabulary','Личный словарь'),
    group:labels[row.kind],date:row.date,status:String(row.count),
    result:row.graded?row.correct+' / '+row.graded:'—',rate:percentage(row.correct,row.graded)
   }))};
  }
  const grammar=ctx.dict.grammar;
  const names=new Map([['correct_it',grammar.correctIt],['translate_it',grammar.translateTitle],
   ['activate_it',grammar.activateTitle],['production',t('Gap tuzish','Sentence writing','Составление предложений')]]);
  let titles;
  if(result.rows.some(r=>r.title?.startsWith('GM-T'))){
   const {masteryIndex}=await import('../grammar/mastery-v62/index.js');
   titles=new Map(masteryIndex.map(unit=>[unit.id,unit.title]));
  }
  return {more:result.more,rows:result.rows.map(row=>({
   title:(titles?.get(row.title)??names.get(row.title)??row.title??ctx.dict.nav[skill])+(row.stage!=null?' · '+(row.stage+1)+'.'+(row.exercise+1):''),
   date:row.date,result:row.result==='topic'?row.earned+' / '+row.possible:
    row.count!=null?row.count+t(' ta javob',' answers',' ответов'):'—',
   rate:row.result==='topic'?percentage(row.earned,row.possible):null,
   status:outcomes[row.result]??'—'
  }))};
 }});
}
