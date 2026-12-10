/** Native Writing grammar catalogue for the revised 51-chapter curriculum. */
import {h} from '../../js/native.js';
import {BackLink} from '../shared/presentation.js';
import {api} from '../../js/api-client.js';
import {SEQUENCE_API} from '../study-plan/sequence-view.js';
import {grammarPracticeHref} from './practice-route.js';
import {mountWritingChapter} from './writing-v2-runtime.js';

const PATH='/modules/grammar/writing-v2/';
const GROUPS={academic:'Academic Task 1',general:'General Task 1',task2:'Task 2'};
const cache=new Map();
export function loadWritingAsset(name){
 if(!/^(?:index|models|foundation|learning-route|(?:academic|general|task2)-[0-9]{2})\.json$/.test(name))return Promise.reject(Error('Invalid Writing asset'));
 if(cache.has(name))return cache.get(name);
 const pending=fetch(PATH+name,{credentials:'same-origin',cache:'force-cache',headers:{Accept:'application/json'}})
  .then(r=>{if(!r.ok)throw Error('Writing content request failed: '+r.status);return r.json()})
  .catch(e=>{cache.delete(name);throw e});
 cache.set(name,pending);return pending;
}
const searchText=value=>String(value??'').normalize('NFKC').replace(/[‘’ʻʼ]/g,"'").replace(/[–—]/g,'-').toLocaleLowerCase().replace(/\s+/g,' ').trim();
export function filterWritingChapters(index,group,query){
 const terms=searchText(query).split(' ').filter(Boolean);
 return index.chapters.filter(c=>{
  if(group!=='all'&&c.group!==group)return false;
  const rules=index.rules.filter(r=>r.chapter===c.id);
  const haystack=searchText([c.title,c.description,c.id,GROUPS[c.group],...rules.flatMap(r=>[r.id,r.title,r.summary,r.formula])].join(' '));
  return terms.every(term=>haystack.includes(term));
 });
}
export function resolveWritingEntry(index,id){
 const rule=index.rules.find(r=>r.id===id);
 const chapter=index.chapters.find(c=>c.id===(rule?.chapter||id)||c.aliases?.includes(id));
 return chapter?{chapter,rule}:null;
}
export function writingChapterStorageKey(context,id){
 return 'la:grammar:writing:interactive:v2:'+encodeURIComponent(context.session?.user?.id||'anonymous')+':'+id;
}
function chapterProgress(context,chapter){
 const total=chapter.rules.length*52+2;
 try{
  const value=JSON.parse(localStorage.getItem(writingChapterStorageKey(context,chapter.id))||'{}');
  const done=Object.values(value).filter(r=>r?.status==='correct'||r?.status==='reviewed').length;
  return Math.min(done,total)+'/'+total;
 }catch{return '0/'+total;}
}
function styles(){
 for(const name of ['book.css','book-skill.css']){
  const href='/modules/grammar/'+name;
  if(!document.querySelector('link[href="'+href+'"]'))document.head.append(h('link',{rel:'stylesheet',href}));
 }
}
const tr=(ctx,uz,en)=>ctx.locale==='en'?en:uz;
export async function mountWritingV2Catalog(context,host){
 styles();
 const status=h('p',{role:'status',class:'grammar-book-count'},tr(context,'Kitob yuklanmoqda…','Loading book…'));
 const retry=h('button',{type:'button',class:'btn-secondary',hidden:true},tr(context,'Qayta urinish','Try again'));
 host.append(status,retry);
 async function load(){
  retry.hidden=true;
  try{
   const index=await loadWritingAsset('index.json');if(context.signal?.aborted)return;
   if(index.version!==2||index.chapters.length!==51||index.rules.length!==120)throw Error('Invalid Writing index');
   status.remove();retry.remove();
   const search=h('input',{type:'search',class:'grammar-book-search','data-writing-grammar-search':'','aria-label':tr(context,'Grammatika mavzularini qidirish','Search grammar topics'),placeholder:tr(context,'Mavzu yoki qoida qidiring…','Search topics or rules…')});
   const count=h('p',{class:'grammar-book-count',role:'status'});
   const grid=h('div',{class:'grammar-book-grid','data-grammar-skill-grid':'writing'});
   const empty=h('p',{class:'grammar-book-empty',hidden:true},tr(context,'Hech qanday bob topilmadi.','No chapter matched the search.'));
   const tasks=[['all',tr(context,'Barchasi','All')],['task1','Task 1'],['task2','Task 2']].map(([id,label])=>h('button',{type:'button',class:'btn-secondary grammar-book-level','data-writing-task':id,'aria-pressed':'false'},label));
   const types=[['academic','Academic'],['general','General Training']].map(([id,label])=>h('button',{type:'button',class:'btn-secondary grammar-book-level','data-writing-track':id,'aria-pressed':'false'},label));
   const typeBox=h('div',{class:'grammar-book-level-group grammar-skill-groups',role:'group','aria-label':'Task 1 type'},types);
   let task='all',track='academic';
   function active(button,yes){button.setAttribute('aria-pressed',String(yes));button.classList.toggle('btn-primary',yes);button.classList.toggle('btn-secondary',!yes);}
   function refresh(){
    tasks.forEach(b=>active(b,b.dataset.writingTask===task));types.forEach(b=>active(b,b.dataset.writingTrack===track));typeBox.hidden=task!=='task1';
    const group=task==='task1'?track:task;
    const entries=filterWritingChapters(index,group,search.value);
    grid.replaceChildren(...entries.map(c=>h('article',{class:'grammar-book-card grammar-skill-card','data-grammar-skill-unit':c.id},
      h('div',{class:'grammar-book-card-top'},h('span',{class:'grammar-book-code'},GROUPS[c.group]+' · '+c.id),h('span',{class:'grammar-book-stage'},c.rules.length+' '+tr(context,'qoida','rules'))),
      h('h2',{class:'grammar-book-card-title'},c.title),h('p',{class:'grammar-book-card-summary'},c.description),
      h('div',{class:'grammar-book-card-bottom'},h('span',{class:'grammar-book-progress'},chapterProgress(context,c)+' '+tr(context,'mashq','activities')),
       h('a',{class:'btn-primary grammar-book-card-link',href:grammarPracticeHref('/app/grammar?tab=writing&book='+c.id),'data-grammar-skill-open':c.id},tr(context,'Ochish','Open'))))));
    count.textContent=entries.length+' '+tr(context,'ta bob','chapters');empty.hidden=entries.length>0;
   }
   search.addEventListener('input',refresh,{signal:context.signal});
   tasks.forEach(b=>b.addEventListener('click',()=>{task=b.dataset.writingTask;refresh()},{signal:context.signal}));
   types.forEach(b=>b.addEventListener('click',()=>{track=b.dataset.writingTrack;refresh()},{signal:context.signal}));
   host.append(h('section',{class:'grammar-book-catalog grammar-skill-catalog','data-grammar-skill-catalog':'writing','data-route-usable':'grammar-skill-writing'},
    h('header',{class:'grammar-book-heading'},h('h1',{},'Grammar for Writing'),h('div',{class:'grammar-book-level-group'},h('a',{class:'btn-secondary',href:grammarPracticeHref('/app/grammar?tab=writing&book=guide')},tr(context,'O‘rganish yo‘li','Learning path')),h('a',{class:'btn-secondary',href:grammarPracticeHref('/app/grammar?tab=writing&book=glossary')},tr(context,'Atamalar','Glossary')))),
    h('div',{class:'grammar-book-controls'},h('label',{class:'grammar-book-search-box','data-writing-grammar-search-box':''},h('span',{class:'grammar-book-search-icon','aria-hidden':'true'},'⌕'),search),
    h('div',{class:'grammar-book-level-group grammar-skill-groups',role:'group','aria-label':'Writing task'},tasks),typeBox),count,grid,empty));
   refresh();
  }catch(error){if(!context.signal?.aborted){status.textContent=tr(context,'Kitob yuklanmadi.','Could not load book.');retry.hidden=false;}}
 }
 retry.addEventListener('click',()=>void load(),{signal:context.signal});
 await load();
}

