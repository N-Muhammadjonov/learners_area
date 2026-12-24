import {el} from '../../js/dom.js';
import {viewData} from '../../js/adapters/frontend.js';
import {videoLibraryDTO} from '../../js/adapters/video-v47.js';
import {isOpen} from '../../js/adapters/course-lesson-v36.js';
import {videoProgressText} from '../shared/progress.js';
import {RegionFailureNotice} from '../shared/presentation.js';
import {youtubeThumbnailUrl,minutesFrom} from './provider.js';

/** /app/video-lessons (original src/app/app/(shell)/video-lessons/page.tsx and components/video/VideoLessonCard.tsx).
 * Standalone TED / PODCAST items, then roadmap-linked videos that the lesson's open state allows. Real data only. */
const GRID='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
const STATUS=['all','not_started','in_progress','completed'];
const progressState=state=>state==='completed'?'completed':state==='in_progress'?'in_progress':'not_started';
const searchable=value=>String(value??'').normalize('NFKC').replace(/[‘’ʻʼ]/g,"'").replace(/[–—]/g,'-').toLocaleLowerCase().replace(/\s+/g,' ').trim();
export function matchesVideoFilter(row,status,query){
 const state=progressState(row.progressState??row.state);
 const terms=searchable(query).split(' ').filter(Boolean);
 const title=searchable([row.title,row.courseTitle,row.unitTitle].filter(Boolean).join(' '));
 return (status==='all'||state===status)&&terms.every(term=>title.includes(term));
}
function progressBadge(state,watchedSeconds,durationSeconds,labels){
 const status=progressState(state);
 const label=status==='completed'?labels.stateCompleted:status==='in_progress'?labels.stateInProgress:labels.stateNotStarted;
 const badge=el('span',{class:'learning-progress','data-video-card-progress':status,'data-ui-status':status},videoProgressText(status,watchedSeconds,durationSeconds,label));
 const color=status==='completed'?'var(--band-good)':status==='in_progress'?'var(--band-warn)':'var(--ink-500)';
 badge.style.setProperty('color','rgb('+color+')','important');
 badge.style.setProperty('border-color','rgb('+color+' / .65)','important');
 badge.style.setProperty('background-color','rgb('+color+' / .10)','important');
 return badge;
}

function svgNS(tag,attrs){
 const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 return node;
}
function fallbackArt(){
 const icon=svgNS('svg',{viewBox:'0 0 24 24',class:'h-10 w-10',fill:'currentColor'});
 icon.append(svgNS('path',{d:'M8 5.5v13l11-6.5z'}));
 return el('div',{'aria-hidden':'true',class:'absolute inset-0 flex items-center justify-center bg-gradient-to-br from-ink-100 to-ink-200 text-ink-500'},icon);
}
/** A static still for a YouTube id; never an iframe. Falls back to the neutral in-app art on null or load failure. */
function thumbnail(src){
 const box=el('div',{class:'relative aspect-video w-full overflow-hidden bg-ink-100','data-video-thumb':src?'image':'fallback'});
 if(src===null){
  box.append(fallbackArt());
  return box;
 }
 const img=el('img',{src,alt:'',loading:'lazy',decoding:'async',referrerpolicy:'no-referrer',class:'absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]'});
 img.addEventListener('error',()=>{box.setAttribute('data-video-thumb','fallback');img.replaceWith(fallbackArt());},{once:true});
 box.append(img);
 return box;
}

function card({href,title,provider,videoId,durationSeconds,watchedSeconds,state,context,minutesLabel,entryId,standalone,labels}){
 const minutes=minutesFrom(durationSeconds);
 const meta=[minutes!==null?minutesLabel.replace('{n}',String(minutes)):null,context].filter(Boolean).join(' · ');
 const attrs={href,class:'group flex h-full flex-col overflow-hidden rounded-xl border border-ink-200 bg-paper-50 transition-colors hover:border-ink-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal-600','data-video-lesson-open':''};
 if(standalone)attrs['data-video-standalone-open']=entryId;
 return el('li',{class:'min-w-0','data-video-lesson-entry':entryId},
  el('a',attrs,
   thumbnail(provider==='youtube'?youtubeThumbnailUrl(videoId):null),
   el('div',{class:'flex min-w-0 flex-1 flex-col gap-2 p-3'},
    el('div',{},progressBadge(state,watchedSeconds,durationSeconds,labels)),
    el('h3',{class:'line-clamp-2 text-sm font-medium leading-snug text-ink-900 sm:line-clamp-3','data-video-card-title':''},title),
    minutes!==null||context?el('p',{class:'mt-auto line-clamp-2 text-xs text-ink-500','data-video-card-meta':''},meta):null)));
}

