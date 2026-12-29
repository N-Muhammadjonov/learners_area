import {learningHistory} from '../shared/learning-history.js';
import {percentage} from '../shared/history-insights.js';
import {writeDraft} from '../../js/draft-writes.js';
import {el,button,card,navBack,link,viewRegion,post,state,safeArray,txt,label,words,uuid,missing,errMessage} from './shared.js';
import {resourceBlocks} from '../live-classes/resources.js';
function practiceMaterials(ctx,p){const nodes=[],blocks=resourceBlocks(ctx,p.materials);if(blocks)nodes.push(blocks);if(p.practice?.title)nodes.push(el('section',{class:'card flex flex-col gap-3 p-5','data-writing-practice-guide':''},el('h2',{class:'font-display text-lg'},p.practice.title),el('ul',{class:'flex flex-col gap-2'},safeArray(p.practice.instructions).map(text=>el('li',{class:'whitespace-pre-line break-words'},text)))));return nodes;}
/** Original history, prompt, submission editor and teacher feedback pages. */
export function mount(ctx){const host=el('main',{'data-writing-native':'',class:ctx.url.pathname==='/app/writing/history'?'mx-auto w-full min-w-0 max-w-6xl flex flex-col gap-4':'mx-auto max-w-3xl flex flex-col gap-4'});ctx.root.append(host);const parts=ctx.url.pathname.split('/'),mode=parts[3],id=parts[4];if(mode!=='history'&&!uuid(id)){host.append(missing(ctx));return;}
 viewRegion(ctx,host,'writing-'+mode,async data=>{
  if(mode==='history')return renderHistory(ctx,host,data);
  if(mode==='prompts')return renderPrompt(ctx,host,data,id);
  if(mode==='submissions')return renderSubmission(ctx,host,data,id);
 });}
function renderHistory(ctx,host,data){
 const t=ctx.dict.writing,rows=safeArray(data.rows??data.submissions);
 const head=[navBack(ctx),el('h1',{class:'font-display text-2xl'},t.historyTitle)];
 if(!rows.length)head.push(card(el('p',{},ctx.dict.dashboard.noAttemptsYet),link('/app/writing',ctx.dict.dashboard.startWriting,'btn-primary')));
 const attempts=rows.map(x=>{
  const sub=x.submission??x,p=x.prompt??{},ev=x.evaluation;
  const rate=percentage(ev?.overallEstimate,9);
  return {title:[p.taskType==='task1'?t.task1:t.task2,p.category].filter(Boolean).join(' · '),
   group:Number.isFinite(sub.wordCount)?sub.wordCount+' '+ctx.dict.common.words:null,
   date:sub.submittedAt??sub.updatedAt,result:rate===null?'—':ev.overallEstimate.toFixed(1)+' / 9',rate,
   status:(t.status?.[sub.status]??sub.status)+(ev?' · '+ctx.dict.coach.checkedBy+' RIWI':''),
   href:'/app/writing/submissions/'+encodeURIComponent(sub.id)};
 });
 host.replaceChildren(...head,learningHistory(ctx,attempts,{skill:'writing'}));
}
const fromPlan=ctx=>ctx.url.searchParams.get('fromPlan')==='1';
const writingPracticeCopy=ctx=>ctx.locale==='uz'?{
 start:'Yozishni boshlash',save:'Mashqni topshirish',
 confirm:'Javobni rejaga topshirasizmi?',saved:'Javob saqlandi',
 note:'Bu mashq mustaqil tekshirish uchun. Sayt IELTS bandini chiqarmaydi.',
 review:'Savolning barcha qismlariga javob berdingizmi? Dalil yoki misolingizni, imlo va grammatikani tekshiring.',
 min:'Kamida {n} ta so‘z yozing.',
}:{
 start:'Start writing',save:'Submit practice',confirm:'Submit this response for your plan?',
 saved:'Response saved',note:'Review this response yourself. The site does not assign an IELTS band.',
 review:'Check that you covered the prompt. Review your evidence or example, spelling and grammar.',
 min:'Write at least {n} words.',
};

