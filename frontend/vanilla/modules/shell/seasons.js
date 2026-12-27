import {el} from '../../js/dom.js';
import {api} from '../../js/api-client.js';

const choices=[
 ['off','O‘chirilgan','Off'],['winter','Qish','Winter'],['spring','Bahor','Spring'],
 ['summer','Yoz','Summer'],['autumn','Kuz','Autumn']
];
const endpoint='/api/workspace/season';
const valid=value=>choices.some(([id])=>id===value);
let version=0;

// Only navigation surfaces opt in. New lessons, games, exams, media players,
// individual articles, recording sessions and unrecognised routes stay clean.
const catalogues=new Set([
 'dashboard','branch','payments','progress','profile','notifications','settings','assignments','mocks','live-classes',
 'reports','support','coach','reading/question-types',
 'study-plan','study-plan/leaderboard','study-plan/rewards','leaderboard','management','owner',
 'admin','teacher','guardian','courses/ielts','video-lessons','speaking','speaking/lessons',
 'speaking/history','writing/history','listening','listening/lessons','listening/tests',
 'listening/academic','listening/general','listening/mcq','listening/history','reading',
 'reading/lessons','reading/academic','reading/general','reading/articles','reading/history',
 'reading/retention','grammar/lessons','vocabulary/games'
]);
export function seasonSurface(url){
 if(url.pathname!=='/app'&&!url.pathname.startsWith('/app/'))return false;
 const key=url.pathname.replace(/^\/app\/?/,'').replace(/\/$/,'');
 const p=url.searchParams,tab=p.get('tab');
 if(['attempt','session','task','practice','exercise','question','game','start','lesson','test','activity','run','exam'].some(k=>p.has(k)))return false;
 if(!key)return true;
 if(key==='vocabulary')return !tab||['words','board','dictionary','history'].includes(tab);
 if(key==='grammar')return !tab||['history','writing','speaking'].includes(tab);
 if(key==='writing')return !tab||['exam','lessons','grade'].includes(tab);
 return catalogues.has(key)||/^(management|owner|admin|teacher|guardian)\/[a-z-]+$/.test(key);
}

function ornament(className){
 return el('span',{class:className,'aria-hidden':'true'});
}
function decorate(host,season){
 if((host.dataset.season||'off')===season)return;
 host.querySelector('.la-weather')?.remove();
 host.querySelector('.la-ice')?.remove();
 delete host.dataset.season;
 if(season==='off')return;
 if(!document.querySelector('link[data-season-styles]')){
  document.head.append(el('link',{rel:'stylesheet',href:'/modules/shell/seasons.css','data-season-styles':''}));
 }
 const layer=ornament('la-weather');
 host.dataset.season=season;
 if(season==='winter'){
  const ice=ornament('la-ice');
  ice.append(ornament('la-penguin'));
  host.querySelector('[data-module-dock]')?.append(ice);
 }else{
  const bird=season==='summer',n=bird?3:13;
  for(let i=0;i<n;i++){
   const piece=ornament(bird?'la-swallow':'la-falling');
   const art=ornament('la-season-art');
   piece.style.setProperty('--order',i);
   piece.style.setProperty('--lane',((i*37+4)%100)+'%');
   piece.style.setProperty('--size',String(.6+(i*17%48)/100));
   piece.append(art);layer.append(piece);
  }
 }
 // Keep every season above the opaque panels, outside scrolling content.
 host.append(layer);
}