export function mount(context){
 const {root,url,signal,dict}=context,t=dict.videoLessons;
 const host=el('div',{'data-native-view':'video-lessons'});
 root.append(host);
 let busy=false;

 function skeleton(){
  return el('div',{'aria-hidden':'true',class:GRID,'data-async-loading':'video-lessons'},[0,1,2,3].map(()=>el('div',{class:'aspect-[4/3] animate-pulse rounded-xl bg-ink-50'})));
 }
 function page(data){
  const standalone=data.standalone;
  const openable=data.course.filter(row=>isOpen(row.state));
  const labels={...dict.readingHub,...t};
  const statusLabels=[labels.filterAll,labels.filterNotStarted,labels.filterInProgress,labels.filterCompleted];
  const panel=el('div',{class:'panel flex flex-col gap-4','data-video-filters':''});
  const input=el('input',{type:'search',name:'q',class:'input h-[var(--control-h)]',placeholder:labels.searchPlaceholder,'aria-label':dict.shell.search,'data-video-search':''});
  const submit=el('button',{type:'submit',class:'btn-secondary h-[var(--control-h-sm)]','data-video-search-submit':''},dict.shell.search);
  const clear=el('button',{type:'button',class:'btn-ghost h-[var(--control-h-sm)]','data-video-search-clear':''},dict.shell.clear);
  const form=el('form',{class:'flex flex-col gap-1.5',role:'search','data-video-search-form':''},
    el('label',{class:'flex flex-col gap-1.5'},el('span',{class:'field-label'},t.standaloneHeading),input),
    el('div',{class:'flex flex-wrap items-center gap-2'},submit,clear));
  const buttons=STATUS.map((status,i)=>el('button',{type:'button',class:'chip','aria-pressed':String(status==='all'),'data-video-status':status},statusLabels[i]));
  const reset=el('button',{type:'button',class:'btn-ghost ml-auto h-[var(--control-h-sm)]','data-video-reset':''},labels.filterReset);
  panel.append(form,el('div',{class:'flex flex-wrap items-center gap-2',role:'group','aria-label':labels.filterStatus},el('span',{class:'field-label mr-1'},labels.filterStatus),buttons,reset));
  const results=el('div',{class:'flex flex-col gap-4','data-video-filter-results':''});
  const count=el('p',{class:'meta-text',role:'status','data-video-count':''});
  let status='all';
  function refresh(){
   const query=input.value.trim();
   const talks=standalone.filter(row=>matchesVideoFilter(row,status,query));
   const course=openable.filter(row=>matchesVideoFilter(row,status,query));
   for(const button of buttons){
    const active=button.dataset.videoStatus===status;
    button.classList.toggle('chip-active',active);
    button.setAttribute('aria-pressed',String(active));
   }
   clear.hidden=!query;
   reset.hidden=status==='all'&&!query;
   count.textContent=labels.resultsCount.replace('{n}',String(talks.length+course.length));
   const children=[];
   if(talks.length)children.push(el('section',{id:'video-standalone',class:'flex flex-col gap-3','data-video-standalone-list':''},
    el('h2',{class:'font-display text-lg text-ink-900'},t.standaloneHeading),
    el('ul',{class:GRID,'data-video-library-grid':''},talks.map(row=>card({
     href:`/app/video-lessons/${row.id}`,title:row.title,provider:row.provider,videoId:row.videoId,durationSeconds:row.durationSeconds,
     state:row.state,watchedSeconds:row.watchedSeconds,labels:dict.videoLesson,minutesLabel:t.minutes,entryId:row.id,standalone:true,
    })))));
   if(course.length)children.push(el('section',{id:'video-course',class:'flex flex-col gap-3'},
    el('h2',{class:'font-display text-lg text-ink-900'},t.courseHeading),
    el('ul',{class:GRID,'data-video-lesson-list':'','data-video-library-grid':''},course.map(row=>card({
     href:`/app/courses/${row.courseSlug}/lessons/${row.lessonId}`,title:row.title,provider:row.provider,videoId:row.videoId,
     durationSeconds:row.durationSeconds,state:row.progressState??row.state,watchedSeconds:row.watchedSeconds,labels:dict.videoLesson,
     context:`${row.courseTitle} · ${row.unitTitle}`,minutesLabel:t.minutes,entryId:row.id,standalone:false,
    })))));
   if(!children.length)children.push(el('div',{class:'card p-5','data-video-lessons-empty':''},
    el('p',{class:'font-display text-ink-900'},standalone.length||openable.length?labels.noResults:t.none),
    standalone.length||openable.length?el('p',{class:'body-text'},labels.noResultsHint):null));
   results.replaceChildren(...children);
  }
  input.addEventListener('input',refresh,{signal});
  form.addEventListener('submit',event=>{event.preventDefault();refresh();},{signal});
  clear.addEventListener('click',()=>{input.value='';refresh();input.focus();},{signal});
  reset.addEventListener('click',()=>{status='all';input.value='';refresh();},{signal});
  for(const button of buttons)button.addEventListener('click',()=>{status=button.dataset.videoStatus;refresh();},{signal});
  refresh();
  return el('div',{class:'flex flex-col gap-4','data-async-content':'video-lessons'},panel,count,results);
 }

 async function load(){
  if(busy||signal.aborted)return;
  busy=true;
  host.setAttribute('aria-busy','true');
  host.replaceChildren(el('div',{class:'mx-auto flex w-full max-w-7xl flex-col gap-4','data-route-usable':'video-lessons'},skeleton()));
  try{
   const raw=await viewData(url.pathname+url.search,signal);
   if(signal.aborted)return;
   const data=videoLibraryDTO(raw);
   host.replaceChildren(el('div',{class:'mx-auto flex w-full max-w-7xl flex-col gap-4','data-route-usable':'video-lessons'},el('p',{class:'mt-1 text-sm text-ink-500','data-video-library-intro':''},t.intro),page(data)));
  }catch{
   if(signal.aborted)return;
   host.replaceChildren(RegionFailureNotice({region:'video-lessons',message:dict.common.error,retryLabel:dict.globalDictionary.retry,refresh:load}));
  }finally{
   busy=false;
   if(!signal.aborted)host.setAttribute('aria-busy','false');
  }
 }
 void load();
}
