import {el} from '../../js/dom.js';
import {api} from '../../js/api-client.js';
import {goalFor,goalStats,rounds,stagesPerExtract as steps} from '../study-plan/reading-goal.js';
import {ASSIGNMENTS_PATH,loadSequence,SEQUENCE_API,validateSequence} from '../study-plan/sequence-view.js';
import {practiceLanguage} from './practice-language.js';

const btn=(action,...children)=>el('button',{type:'button',class:'qp-btn','data-qp-action':action},...children);
const count=s=>s.done+' / '+s.total;

// Resolve the ordinal against the signed-in learner's actual plan, including
// rescheduled and completed days. Query parameters cannot unlock future work.
export async function openPracticeDay(ctx,mount){
 const {root,signal}=ctx;
 const {say:tr,titles}=practiceLanguage(ctx.uiLocale??ctx.locale);
 const back=tr('Rejaga qaytish','Back to plan','К плану');
 const host=el('div',{class:'qp','role':'status'},tr('Mashqlar yuklanmoqda…','Loading exercises…','Загрузка заданий…'));
 root.append(host);
 const day=Number(ctx.url.searchParams.get('planDay'));
 let data;
 try{
  data=validateSequence(await loadSequence(signal));
 }catch{
  if(signal.aborted)return;
  const retry=btn('reload',tr('Qayta urinish','Retry','Повторить'));
  retry.addEventListener('click',()=>{host.remove();void openPracticeDay(ctx,mount);},{once:true});
  host.replaceChildren(el('p',{},tr('Reja yuklanmadi.','Could not load the plan.','Не удалось загрузить план.')),retry,
   el('a',{href:ASSIGNMENTS_PATH,class:'qp-plan-link'},back));
  return;
 }
 if(signal.aborted)return;
 const goal=goalFor(data.days?.[day-1]);
 if(!goal||goal.day!==day||!data.cycleId||day>data.currentDay||
    (day===data.currentDay&&data.sundayProgramme?.active)){
  host.replaceChildren(el('p',{},tr('Bu kun hali ochilmagan.','This day is unavailable.','Этот день недоступен.')),
   el('a',{href:ASSIGNMENTS_PATH,class:'qp-plan-link'},back));
  return;
 }
 host.remove();
 mount(ctx,practiceDay(data.cycleId,goal,titles,tr,signal));
}

export function practiceDay(cycleId,goal,titles,tr,signal){
 const {day,types,first,size}=goal;
 const dayTitle=tr(day+'-kun','Day '+day,'День '+day);
 const link=()=>el('a',{class:'qp-plan-link',href:ASSIGNMENTS_PATH+'-day-'+day},
  '← '+tr('Reja','Plan','План')+' · '+dayTitle);
 const stats=r=>goalStats(goal,r);
 const index=(t,k,n)=>(n-first)*size+types.indexOf(t)*steps+k;
 const locate=i=>[types[Math.floor(i/steps)%types.length],i%steps,first+Math.floor(i/size)];
 const missing=(r=0,from=0)=>{
  const marks=stats(r).marks;
  let next=marks.indexOf('-',from);
  if(next<0)next=marks.indexOf('-');
  return next<0?null:locate(r*size+next);
 };
 function target(r,pos){
  const start=pos*steps;
  const j=stats(r).marks.slice(start,start+steps).indexOf('-');
  return locate(r*size+start+Math.max(0,j));
 }
 function bar(t,n){
  const round=n-first,s=stats(round);
  return el('div',{class:'qp-day-bar'},
   el('div',{class:'qp-day-meta'},
    el('strong',{},round?tr('Qo‘shimcha','Extra practice','Дополнительно')+' '+round+' / 3':dayTitle),
    el('progress',{max:size,value:s.done,'aria-label':dayTitle}),el('b',{},count(s))),
   el('div',{class:'qp-day-groups'},types.map((type,i)=>{
    const marks=s.marks.slice(i*steps,(i+1)*steps);
    const control=btn('group:'+i,el('span',{},titles[type]),el('b',{},marks.replaceAll('-','').length+' / 5'));
    if(type===t)control.setAttribute('aria-current','true');
    return control;
   })));
 }
 function summary(r){
  const s=stats(r);
  const go=missing(r);
  const missed=Array.from(s.marks,(v,i)=>v==='0'?i:-1).filter(i=>i>=0);
  const action=idx=>btn('planned:'+idx,idx<size?tr('Davom etish','Continue','Продолжить'):
   tr('Qo‘shimcha mashq','Extra practice','Ещё задания')+' '+Math.floor(idx/size));
  return el('div',{class:'qp-day-summary'},
   el('div',{class:'qp-results'},[
    [tr('Bajarildi','Answered','Выполнено'),count(s)],
    [tr('To‘g‘ri','Correct','Верно'),s.done?s.correct+' / '+s.done:'—'],
    [tr('Xatolar','Mistakes','Ошибки'),String(missed.length)]
   ].map(([label,value])=>el('div',{class:'qp-metric'},el('small',{},label),el('strong',{},value)))),
   types.map((type,i)=>{
    const slice=s.marks.slice(i*steps,(i+1)*steps);
    return btn('group:'+i,el('span',{},titles[type]),el('b',{},slice.replace(/[^1]/g,'').length+' / 5'));
   }),
   missed.length?btn('planned:'+(r*size+missed[0]),tr('Xatolarni tuzatish','Review mistakes','Исправить ошибки')):null,
   go?action(index(...go)):null,
   !go?el('p',{},r===0?tr('Bugungi tayyorgarlik tugadi. Reading topshirig‘i alohida bajariladi.',
    'Warm-up complete. The Reading assignment is separate.',
    'Разминка завершена. Задание по чтению выполняется отдельно.'):
    tr('Qo‘shimcha mashq yakunlandi.','Extra practice complete.','Дополнительные задания выполнены.')):null,
   link(),
   !missing()?el('details',{class:'qp-bonus'},el('summary',{},
    tr('Qo‘shimcha parchalar','Extra extracts','Дополнительные отрывки')),
    Array.from({length:rounds-1},(_,i)=>{
     const m=missing(i+1);
     return btn('planned:'+(m?index(...m):(i+1)*size),
      tr('To‘plam','Set','Набор')+' '+(i+1),el('b',{},count(stats(i+1))));
    })):null);
 }
 async function submit(t,k,n,answers){
  const slot=index(t,k,n);
  const res=await api.request(SEQUENCE_API+'/reading/answer',{method:'POST',signal,
   body:{cycleId,day,index:slot,answers}});
  if(typeof res?.correct!=='boolean'||typeof res.marks!=='string'||res.marks.length!==goal.marks.length||
     /[^01-]/.test(res.marks)||res.marks[slot]!==String(Number(res.correct)))throw Error('invalid_progress');
  goal.marks=res.marks;
  return res.correct;
 }
 return {key:cycleId+':'+day,first,size,types,link,dayTitle,index,locate,missing,target,bar,stats,summary,submit};
}
