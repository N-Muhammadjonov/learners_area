import {SectionEntryFrame} from './generated/SectionEntryFrame.js';
import {sectionEntryFrames} from './generated/section-entry.js';
import {workspaceKey} from './generated/interaction-navigation.js';
import {enableDiagnostics} from './diagnostics.js';
import {sessionPresentation} from './adapters/frontend.js';
import {dictionary,readPreferences} from './preferences.js';
import {privateScope} from './private-scope.js';
import {api} from './api-client.js';
import {BRANCH_HOME} from './roles.js';
import {watchAuthority} from './authority.js';
import {watchPresence} from './presence.js';
import {watchStudyTime} from './study-time.js';
import {learningMotion} from '../modules/riwi/motion.js';
import {dailyReward} from '../modules/shared/daily-reward.js';
import {moduleLayout} from '../modules/shell/module-layout.js';
import {staffWorkspace} from '../modules/shell/dock.js';
import {createShell,focusFrame} from '../modules/shell/layout.js';
/** Shell and authority are separate lifetimes: focus routes retain the access gate. */
export function createWorkspace(root){let pendingScroll,lastPresentation;let shell,shellController,session,key,locationKey,authorityController,authorityKey,release;const scroll=new Map();
 let rewards,showCompanion;
 const homeEntry=url=>/^\/app(?:\/dashboard)?\/?$/.test(url.pathname);
 // Conceal the transient authenticated skeleton before any network or module await.
 // This is presentation only; the existing authority check still owns access.
 const revealEntry=()=>{root.removeAttribute('data-riwi-entry-pending');root.removeAttribute('inert');};
 const concealEntry=()=>{root.setAttribute('data-riwi-entry-pending','');root.setAttribute('inert','');};
 function holdEntry(context){
  if(!authorityController&&homeEntry(context.url)&&context.route?.layout!=='focus'){
   concealEntry();
   context.signal.addEventListener('abort',revealEntry,{once:true});
  }
 }
 function closeShell(){shellController?.abort();shell=null;shellController=null;key=null;locationKey=null;pendingScroll=undefined;}
 function closeAuthority(){revealEntry();authorityController?.abort();authorityController=null;authorityKey=null;rewards=null;showCompanion=null;release?.();release=null;}
 function invalidate(){session=null;}
 async function prepare(context){holdEntry(context);const {url,signal}=context,{locale}=readPreferences(),dict=await dictionary(locale);
  if(signal.aborted)return {};if(!shell&&!root.childNodes.length){const routeKey=workspaceKey(url.pathname),frames=sectionEntryFrames(dict);root.replaceChildren(SectionEntryFrame({routeKey,frame:frames[routeKey]??frames.other,privateBoundary:true}));}
  if(!session||session.expiresAt*1000<=Date.now())try{session=await sessionPresentation(signal);}catch(e){if(e.status===401){revealEntry();return {redirect:'/login'};}revealEntry();throw e;}
  if(signal.aborted)return {};
  const resolved=session;if(!['owner','student'].includes(resolved.user.role)||resolved.user.accountStatus!=='active')revealEntry();const presentation=resolved.user.id+':'+resolved.user.role+':'+resolved.user.accountStatus;if(lastPresentation&&lastPresentation!==presentation){if(context.state)for(const k of Object.keys(context.state))delete context.state[k];privateScope.clear('authority-change');session=resolved;}lastPresentation=presentation;document.documentElement.lang=locale;
  if(session.expiresAt*1000<=Date.now()){session=null;return {redirect:'/login'};}
  if(url.pathname==='/pending'&&session.user.accountStatus==='active')return {redirect:'/app'};
  if(url.pathname!=='/pending'&&session.user.accountStatus!=='active')return {redirect:'/pending'};
  if(session.user.role==='branch_admin'&&session.user.accountStatus==='active'&&context.route?.pattern!==BRANCH_HOME)return {redirect:BRANCH_HOME};
  if(context.route?.pattern===BRANCH_HOME&&session.user.role!=='branch_admin')return {redirect:'/app'};
  if(url.pathname.replace(/\/+$/,'')==='/app/management/guardians'&&!['teacher','admin','owner'].includes(session.user.role))return {redirect:'/app/management'};
  if(session.user.role==='guardian'&&session.user.accountStatus==='active'&&!['/app/progress','/app/leaderboard','/app/payments'].includes(url.pathname.replace(/\/+$/,'')))return {redirect:'/app/progress'};
  if(context.route?.requiresPayments&&(session.paymentsEnabled!==true||!['student','guardian'].includes(session.user.role)))return {redirect:'/app/progress'};
  if(/^\/app\/owner(?:\/|$)/.test(url.pathname)&&session.user.role!=='owner')return {redirect:'/app'};
  if(/^\/app\/(teacher|management|admin)(?:\/|$)/.test(url.pathname)&&session.user.role==='student')return {redirect:'/app'};
  if(context.route?.requiresAcademy&&session.academyEnabled===false)return {redirect:'/app/management'};
  // Opening another document is not an account mutation. Broadcasting here
  // remounted active exams in every other tab, interrupting media and inputs.
  // Login, logout and profile mutations already publish their explicit hints;
  // the unchanged authority watcher still handles revocation and expiry.
  const managementFrame=context.route?.layout!=='focus'&&staffWorkspace(url,session.user.role)
   ?(await import('../modules/staff-final30/management-workspace.js')).createManagementFrame:undefined;
  if(signal.aborted)return {};
  privateScope.setScope(session.user.id);return {dict,locale:locale==='ru'?'en':locale,uiLocale:locale,session,managementFrame,invalidateSession:()=>{session=null;}};
 }
 function ensureAuthority(context){const current=context.session;if(!current)return;const next=current.user.id+':'+current.user.role+':'+current.user.accountStatus+':'+current.expiresAt;
  if(authorityKey===next)return;const wasHeld=root.hasAttribute('data-riwi-entry-pending');closeAuthority();if(wasHeld)concealEntry();authorityController=new AbortController();authorityKey=next;const persistent={...context,signal:authorityController.signal,scope:privateScope,refresh:()=>{invalidate();return context.refresh();}};
  release=privateScope.own(()=>{session=null;api.clear();scroll.clear();closeShell();closeAuthority();root.replaceChildren();});
  showCompanion=learningMotion({...persistent,onWelcomeEnd:()=>{
   const concealed=root.hasAttribute('data-riwi-entry-pending');
   revealEntry();
   // Navigation initially focuses the heading while the shell is inert.
   // Restore that focus after the actual entrance closes, not during it.
   if(concealed&&!persistent.signal.aborted)requestAnimationFrame(()=>{
    if(persistent.signal.aborted||!homeEntry(new URL(window.location.href)))return;
    if(document.activeElement!==document.body&&document.activeElement!==document.documentElement)return;
    const heading=root.querySelector('h1:not([hidden])')??root.querySelector('[data-shell-main]');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
   });
  }});
  rewards=dailyReward({session:current,signal:persistent.signal,client:api});
  watchAuthority(current,persistent);watchPresence(persistent);watchStudyTime(persistent);
 }
 function commit(staging,context){const {url}=context,protectedRoute=!!context.session;const ordinary=protectedRoute&&url.pathname.startsWith('/app')&&context.route?.layout!=='focus';
  if(!protectedRoute){closeShell();closeAuthority();session=null;privateScope.setScope(null);scroll.clear();root.replaceChildren(...staging.childNodes);return;}
  ensureAuthority(context);const showingIntro=showCompanion?.(ordinary,homeEntry(url));if(!showingIntro&&!document.querySelector('[data-riwi-scene="welcome"]'))revealEntry();rewards?.update(context,{ordinary});if(context.session.diagnostics)void enableDiagnostics(context.signal);
  if(!ordinary){closeShell();const frame=context.route?.layout==='focus'?focusFrame(context,staging):staging;root.replaceChildren(...(frame===staging?staging.childNodes:[frame]));return;}
  const uiLocale=context.uiLocale??context.locale;
  const nextKey=context.session.user.id+':'+context.session.user.role+':'+uiLocale+':'+context.session.academyEnabled;
  const priorScroll=pendingScroll??shell?.main.scrollTop??0;pendingScroll=undefined;shell?.end(true);
  if(shell&&locationKey)scroll.set(locationKey,priorScroll);while(scroll.size>40)scroll.delete(scroll.keys().next().value);
  if(!shell||nextKey!==key){const sidebarScroll=shell?.sidebar.scrollTop??0,focusIntent=shell?.preferenceFocus?.(),restoreLocaleFocus=!!shell?.host.contains(document.activeElement)&&document.activeElement.matches('[data-locale-switcher] button[lang]')||focusIntent?.locale===uiLocale&&focusIntent?.path===url.pathname+url.search;closeShell();shellController=new AbortController();shell=createShell({...context,locale:uiLocale,signal:shellController.signal,refresh:()=>{invalidate();return context.refresh();}});key=nextKey;root.replaceChildren(shell.host);shell.sidebar.scrollTop=sidebarScroll;if(restoreLocaleFocus)shell.host.querySelector('button[lang="'+uiLocale+'"]')?.focus({preventScroll:true});}else shell.update(url,context.session.user,context.state,context.managementFrame);
  shell.outlet.replaceChildren(moduleLayout(context,[...staging.childNodes]));shell.attachModuleHeader?.(shell.outlet);locationKey=(context.historyKey??'')+url.pathname+url.search;const saved=context.preserveScroll?priorScroll:scroll.get(locationKey)??0;const target=shell.main;
  // Restoring scrollTop forces a synchronous layout of the content inserted above, so the
  // write is skipped when neither the outgoing page nor this destination is scrolled, and
  // the offset is never read back here. Verification happens on the next frames, where a
  // clamped write is re-applied once the destination's height has settled.
  if(saved!==0||priorScroll!==0)target.scrollTop=saved;if(saved>0){let frames=0;const reached=()=>!context.signal.aborted&&shell?.main===target&&target.scrollTop>=saved;const apply=()=>{if(context.signal.aborted||shell?.main!==target)return true;if(target.scrollTop<saved&&target.scrollHeight-target.clientHeight>=saved)target.scrollTop=saved;return reached();};const observer=new MutationObserver(()=>{if(apply()){observer.disconnect();clearTimeout(timer);}}),timer=setTimeout(()=>observer.disconnect(),5000);observer.observe(shell.outlet,{childList:true,subtree:true});
  // A retained view is already hydrated, so no later mutation signals that its height settled.
  // Re-apply on the next frames (bounded) instead of waiting only for a childList change.
  const reframe=()=>{if(apply())return;if(++frames<6)requestAnimationFrame(reframe);};requestAnimationFrame(reframe);
  context.signal.addEventListener('abort',()=>{observer.disconnect();clearTimeout(timer);},{once:true});}
 }
 function begin(url,signal,source){if(!shell)return;if(!url.pathname.startsWith('/app')){closeShell();closeAuthority();session=null;privateScope.setScope(null);api.clear();scroll.clear();root.replaceChildren();return;}pendingScroll??=shell.main.scrollTop;if(locationKey)scroll.set(locationKey,pendingScroll);shell.begin(url,signal,source);}
 return {prepare,commit,begin,updateLocation(context){if(!shell)return;if(locationKey)scroll.set(locationKey,shell.main.scrollTop);shell.updateLocation(context.url);locationKey=(context.historyKey??'')+context.url.pathname+context.url.search;},destroy(){closeShell();closeAuthority();session=null;privateScope.setScope(null);api.clear();},invalidate};
}
