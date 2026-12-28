import {el,listen} from '../../js/dom.js';
import {compactSidebar} from '../shell/compact-sidebar.js';
import {isFocusShortcut} from '../shell/study-focus.js';
import {managementAreas} from './management-areas.js';
import {icon,copy} from './finance-ui.js';
import {IconDashboard,IconAdmissions,IconAttendance,IconPeople,IconMock,IconContent,
 IconSettings,IconProgress,IconTarget,IconArrowLeft,IconAlert,IconMenu,IconClose,IconSupport,IconChevronDown,IconGroups,IconLive} from '../../js/generated/icons.js';

const HUB='/app/management';
const fold=text=>text.toLowerCase().replace(/['‘’ʻʼ`]/g,'').trim();
const mark=component=>el('span',{class:'mw-mark','aria-hidden':'true'},component({}));
const wallet=()=>icon('wallet');

// Standalone mounts have no shell. The ordinary workspace owns just one rail.
export function managementWorkspace(ctx,content){
 if(content.hasAttribute('data-management-hub')&&!content.querySelector('[data-academy-today]')){
  const areas=managementAreas(ctx.dict,ctx.session.user.role,ctx.session.academyEnabled);
  content.prepend(el('section',{class:'mw-basics'},el('h2',{},ctx.dict.nav.management),
   areas.map(a=>el('a',{href:a.href,'data-management-area':a.href},mark(a.icon),a.title))));
 }
 return ctx.managementFrame?content:createManagementFrame(ctx,content).space;
}

function sectionHref(url){
 const path=url.pathname.replace(/\/+$/,''),view=url.searchParams.get('view');
 if(path===HUB){
  if(['mocks','mock-create','mock-grading'].includes(view))return HUB+'?view=mocks';
  return view==='coins'?HUB+'?view=coins':HUB;
 }
 if(path===HUB+'/groups'&&view==='attendance')return path+'?view=attendance';
 if(path.startsWith('/app/teacher/assessments/'))return '/app/teacher/students';
 return path;
}

/** Menus, search and shortcuts all start with the same permission-filtered set. */
export function createManagementFrame(ctx,content){
 const {session,signal,dict}=ctx;
 const t=ctx.locale==='ru'?(uz,en)=>dict.managementMenu?.[en]??en:copy(ctx);
 for(const name of ['finance','management-workspace']){
  if(!document.querySelector('link[data-'+name+'-css]'))document.head.append(
   el('link',{rel:'stylesheet',href:'/modules/staff-final30/'+name+'.css',['data-'+name+'-css']:''}));
 }
 const areas=managementAreas(dict,session.user.role,session.academyEnabled);
 const pool=new Map(areas.map(a=>[a.href.slice(4),a]));
 const links=[],blocks=[];
 const take=(key,uz,en)=>{
  const item=pool.get(key);if(!item)return null;
  pool.delete(key);
  const name=uz?t(uz,en):t(item.title,item.title);
  const a=el('a',{class:'mw-entry',href:item.href,'data-management-area':item.href},name);
  links.push({a,terms:fold(name+' '+item.title+' '+item.body)});
  return a;
 };
 const single=(node,component)=>{
  if(node){
   node.dataset.railLabel=node.textContent;node.setAttribute('aria-label',node.textContent);
   node.replaceChildren(mark(component),el('span',{},node.textContent));blocks.push(node);
  }
  return node;
 };
 const group=(title,component,...children)=>{
  const available=children.filter(Boolean);
  if(!available.length)return;
  const section=el('details',{class:'mw-group'},el('summary',{'data-rail-label':title,'aria-label':title},mark(component),el('span',{},title),IconChevronDown({})),
   el('div',{class:'mw-sub'},available));
  blocks.push(section);
 };
 const overview=el('a',{href:HUB,class:'mw-entry'},t('Asosiy sahifa','Overview'));
 links.push({a:overview,terms:fold(overview.textContent)});
 single(overview,IconDashboard);
 single(take('/management/finance','Moliya','Finance'),wallet);
 group(t('Qabul','Admissions'),IconAdmissions,take('/management/leads','Nomzodlar','Leads'),
  take('/admin/admissions','Kirish so‘rovlari','Access requests'));
 group(t('Odamlar','People'),IconPeople,take('/admin/people','Foydalanuvchilar','Users'),
  take('/teacher/students','O‘quvchilarim','My students'),take('/management/guardians'),
  take('/admin/roster'),take('/management/directory-files','Import va eksport','Import and export'));
 single(take('/management/groups','Guruhlar','Groups'),IconGroups);
 if(areas.some(a=>a.href===HUB+'/groups')){
  const attendance=el('a',{class:'mw-entry',href:HUB+'/groups?view=attendance'},t('Davomat','Attendance'));
  links.push({a:attendance,terms:fold(attendance.textContent)});
  single(attendance,IconAttendance);
 }
 single(take('/management/rescue'),IconAlert);
 const split=blocks.length;
 single(take('/management?view=mocks','Mock testlar','Mock tests'),IconMock);
 group(t('Darslar','Teaching'),IconLive,take('/teacher/live-classes','Jonli darslar','Live classes'),
  take('/teacher/speaking','Speaking','Speaking'),take('/teacher/homework','Uy vazifalari','Homework'));
 group(t('O‘zlashtirish','Progress'),IconTarget,take('/management/study-plans','O‘quv rejalari','Study plans'),
  take('/reports'));
 group(t('Materiallar','Materials'),IconContent,take('/admin/content'),take('/admin/materials'),
  take('/admin/video-lessons','Video darslar','Video lessons'),...['reading','listening','writing','grammar'].map(k=>{
   const label=k[0].toUpperCase()+k.slice(1);return take('/admin/'+k,label,label);
  }));
 group(t('Tahlil','Analytics'),IconProgress,take('/admin/statistics'),take('/management/capacity','Sig‘im va daromad','Capacity and revenue'));
 group(t('Sozlamalar','Settings'),IconSettings,take('/owner'),take('/owner/integrations'),take('/owner/retention'),
  take('/owner/audit'),take('/management?view=coins'),...Array.from(pool.keys()).filter(k=>k!=='/support').map(k=>take(k)));
 single(take('/support','Yordam','Support'),IconSupport);
 const title=t('Bo‘limlar','Sections');
 const search=el('input',{type:'search',placeholder:t('Bo‘lim qidirish','Find a section'),'aria-label':t('Bo‘lim qidirish','Find a section')});
 const empty=el('p',{class:'mw-empty',hidden:true,role:'status'},t('Bo‘lim topilmadi','No sections found'));
 const divider=el('div',{class:'mw-divider'},t('Ta’lim va boshqaruv','Teaching and admin'));
 const brand=el('a',{href:'/app',class:'mw-brand'},
  el('img',{src:'/brand/learners-area-la-glass.svg',alt:'',width:46,height:46}),
  el('div',{},el('b',{},'Learners Area'),el('small',{},dict.nav.management)));
 const close=el('button',{type:'button',class:'mw-close','aria-label':t('Yopish','Close')},IconClose({}));
 const studyLabel=t('O‘qishga qaytish','Back to learning');
 const studyLink=el('a',{href:'/app',class:'mw-return','aria-label':studyLabel,'data-rail-label':studyLabel},
  mark(IconArrowLeft),el('span',{},studyLabel));
 const list=el('div',{class:'mw-menu-list'},blocks.slice(0,split),divider,blocks.slice(split),empty);
 const nav=el('nav',{id:'management-menu',class:'mw-menu','aria-label':dict.nav.management},
  el('div',{class:'mw-brand-row'},brand,close),el('label',{class:'mw-find'},icon('search'),search),
  list,studyLink);
 // Search reaches a particular register without adding four duplicate menu entries.
 if(areas.some(a=>a.href===HUB+'/finance')){
  for(const [key,label,aliases] of [
   ['expenses',t('Xarajatlar','Expenses'),'xarajat foyda chiqim expense profit'],
   ['payments',t('To‘lovlar','Payments'),'tolov tushum naqd karta payment cash'],
   ['charges',t('Oylik hisoblar','Monthly charges'),'oylik hisob ommaviy shartnoma charge invoice'],
   ['debtors',t('Qarzdorlar','Debtors'),'qarz qarzdor debt reminder eslatma']]){
   const a=el('a',{class:'mw-entry',href:HUB+'/finance?view='+key,hidden:true},mark(wallet),label);
   list.prepend(a);
   links.unshift({a,terms:fold(label+' '+aliases),searchOnly:true});
  }
 }
 const before=new Map();
 function filter(){
  const value=fold(search.value);
  for(const {a,terms,searchOnly} of links){
   const parent=a.closest('details')?.querySelector('summary')?.textContent||'';
   a.hidden=(!value&&!!searchOnly)||!fold(parent+' '+terms).includes(value);
  }
  for(const block of blocks.filter(b=>b.tagName==='DETAILS')){
   if(value&&!before.has(block))before.set(block,block.open);
   block.hidden=value!==''&&!block.querySelector('a:not([hidden])');
   if(value)block.open=!block.hidden;
   else if(before.has(block))block.open=before.get(block);
  }
  if(!value)before.clear();
  empty.hidden=links.some(item=>!item.a.hidden);
  divider.hidden=!!value;
 }
 listen(search,'input',filter,signal);
 listen(search,'keydown',event=>{
  if(event.key==='Enter'&&search.value.trim()){
   event.preventDefault();links.find(item=>!item.a.hidden)?.a.click();
  }
 },signal);
 const sidebar=el('aside',{class:'mw-rail'},nav);
 const drawer=el('dialog',{class:'mw-drawer','aria-label':title});
 const trigger=el('button',{class:'mw-trigger',type:'button','aria-haspopup':'dialog'},IconMenu({}),title);
 listen(trigger,'click',()=>{drawer.append(nav);drawer.showModal();close.focus();},signal);
 listen(close,'click',()=>drawer.close(),signal);
 listen(drawer,'click',e=>{if(e.target===drawer||e.target.closest('a'))drawer.close();},signal);
 listen(drawer,'close',()=>sidebar.append(nav),signal);
 const mobile=el('div',{class:'mw-mobile'},trigger);
 const quick=el('div',{class:'mw-quick'});
 const space=el('div',{class:'mw-space'},sidebar,drawer,el('div',{class:'mw-body'},mobile,content));
 const entries=links.filter(item=>!item.searchOnly).map(({a})=>({a,href:a.getAttribute('href')}))
  .sort((a,b)=>b.href.length-a.href.length);
 for(const path of ['/management/finance','/management/groups','/teacher/students','/management?view=mocks','/management/guardians','/admin/people']){
  const item=entries.find(e=>e.href==='/app'+path);
  if(item&&quick.childElementCount<3)quick.append(el('a',{href:item.href},item.a.textContent));
 }
 const home=el('a',{href:HUB},overview.textContent);
 // Restore the active row on deep links and history navigation without
 // scrolling the page or changing the user's focus.
 function revealCurrent(){
  if(!list.isConnected||!list.clientHeight||search.value)return;
  const current=list.querySelector('[aria-current=page]');
  if(!current)return;
  const row=current.offsetHeight?current:current.closest('details')?.querySelector('summary');
  if(!row)return;
  const bounds=list.getBoundingClientRect(),rect=row.getBoundingClientRect();
  if(rect.bottom>bounds.bottom)list.scrollTop+=rect.bottom-bounds.bottom;
  else if(rect.top<bounds.top)list.scrollTop+=rect.top-bounds.top;
 }
 function update(url){
  const href=sectionHref(url);
  const selected=entries.find(e=>e.href===href||(e.href!==HUB&&href.startsWith(e.href+'/')));
  const finance=href===HUB+'/finance';
  space.dataset.mw=finance?'finance':href===HUB?'overview':'section';
  mobile.replaceChildren(trigger,finance?home:quick);
  if(drawer.open)drawer.close();
  if(search.value){search.value='';filter();}
  for(const entry of entries){
   if(entry===selected)entry.a.setAttribute('aria-current','page');
   else entry.a.removeAttribute('aria-current');
  }
  const parent=selected?.a.closest('details');
  if(parent)parent.open=true;
  if(space.isConnected)window.requestAnimationFrame?.(revealCurrent);
 }
 update(ctx.url);
 const narrow=window.matchMedia?.('(max-width: 1179px)')??{matches:false};
 const rail=compactSidebar({root:space,panel:nav,kind:'management',locale:ctx.locale,signal,onChange(compact){
  if(compact&&search.value){search.value='';filter();}
 }});
 const finder=el('button',{type:'button',class:'mw-search-open','aria-label':search.placeholder,
  'data-rail-label':search.placeholder},icon('search'));
 nav.querySelector('.mw-brand-row').append(rail.toggle);
 nav.querySelector('.mw-find').after(finder);
 listen(finder,'click',()=>{rail.change();search.focus();},signal);
 listen(nav,'click',event=>{
  const summary=event.target.closest?.('.mw-group>summary');
  if(!summary||!space.hasAttribute('data-icons-only'))return;
  event.preventDefault();rail.change();summary.parentElement.open=true;
  summary.scrollIntoView?.({block:'nearest'});
 },signal);
 listen(document,'keydown',event=>{
  if(narrow.matches||!space.isConnected||!isFocusShortcut(event))return;
  event.preventDefault();rail.change();rail.toggle.focus({preventScroll:true});
 },signal);
 const resize=()=>{
  if(!narrow.matches&&drawer.open)drawer.close();
  rail.update(!narrow.matches);
 };
 narrow.addEventListener?.('change',resize,{signal});resize();
 if(window.ResizeObserver){
  const visibleRows=new window.ResizeObserver(revealCurrent);
  visibleRows.observe(list);
  signal.addEventListener('abort',()=>visibleRows.disconnect(),{once:true});
 }
 return {space,update};
}
