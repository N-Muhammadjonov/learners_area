/** Native Writing grammar catalogue for the revised 51-chapter curriculum. */
import {h} from '../../js/native.js';
import {BackLink} from '../shared/presentation.js';
import {api} from '../../js/api-client.js';
import {SEQUENCE_API} from '../study-plan/sequence-view.js';
import {grammarPracticeHref} from './practice-route.js';
import {mountWritingV3Book} from './writing-v3-runtime.js';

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
  const haystack=searchText([c.title,c.description,c.id,GROUPS[c.group],...rules.flatMap(r=>[r.id,r.title,r.summary])].join(' '));
  return terms.every(term=>haystack.includes(term));
 });
}
export function resolveWritingEntry(index,id){
 const rule=index.rules.find(r=>r.id===id);
 const chapter=index.chapters.find(c=>c.id===(rule?.chapter||id));
 return chapter?{chapter,rule}:null;
}
export function writingChapterStorageKey(context,id){
 return 'la:grammar:writing:interactive:v2:'+encodeURIComponent(context.session?.user?.id||'anonymous')+':'+id;
}
const tr=(ctx,uz,en)=>ctx.locale==='en'?en:uz;

/** Load the supplied book, including its glossary, prerequisite route and writing models. */
export async function loadWritingCurriculum(){
 const index=await loadWritingAsset('index.json');
 if(index.version!==3||index.chapters.length!==51||index.rules.length!==120)throw Error('Invalid Writing curriculum index');
 const shards=[...new Set(index.chapters.map(c=>c.shard))];
 const [models,foundation,learningRoute,...groups]=await Promise.all([
  loadWritingAsset(index.models),loadWritingAsset(index.foundation),loadWritingAsset(index.route),
  ...shards.map(loadWritingAsset)
 ]);
 const byId=new Map(groups.flat().map(c=>[c.id,c]));
 const chapters=index.chapters.map(c=>byId.get(c.id));
 if(chapters.some(c=>!c)||byId.size!==51||models.length!==24||
    chapters.flatMap(c=>c.rules).length!==120||
    chapters.some(c=>c.rules.some(r=>!foundation.rules[r.id])))throw Error('Incomplete Writing curriculum');
 return {index,chapters,models,foundation,learningRoute};
}

export function writingBookStorageKey(context){
 return 'la:grammar:writing:interactive:v3:'+encodeURIComponent(context.session?.user?.id||'anonymous');
}

export function isWritingPlanTask(task,ruleId){
 if(!task||!['grammar','writing'].includes(task.kind)||task.status!=='ready'||typeof task.href!=='string')return false;
 try{
  const url=new URL(task.href,'https://learners-area.invalid');
  if(url.origin!=='https://learners-area.invalid'||url.searchParams.get('book')!==ruleId)return false;
  return (url.pathname==='/app/grammar'&&url.searchParams.get('tab')==='writing')||
   (url.pathname==='/app/grammar/practice'&&url.searchParams.get('track')==='writing');
 }catch{return false}
}

async function verifyWritingPlan(context,ruleId,answers){
 try{
  const data=await api.request(SEQUENCE_API,{signal:context.signal,fresh:true});
  if(context.signal?.aborted)return '';
  const task=data?.days?.[data.currentDay-1]?.tasks?.find(t=>isWritingPlanTask(t,ruleId));
  if(data?.state!=='active'||!task)return tr(context,'Mashqlar brauzerda saqlandi. Joriy rejada bu qoida belgilanmagan.','Exercises saved in this browser; this rule is not assigned in the current plan.');
  const result=await api.request(SEQUENCE_API+'/grammar/verify',{method:'POST',signal:context.signal,body:{day:data.currentDay,answers,kind:task.kind}});
  if(context.signal?.aborted)return '';
  if(!result?.days)throw Error('invalid_plan_response');
  return tr(context,'Rejadagi dars serverda tasdiqlandi.','Plan lesson verified by the server.');
 }catch(e){
  if(context.signal?.aborted)return '';
  return e?.status===422?tr(context,'Har bir blokda kamida 75% to‘g‘ri javob kerak.','At least 75% correct answers in each block are required.'):tr(context,'Natija tasdiqlanmadi. Qayta urinib ko‘ring.','Could not verify the result. Try again.');
 }
}

function styles(){
 for(const name of ['book.css','book-skill.css']){
  const href='/modules/grammar/'+name;
  if(!document.querySelector('link[href="'+href+'"]'))document.head.append(h('link',{rel:'stylesheet',href}));
 }
}

async function mountWritingBook(context,host,id=null){
 styles();
 const status=h('p',{role:'status',class:'grammar-book-count'},tr(context,'Kitob yuklanmoqda…','Loading book…'));
 const retry=h('button',{type:'button',class:'btn-secondary',hidden:true},tr(context,'Qayta urinish','Try again'));
 const target=h('div',{class:'grammar-book-exercise-host','data-grammar-skill-exercise':id||'writing'});
 const section=id?h('section',{class:'grammar-book-detail grammar-skill-detail','data-route-usable':'grammar-skill-writing-detail','data-grammar-skill-detail':id},
  BackLink({fallbackHref:'/app/grammar?tab=writing',label:'Back',className:'btn-ghost grammar-book-back','data-grammar-skill-back':''}),status,retry,target):
  h('section',{class:'grammar-book-catalog grammar-skill-catalog','data-grammar-skill-catalog':'writing','data-route-usable':'grammar-skill-writing'},status,retry,target);
 host.replaceChildren(section);
 async function load(){
  retry.hidden=true;status.hidden=false;
  try{
   const data=await loadWritingCurriculum();
   if(context.signal?.aborted)return;
   if(id&&!resolveWritingEntry(data.index,id)){status.textContent=tr(context,'Dars topilmadi.','Lesson not found.');return}
   const shadow=target.shadowRoot||target.attachShadow({mode:'open'});
   const doc=document.documentElement;
   const siteTheme=doc.dataset.theme;
   const initialTheme=siteTheme==='day'||siteTheme==='light'?'light':siteTheme==='night'||siteTheme==='dark'?'dark':doc.classList.contains('light')?'light':doc.classList.contains('dark')?'dark':(window.matchMedia?.('(prefers-color-scheme: light)').matches?'light':'dark');
   mountWritingV3Book(shadow,{chapters:data.chapters,models:data.models,foundation:data.foundation,learningRoute:data.learningRoute,
    storageKey:writingBookStorageKey(context),legacyStorageKeys:data.chapters.map(c=>writingChapterStorageKey(context,c.id)),
    initialRule:id,initialTheme,signal:context.signal,
    onNavigate:chapterId=>void context.navigate(grammarPracticeHref('/app/grammar?tab=writing&book='+encodeURIComponent(chapterId))),
    onVerify:(ruleId,answers)=>verifyWritingPlan(context,ruleId,answers)});
   status.hidden=true;
  }catch(error){
   if(!context.signal?.aborted){status.textContent=tr(context,'Kitob yuklanmadi.','Could not load book.');retry.hidden=false}
  }
 }
 retry.addEventListener('click',()=>void load(),{signal:context.signal});
 await load();
}
export const mountWritingV2Catalog=(context,host)=>mountWritingBook(context,host);
export const mountWritingV2Detail=(context,host,id)=>mountWritingBook(context,host,id);