export function bindSeasons(ctx,host){
 const {signal}=ctx;
 let enabled=false,value='off',checked=0,busy=false;
 const root=document.documentElement;
 const activeWork='[data-exam-editor],[data-exam-timer],[data-exam-submit],[data-article-exercise],[data-question-recorder],[data-writing-source-practice],[data-grammar-book-exercise],[data-grammar-skill-exercise],[data-lesson-quiz],[data-active-quiz],[data-retention-session-region],[data-reading-full-focus],[data-listening-cd-exam]';
 // Keep snowfall outside the actual rail, including the icon-only transition
 // and centered wide layouts. Read geometry on size changes, never per flake.
 const study=host.querySelector('[data-module-sidebar]');
 let rail;
 function clearRail(){
  const layer=host.querySelector('.la-weather');
  if(!layer||host.dataset.season!=='winter')return;
  const right=Math.max(study?.getBoundingClientRect().right||0,rail?.getBoundingClientRect().right||0);
  layer.style.left=Math.ceil(right)+'px';
 }
 const sizes=window.ResizeObserver?new window.ResizeObserver(clearRail):null;
 if(study)sizes?.observe(study);
 window.addEventListener('resize',clearRail,{signal});
 signal.addEventListener('abort',()=>sizes?.disconnect(),{once:true});
 function paint(){
  const browsing=enabled&&value!=='off'&&root.dataset.studyFocus!=='on'&&root.dataset.retentionFocus!=='on'&&!host.querySelector(activeWork);
  decorate(host,browsing?value:'off');
  const next=host.querySelector('.mw-rail');
  if(next!==rail){
   if(rail)sizes?.unobserve(rail);
   rail=next;
   if(rail)sizes?.observe(rail);
  }
  clearRail();
 }
 // Some catalogue pages start a practice session without changing their URL.
 const watcher=new window.MutationObserver(changes=>{
  if(!enabled||value==='off')return;
  if(changes.some(record=>record.type==='attributes'||[...record.addedNodes,...record.removedNodes].some(node=>
   node.nodeType===1&&(node.matches(activeWork)||node.querySelector(activeWork)))))paint();
 });
 watcher.observe(root,{attributes:true,attributeFilter:['data-study-focus','data-retention-focus']});
 const main=host.querySelector('[data-shell-main]');
 if(main)watcher.observe(main,{childList:true,subtree:true});
 signal.addEventListener('abort',()=>watcher.disconnect(),{once:true});
 function receive(next){if(valid(next)){value=next;checked=Date.now();paint();}}
 async function refresh(scheduled=false){
  if(busy||signal.aborted||!enabled||document.hidden||(!scheduled&&Date.now()-checked<60000))return;
  const ticket=version;busy=true;checked=Date.now();
  try{
   const data=await api.request(endpoint,{signal,timeoutMs:4000});
   if(!signal.aborted&&ticket===version)receive(data.season);
  }catch{/* Decoration must never block the workspace. */}
  finally{busy=false;}
 }
 window.addEventListener('la:season',e=>receive(e.detail),{signal});
 document.addEventListener('visibilitychange',()=>{host.toggleAttribute('data-season-paused',document.hidden);void refresh();},{signal});
 const timer=window.setInterval(()=>void refresh(true),60000);
 signal.addEventListener('abort',()=>window.clearInterval(timer),{once:true});
 return url=>{enabled=seasonSurface(url);paint();void refresh();};
}

export function seasonPanel(ctx){
 if(ctx.session?.user?.role!=='owner')return null;
 const {signal,locale}=ctx,uz=locale==='uz';
 const t=(a,b)=>uz?a:b;
 const title=t('Fasl bezaklari','Seasonal decorations');
 const note=el('p',{class:'meta-text',role:'status'},ctx.dict.common.loading);
 const group=el('div',{class:'la-season-options',role:'group','aria-label':title});
 const panel=el('section',{class:'panel la-season-panel','data-season-owner':''},
  el('div',{},el('h2',{class:'card-title'},title),el('p',{class:'body-text'},
   t('Barcha foydalanuvchilar uchun. Test va mashqlar vaqtida yashiriladi.',
     'For everyone. Hidden during tests and exercises.'))),group,note);
 let saving=false;
 function select(next){
  for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.seasonChoice===next));
 }
 async function save(next){
  if(saving)return;
  saving=true;version++;
  group.setAttribute('aria-busy','true');
  for(const b of group.children)b.disabled=true;
  note.textContent=t('Saqlanmoqda…','Saving…');
  try{
   const result=await api.request(endpoint,{method:'PUT',signal,body:{season:next}});
   if(signal.aborted)return;
   if(result.season!==next)throw Error('invalid_season');
   version++;select(next);
   window.dispatchEvent(new window.CustomEvent('la:season',{detail:next}));
   note.textContent=t('Saqlandi','Saved');
  }catch{if(!signal.aborted)note.textContent=t('Saqlanmadi. Qayta urinib ko‘ring.','Could not save. Try again.');}
  finally{saving=false;group.removeAttribute('aria-busy');for(const b of group.children)b.disabled=false;}
 }
 for(const [id,local,en] of choices){
  const b=el('button',{type:'button',class:'btn-secondary','data-season-choice':id,'aria-pressed':'false'},
   el('span',{'aria-hidden':'true'},{off:'⊘',winter:'❄',spring:'✿',summer:'☀',autumn:'🍂'}[id]),t(local,en));
  b.addEventListener('click',()=>void save(id),{signal});group.append(b);
 }
 const ticket=version;
 void api.request(endpoint,{signal,timeoutMs:4000}).then(data=>{
  if(!signal.aborted&&ticket===version&&valid(data.season)){select(data.season);note.textContent='';}
 }).catch(()=>{if(!signal.aborted&&ticket===version)note.textContent=t('Sozlamani yuklab bo‘lmadi.','Setting unavailable.');});
 return panel;
}
