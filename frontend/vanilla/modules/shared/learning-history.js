import {el} from '../../js/dom.js';
import {api} from '../../js/api-client.js';

const day=86400000;
export function periodStart(period,now=Date.now()){
 // The academy uses Tashkent time, including for students abroad.
 const offset=5*3600000,d=new Date(now+offset);
 const midnight=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-offset;
 if(period==='week')return midnight-((d.getUTCDay()+6)%7)*day;
 if(period==='month')return midnight-(d.getUTCDate()-1)*day;
 return -Infinity;
}

export function historyLabel(ctx){return ctx.dict.common.history;}

export function examHistory(ctx,rows,skill){
 const uz=ctx.locale==='uz';
 return learningHistory(ctx,rows.map(({attempt:a,test,passage})=>({
  title:(skill==='listening'?test:passage).title,date:a.submittedAt??a.startedAt,
  result:a.score!=null&&a.totalQuestions!=null?a.score+' / '+a.totalQuestions:'—',
  status:a.status==='completed'?(uz?'Tugallangan':'Completed'):(uz?'Davom etmoqda':'In progress'),
  href:'/app/'+skill+'/attempts/'+encodeURIComponent(a.id)
 })));
}

/** One keyboard-accessible results table, using the existing review URLs and
 * keeping audio, transcript and retry controls inside the Speaking details. */
export function learningHistory(ctx,rows,{request}={}){
 const {signal,locale}=ctx,uz=locale==='uz';
 const t=(local,en)=>uz?local:en;
 const title=t('Urinishlar','Attempts');
 const dates=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tashkent',day:'2-digit',month:'2-digit',year:'numeric'});
 const controls=el('div',{class:'la-history-filters',role:'group','aria-label':t('Davr','Period')});
 const count=el('span',{class:'meta-text','aria-live':'polite'});
 const body=el('div',{class:'la-history-list'});
 const paging=el('div',{class:'la-history-pages'});
 const host=el('section',{class:'la-history','data-learning-history':'','aria-label':title},
  controls,el('div',{class:'panel la-history-panel'},
   el('header',{},el('h2',{class:'card-title'},title),count),
   el('div',{class:'la-history-line la-history-labels'},[t('Mashq','Exercise'),t('Sana','Date'),t('Natija','Result'),t('Holat','Status')].map(s=>el('span',{},s))),
   body,paging));
 let selected='all',page=1,requestLife;
 const buttons=new Map();
 const action=(text,onClick)=>{const b=el('button',{type:'button',class:'btn-secondary'},text);b.addEventListener('click',onClick);return b;};
 function line(row){
  const when=Date.parse(row.date);
  const content=[el('strong',{},row.title),el('time',{datetime:row.date},Number.isFinite(when)?dates.format(when).replaceAll('/','.'):'—'),
   el('span',{},row.result),el('span',{class:'la-history-status'},row.status)];
  const attrs={class:'la-history-line'};
  if(row.detail)return el('details',{},el('summary',attrs,content),row.detail);
  return row.href?el('a',{...attrs,href:row.href},content):el('div',attrs,content);
 }
 async function show(period,next=1){
  if(signal.aborted)return;
  selected=period;page=next;
  for(const [key,b] of buttons)b.setAttribute('aria-pressed',String(key===selected));
  for(const player of body.querySelectorAll('audio'))if(!player.paused)player.pause();
  paging.replaceChildren();
  let items,more;
  if(request){
   requestLife?.abort();
   const life=requestLife=new window.AbortController();
   body.replaceChildren(el('p',{role:'status'},ctx.dict.common.loading));count.textContent='';
   try{
    const result=await request(selected,page,life.signal);
    if(life.signal.aborted)return;
    items=result.rows;more=result.more;
   }catch{
    if(life.signal.aborted)return;
    body.replaceChildren(el('p',{role:'alert'},ctx.dict.auth.errorServer),
     action(ctx.dict.globalDictionary.retry,()=>show(period,next)));return;
   }
   count.textContent=t('Sahifa ','Page ')+page;
  }else{
   const start=periodStart(period);
   const filtered=period==='all'?rows:rows.filter(r=>Date.parse(r.date)>=start);
   items=filtered.slice((page-1)*50,page*50);more=page*50<filtered.length;
   count.textContent=String(filtered.length);
  }
  body.replaceChildren(...items.map(line));
  if(!items.length)body.append(el('p',{class:'meta-text'},t('Bu davrda urinishlar yo‘q.','No attempts in this period.')));
  if(page>1)paging.append(action(t('Oldingi','Previous'),()=>show(selected,page-1)));
  if(more)paging.append(action(t('Keyingi','Next'),()=>show(selected,page+1)));
 }
 for(const [key,label] of [['all',t('Barchasi','All')],['week',t('Bu hafta','This week')],['month',t('Bu oy','This month')]]){
  const b=action(label,()=>{if(selected!==key)void show(key);});
  b.dataset.period=key;buttons.set(key,b);controls.append(b);
 }
 signal.addEventListener('abort',()=>requestLife?.abort(),{once:true});
 void show('all');return host;
}

export function practiceHistory(ctx,skill){
 const uz=ctx.locale==='uz';
 const outcomes=uz?{correct:'To‘g‘ri',incorrect:'Xato',completed:'Tugallangan',practiced:'Mashq qilindi'}:
  {correct:'Correct',incorrect:'Incorrect',completed:'Completed',practiced:'Practiced'};
 const completed=outcomes.completed;
 return learningHistory(ctx,[],{async request(period,page,signal){
  const result=await api.request('/api/learning/history/'+skill+'?period='+period+'&page='+page,{signal});
  let titles;
  if(skill==='grammar'&&result.rows.some(r=>r.title?.startsWith('GM-T'))){
   const {masteryIndex}=await import('../grammar/mastery-v62/index.js');
   titles=new Map(masteryIndex.map(unit=>[unit.id,unit.title]));
  }
  return {more:result.more,rows:result.rows.map(row=>({
   title:(titles?.get(row.title)??row.title??ctx.dict.nav[skill])+(row.stage!=null?' · '+(row.stage+1)+'.'+(row.exercise+1):''),
   date:row.date,result:row.count!=null?row.count+(uz?' ta javob':' answers'):outcomes[row.result]??'—',status:completed
  }))};
 }});
}