export async function mountWritingV2Detail(context,host,id){
 styles();
 const back=()=>BackLink({fallbackHref:'/app/grammar?tab=writing',label:'Back',className:'btn-ghost grammar-book-back','data-grammar-skill-back':''});
 const status=h('p',{role:'status',class:'grammar-book-count'},tr(context,'Dars yuklanmoqda…','Loading lesson…'));
 const retry=h('button',{type:'button',class:'btn-secondary',hidden:true},tr(context,'Qayta urinish','Try again'));
 const target=h('div',{class:'grammar-book-exercise-host','data-grammar-skill-exercise':id});
 host.replaceChildren(h('section',{class:'grammar-book-detail grammar-skill-detail','data-route-usable':'grammar-skill-writing-detail','data-grammar-skill-detail':id},back(),status,retry,target));
 async function load(){
  retry.hidden=true;
  try{
   const index=await loadWritingAsset('index.json');if(context.signal?.aborted)return;
   const initialView=['guide','glossary'].includes(id)?id:null;const match=resolveWritingEntry(index,initialView?index.chapters[0].id:id);if(!match){status.textContent=tr(context,'Dars topilmadi.','Lesson not found.');return;}
   const [chapters,models,foundation,learningRoute]=await Promise.all([loadWritingAsset(match.chapter.shard),loadWritingAsset(index.models),loadWritingAsset('foundation.json'),loadWritingAsset('learning-route.json')]);
   if(context.signal?.aborted)return;
   const chapter=chapters.find(c=>c.id===match.chapter.id);if(!chapter)throw Error('Writing chapter missing');
   const shadow=target.shadowRoot||target.attachShadow({mode:'open'});
   shadow.replaceChildren(h('link',{rel:'stylesheet',href:'/modules/grammar/writing-v2-runtime.css'}));
   mountWritingChapter(shadow,{chapter,models,foundation,learningRoute,index,storageKey:writingChapterStorageKey(context,chapter.id),prepStorageKey:writingChapterStorageKey(context,'prerequisites:v1'),initialRule:match.rule?.id,initialView,signal:context.signal,
    onNavigate:next=>void context.navigate(grammarPracticeHref('/app/grammar?tab=writing&book='+encodeURIComponent(next))),
    onBack:()=>void context.navigate('/app/grammar?tab=writing'),
    onVerify:async(ruleId,answers)=>{
     const data=await api.request(SEQUENCE_API,{signal:context.signal,fresh:true});
     if(context.signal?.aborted)return '';
     const expected='/app/grammar?tab=writing&book='+encodeURIComponent(ruleId);
     const task=data?.days?.[data.currentDay-1]?.tasks?.find(t=>['grammar','writing'].includes(t.kind)&&t.status==='ready'&&t.href===expected);
     if(data?.state!=='active'||!task)return tr(context,'Mashqlar brauzerda saqlandi. Joriy rejada bu qoida belgilanmagan.','Exercises saved in this browser; this rule is not assigned in the current plan.');
     try{
      const result=await api.request(SEQUENCE_API+'/grammar/verify',{method:'POST',signal:context.signal,body:{day:data.currentDay,answers,kind:task.kind}});
      if(!result?.days)throw Error('invalid_plan_response');
      return tr(context,'Rejadagi dars serverda tasdiqlandi.','Plan lesson verified by the server.');
     }catch(e){return e?.status===422?tr(context,'Har bir blokda kamida 75% to‘g‘ri javob kerak.','At least 75% correct answers in each block is required.'):tr(context,'Natija tasdiqlanmadi. Qayta urinib ko‘ring.','Could not verify the result. Try again.');}
    }});
   status.hidden=true;
  }catch(error){if(!context.signal?.aborted){status.hidden=false;status.textContent=tr(context,'Dars yuklanmadi.','Could not load lesson.');retry.hidden=false;}}
 }
 retry.addEventListener('click',()=>void load(),{signal:context.signal});await load();
}
