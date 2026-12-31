import {bindSeasons} from './seasons.js';
import {navigationIntent} from '../../js/navigation-intent.js';
import {campusHeader} from '../campus/chrome.js';
import {workspaceAccent} from '../campus/workspace-palette.js';
import {enableDiagnostics,rootDiagnosticsEnabled} from '../../js/diagnostics.js';
import {beginLinkPending} from './link-pending.js';
import {workspaceTransition} from './transition.js';
import {modulePrewarm} from '../../js/module-prewarm.js';
import routes from '../../js/routes.js';
import {el} from '../../js/dom.js';
import {controls} from '../../js/components/controls.js';
import {globalSearch} from './search.js';
import {profileMenu} from './profile.js';
import {shellUtilities} from './utilities.js';
import {sectionHeader} from './section-header.js';
import {notificationBell} from './notifications.js';
import {moduleNavigation} from './navigation-list.js';
import {shellPartnerRinging} from '../speaking/partner-ringing.js';

/** Shared controls for ordinary workspaces and detached focus route frames. */
export function createTopbar(context){
 const top=el('header',{'data-shell-topbar':'',class:'native-topbar bg-paper-raised'});
 const search=globalSearch(context),profile=profileMenu(context),pref=controls(context);
 pref.className='native-topbar-preferences';pref.removeAttribute('data-auth-controls');
 pref.setAttribute('data-campus-header-preferences','');
 const restricted=['guardian','branch_admin'].includes(context.session?.user?.role);
 top.append(el('div',{'data-campus-header-search':''},restricted?null:search.node),pref,
  el('div',{'data-campus-header-profile':''},...(restricted?[]:[notificationBell(context)]),profile.node));
 const chrome=campusHeader(top,context);
 chrome.update(context.url);return {top,chrome,search,profile,pref};
}

/** Keep the same app chrome around detached routes and the exam tools inside their viewport. */
export function focusFrame(context,staging){
 const readingWorkspace=Boolean(staging.querySelector('[data-reading-full-focus]'))||
  /^\/app\/reading\/(?:general|academic)\/[^/]+\/?$/.test(context.url.pathname);
 const listeningAttempt=/^\/app\/listening\/attempts\/[^/]+$/.test(context.url.pathname);
 const listeningWorkspace=context.url.pathname.startsWith('/app/listening/');
 const listeningTest=context.url.pathname.match(/^\/app\/listening\/tests\/([^/]+)(?:\/[^/]+)?$/);
 const listeningParent=listeningTest?(context.url.pathname.endsWith('/'+listeningTest[1])?'/app/listening/tests':`/app/listening/tests/${listeningTest[1]}`):null;
 const frame=el('div',{'data-shell':'','data-campus-shell':'','data-focus-workspace':'','data-ui-system':listeningWorkspace||readingWorkspace,class:'flex h-dvh min-h-0 flex-col overflow-hidden bg-paper'});
 frame.style.setProperty('--workspace-accent',workspaceAccent(context.url));
 const body=el('div',{'data-shell-main':'',class:readingWorkspace?'flex min-h-0 flex-1 flex-col overflow-hidden':'min-h-0 flex-1 overflow-auto'});
 const examParent=()=>body.querySelector('[data-listening-exam-parent]')?.dataset.listeningExamParent;
 const readingGeneral=context.url.pathname.startsWith('/app/reading/general/');
 const mockExam=context.url.pathname==='/app/mocks'&&context.url.searchParams.has('attempt');
 const {top}=createTopbar(readingGeneral||listeningParent||listeningAttempt||mockExam?{...context,back:fallback=>{
  const leave=readingGeneral?body.querySelector('[data-general-back]'):
   mockExam?body.querySelector('[data-mock-back-catalogue]'):null;
  if(leave){leave.click();return;}
  const parent=examParent()||listeningParent;
  return parent?context.navigate(parent):context.back?.(fallback);
 }}:context);
 body.append(...staging.childNodes);
 const parent=examParent();
 if(parent)top.querySelector('[data-campus-back-link]')?.setAttribute('href',parent);
 if(readingWorkspace){const band=el('div',{'data-workspace-header':''},top);frame.append(band,body);}else frame.append(top,body);
 // Keep the personal switch available without decorating focused tasks.
 bindSeasons(context,frame)(context.url);
 if(!listeningAttempt)frame.append(shellUtilities(context).node);
 return frame;
}