function renderPrompt(ctx,host,data,id){const p=data.prompt??data.detail?.prompt??data;if(!p||p.id!==id){host.replaceChildren(missing(ctx));return;}
 const plan=fromPlan(ctx),copy=writingPracticeCopy(ctx);
 const start=button(plan?copy.start:ctx.dict.writing.practiceTitle,async()=>{start.disabled=true;error.textContent='';try{const x=await post(ctx,'/api/writing/submissions',{promptId:id,promptRevision:p.promptRevision});if(!uuid(x.id))throw Error('Missing id');void ctx.navigate(`/app/writing/submissions/${x.id}${plan?'?fromPlan=1':''}`);}catch(e){error.textContent=errMessage(ctx,e);start.disabled=false;}},{signal:ctx.signal,cls:'btn-secondary'}),error=el('p',{role:'alert',class:'writing-error'});
 host.replaceChildren(navBack(ctx,plan?'/app/assignments#study-plan-30':'/app/writing?tab=exam'),card(el('p',{},p.taskType==='task1'?ctx.dict.writing.task1:ctx.dict.writing.task2, ' · ',p.category??''),el('h1',{class:'font-display text-xl'},p.prompt),el('p',{},ctx.dict.writing.target,': ',String(p.targetWordCount),' ',ctx.dict.common.words)),...practiceMaterials(ctx,p),start,error);}