/** The staff rail lives outside the changing view, including its loading frame. */
export function createShell(context){
 const {signal}=context;
 if(context.session.diagnostics||rootDiagnosticsEnabled())void enableDiagnostics(signal,{shell:true});
 const host=el('div',{'data-shell':'','data-campus-shell':'','data-dock-shell':'','data-ui-system':'',class:'flex h-dvh overflow-hidden bg-paper'});
 const column=el('div',{'data-dock-workspace':'',class:'flex min-h-0 min-w-0 flex-1 flex-col'});
 const {top,chrome,search,profile,pref}=createTopbar(context);
 const main=el('main',{id:'main-content',tabindex:-1,'data-shell-main':'',class:'min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-paper'});
 const outlet=el('div',{class:'mx-auto w-full',style:{maxWidth:'var(--shell-content-max)',paddingInline:'calc(var(--shell-pad-x) + env(safe-area-inset-left)) calc(var(--shell-pad-x) + env(safe-area-inset-right))',paddingBlock:'var(--shell-pad-y)',paddingBottom:'calc(var(--shell-pad-y) + env(safe-area-inset-bottom))'}});
 const transition=workspaceTransition(context);outlet.append(transition.node);main.append(outlet);
 const sections=sectionHeader(context,chrome.sectionTitle,chrome.name);
 const band=el('div',{'data-workspace-header':''},top,sections.node);column.append(band,main);host.append(column);
 const branchAdmin=context.session.user.role==='branch_admin';
 const navigation=moduleNavigation(context,{top,main});
 const utilities=branchAdmin?null:shellUtilities(context);
 const ring=branchAdmin?null:shellPartnerRinging(context);
 host.prepend(el('div',{class:'la-tutor-sky','aria-hidden':'true'}),navigation.panel);host.append(navigation.dock,navigation.backdrop);
 if(utilities&&ring)host.append(utilities.node,ring.node);
 const season=bindSeasons(context,host);
 let management,railController;
 function leaveManagement(){
  if(!management)return;
  railController.abort();
  outlet.replaceChildren(transition.node);
  management=null;
 }
 signal.addEventListener('abort',()=>railController?.abort(),{once:true});
 function updateRail(url,frame){
  if(!frame){leaveManagement();return;}
  if(management){management.update(url);return;}
  railController=new AbortController();
  management=frame({...context,url,signal:railController.signal},transition.node);
  outlet.replaceChildren(management.space);
  if(window.ResizeObserver){
   // Header height changes with locale, zoom and long page titles.
   const panel=management.space;
   const size=new window.ResizeObserver(([entry])=>{
    panel.style.setProperty('--mw-viewport',entry.contentRect.height+'px');
   });
   size.observe(main);
   railController.signal.addEventListener('abort',()=>size.disconnect(),{once:true});
  }
 }
 function skill(url){season(url);host.dataset.workspaceSkill=url.pathname.split('/')[2]||'general';}
 function update(url,user,state,frame){updateRail(url,frame);skill(url);host.style.setProperty('--workspace-accent',workspaceAccent(url));chrome.update(url);sections.update(url);if(state)pref.updateState?.(state);if(user)profile.update(user);profile.close();search.close(false);utilities?.update(url);navigation.update(url);ring?.update(url);}
 let stopPending=()=>{};
 function end(committed=false){stopPending(committed===true);transition.end();}
 signal.addEventListener('abort',()=>stopPending(),{once:true});
 modulePrewarm({root:host,routes,signal});navigationIntent({root:host,signal});update(context.url,null,null,context.managementFrame);
 return {host,outlet:transition.content,main,sidebar:navigation.scroll,attachModuleHeader:sections.attach,preferenceFocus:()=>pref.preferenceFocus?.(),update,updateLocation(url){management?.update(url);skill(url);chrome.update(url);sections.updateLocation(url);profile.close();search.close(false);utilities?.update(url);navigation.update(url);ring?.update(url);},
  begin:(url,flight,source)=>{end();profile.close();search.close(false);
   const anchor=source?.isConnected?source:null;const stop=beginLinkPending(anchor,flight);
   const restore=()=>{stop();flight.removeEventListener('abort',restore);stopPending=()=>{};};
   stopPending=restore;flight.addEventListener('abort',restore,{once:true});transition.begin(url,flight);},end};
}