function renderSubmission(ctx,host,data,id){const d=data.detail??data,s=d.submission,p=d.prompt,f=d.feedback,ev=d.evaluation;if(!s||s.id!==id||!p){host.replaceChildren(missing(ctx));return;}
 host.replaceChildren(navBack(ctx,fromPlan(ctx)?'/app/assignments#study-plan-30':'/app/writing/history'),el('header',{},el('span',{class:'badge'},p.taskType==='task1'?ctx.dict.writing.task1:ctx.dict.writing.task2),el('h1',{class:'font-display text-xl'},p.prompt??(ctx.locale==='uz'?'Asl savol saqlanmagan':'Original prompt unavailable'))));
 host.append(...practiceMaterials(ctx,p));
 if(s.status==='draft'){editor(ctx,host,s,p);return;}
 const copy=writingPracticeCopy(ctx);
 if(s.content)host.append(card(el('h2',{class:'font-semibold'},copy.saved),
  fromPlan(ctx)?el('p',{},copy.review):null,
  el('p',{class:'whitespace-pre-wrap break-words','data-writing-saved-response':''},s.content)));
 if(!ev&&s.status==='submitted'&&p.prompt&&words(s.content??'')>=20&&!fromPlan(ctx)){
  const uz=ctx.locale==='uz';
  const status=el('p',{role:'status','data-writing-evaluation-state':d.evaluationState??'saved'},
    d.evaluationState==='failed'?(uz?'Baholash yakunlanmadi.':'Evaluation did not complete.'):
    d.evaluationState==='evaluating'?(uz?'Baholanmoqda…':'Evaluation in progress…'):'');
  const retry=button(uz?'Baholashni qayta boshlash':'Retry evaluation',async()=>{
   if(retry.disabled)return;
   retry.disabled=true;
   try{await post(ctx,`/api/writing/submissions/${id}/submit`,{},'POST',60000);if(!ctx.signal.aborted)void ctx.refresh();}
   catch(error){if(!ctx.signal.aborted){status.textContent=errMessage(ctx,error);retry.disabled=false;}}
  },{signal:ctx.signal,cls:'btn-secondary',attrs:{'data-writing-retry-evaluation':''}});
  if(d.evaluationState==='evaluating')retry.hidden=true;
  host.append(card(status,retry));
 }
 if(ev){const overview=el('section',{class:'card p-5 flex flex-col gap-3','data-writing-evaluation':''},el('h2',{class:'font-display text-lg'},ctx.dict.coach.checkedBy+' RIWI'));if(ev.overallEstimate!=null)overview.append(el('strong',{class:'text-4xl'},Number(ev.overallEstimate).toFixed(1)));for(const c of safeArray(ev.criteria))overview.append(el('p',{},c.label??c.key,': ',c.limited?ctx.dict.coach.limited:String(c.band??'—')));host.append(overview);}else if(!fromPlan(ctx)) host.append(card(el('p',{},ctx.dict.coach.noEvaluationNoProvider)));
 if(f?.source==='teacher'){
  const createdAt=f.createdAt?new Date(f.createdAt):null;
  const date=createdAt&&Number.isFinite(createdAt.getTime())
   ?new Intl.DateTimeFormat(ctx.locale==='uz'?'uz-UZ':'en-GB',{dateStyle:'medium',timeZone:'Asia/Tashkent'}).format(createdAt)
   :null;
  const band=(typeof f.overallBand==='number'||typeof f.overallBand==='string'&&f.overallBand.trim())&&Number.isFinite(Number(f.overallBand))
   ?Number(f.overallBand).toFixed(1):null;
  const labels=ctx.locale==='uz'?{title:'O‘qituvchi izohi',band:'Umumiy ball'}:{title:'Teacher feedback',band:'Overall band'};
  host.append(card(el('section',{'data-writing-teacher-feedback':''},
   el('h2',{class:'font-semibold'},labels.title),
   band===null?null:el('p',{},labels.band+' '+band),
   date?el('time',{datetime:f.createdAt},date):null,
   el('p',{class:'whitespace-pre-line'},f.comment??f.content??f.body??''))));
 }
}
function editor(ctx,host,submission,prompt){const dict=ctx.dict,plan=fromPlan(ctx),copy=writingPracticeCopy(ctx);
 const minimum=plan?(prompt.minimumWordCount??(prompt.taskType==='task2'?250:150)):20;let content=submission.content??'',saveTimer=null,lastSaved=content,busy=false,saveState='idle';const field=el('textarea',{class:'input writing-editor',spellcheck:'true','aria-label':dict.writing.wordCount});field.value=content;
 const count=el('span',{class:'text-sm'},''),status=el('span',{role:'status',class:'text-sm text-ink-500'}),error=el('p',{class:'writing-error',role:'alert'});
 function update(){count.textContent=`${dict.writing.wordCount}: ${words(content)} / ${prompt.targetWordCount}`;status.textContent=saveState==='saving'?dict.common.saving:saveState==='saved'?dict.common.saved:'';submit.disabled=busy||words(content)<minimum;}
 const draftPath=`/api/writing/submissions/${submission.id}`;
 function save(value){
  if(!ctx.signal.aborted){saveState='saving';update();}
  return writeDraft(draftPath,async()=>{
   if(value===lastSaved)return;
   const body={content:value};
   await post({},draftPath,body,'PATCH',12000,{
     keepalive:new TextEncoder().encode(JSON.stringify(body)).byteLength<=60000});
   lastSaved=value;
  }).then(()=>{
   if(!ctx.signal.aborted&&content===value){saveState='saved';error.textContent='';update();}
  },e=>{
   if(!ctx.signal.aborted&&content===value){saveState='idle';error.textContent=errMessage(ctx,e);update();}
   throw e;
  });
 }
 field.addEventListener('input',()=>{
  if(busy)return;
  content=field.value;saveState='idle';clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>void save(content).catch(()=>{}),300);
  update();
 },{signal:ctx.signal});
 const submit=button(plan?copy.save:dict.writing.submit,async()=>{if(busy||words(content)<minimum)return;if(!window.confirm(plan?copy.confirm:dict.writing.submitConfirm))return;busy=true;submit.disabled=true;field.readOnly=true;error.textContent='';clearTimeout(saveTimer);try{await save(content);await post(ctx,`/api/writing/submissions/${submission.id}/submit${plan?'?mode=practice':''}`,{},'POST',60000);void ctx.refresh();}catch(e){if(e.saved&&!ctx.signal.aborted){void ctx.refresh();return;}error.textContent=e.code==='too_short'?(plan?copy.min.replace('{n}',String(minimum)):dict.writing.tooShortSubmit):errMessage(ctx,e);}finally{busy=false;field.readOnly=false;update();}},{signal:ctx.signal});
 const flush=()=>{clearTimeout(saveTimer);if(!busy)void save(content).catch(()=>{});};
 window.addEventListener('pagehide',flush,{signal:ctx.signal});
 ctx.signal.addEventListener('abort',flush,{once:true});if(plan)host.append(el('p',{class:'text-sm text-ink-500'},copy.note+' '+copy.min.replace('{n}',String(minimum))));host.append(field,el('div',{class:'flex flex-wrap items-center justify-between gap-2'},count,status),error,submit);update();}
