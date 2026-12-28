import {actionLabel} from '../../js/components/action-label.js';
import {enableDiagnostics} from '../../js/diagnostics.js';
import {api} from '../../js/api-client.js';
import {publishSessionEvent} from '../../js/session-events.js';
import {consumeLandingPlanIntent} from '../../js/plan-entry-intent.js';
import {RegionFailureNotice} from '../shared/presentation.js';
import {passwordForm} from './password-form.js';
import {el} from '../../js/dom.js';
import {accountResult} from '../../js/adapters/account.js';
import {dictionary,readPreferences} from '../../js/preferences.js';
import {publicPresentation} from '../../js/adapters/frontend.js';
import {authShell} from '../../js/components/auth-shell.js';
import {telegram} from './telegram.js';
/** Public policy loads inside the stable source AuthShell, not a blank route.
 * Retrying bootstrap never remounts controls or replays an account mutation. */
export async function mount(context){
 // Use the native landing route without a nested document or entrance audio.
 if(context.url.pathname==='/'||context.url.pathname==='/landing'){
  // Keep public previews and deep links accessible. Only the site's front door
  // resumes an already authenticated workspace.
  if(context.url.pathname==='/'){
   const {entryDestination}=await import('../../js/session.js');
   const destination=await entryDestination(context.signal).catch(()=>null);
   if(context.signal.aborted)return;
   if(destination&&destination!=='/login')return context.navigate(destination,{replace:true});
  }
  const {mountLanding}=await import('../landing-page.js');
  if(context.signal.aborted)return;
  return mountLanding(context);
 }
 const {root,url,signal,navigate}=context,{locale}=readPreferences(),dict=await dictionary(locale);if(signal.aborted)return;
 const path=url.pathname,register=path==='/register',reset=path.startsWith('/reset-password'),confirm=path.endsWith('/confirm');
 const title=register?dict.auth.registerTitle:reset?confirm?dict.auth.resetConfirmTitle:dict.auth.resetTitle:dict.auth.loginTitle;
 const footer=reset?undefined:[register?dict.auth.haveAccount:'',el('a',{href:register?'/login':'/register',class:'btn-secondary auth-switch-pill'},actionLabel(register?dict.auth.loginCta:(locale==='uz'?'Hisob yaratish':locale==='ru'?'Создать аккаунт':'Create account'),register?'login':'register'))];
 const region=el('div',{'data-public-auth':''}),shell=authShell({...context,dict,locale},{title,children:region,footer});root.append(shell);let busy=false;
 // A bot-issued login proof is kept in the URL fragment, not a server-visible query.
 // Remove the fragment synchronously before exchanging it for an HttpOnly session.
 if(url.hash.startsWith('#tg-handoff=')){
  const proof=url.hash.slice('#tg-handoff='.length);
  window.history.replaceState(window.history.state,'',url.pathname+url.search);
  const parts=/^([0-9a-fA-F-]{36})\.([0-9a-f]{64})$/.exec(proof);
  if(!parts){
   region.replaceChildren(el('p',{role:'alert'},locale==='uz'?'Kirish havolasi yaroqsiz.':'Invalid sign-in link.'));
   return;
  }
  const intent={intentId:parts[1],browserNonce:parts[2]};
  region.replaceChildren(el('p',{role:'status',class:'text-sm text-ink-500'},
   locale==='uz'?'Kirish tasdiqlanmoqda…':'Signing you in…'));
  try{
   const result=accountResult(await api.request('/api/auth/telegram/intent/exchange',{
    method:'POST',body:intent,signal
   }),'login');
   if(signal.aborted)return;
   publishSessionEvent('refresh');
   context.invalidateSession?.();
   const destination=result.accountStatus==='active'?
     (result.role==='guardian'?'/app/progress':result.onboarded?(consumeLandingPlanIntent()??'/app'):'/onboarding'):'/pending';
   await navigate(destination,{replace:true});
  }catch(error){
   if(signal.aborted)return;
   const needsAccount=['full_name_required','gender_required','no_linked_account'].includes(error?.code);
   const message=needsAccount?(locale==='uz'?'Ro‘yxatdan o‘tishni Telegram botda yakunlang.':
    'Finish registration in the Telegram bot.'):
    (locale==='uz'?'Bu havoladan kirib bo‘lmadi. Botdan yangi havola oling.':
     'Could not sign in with this link. Get a new link from the bot.');
   region.replaceChildren(el('p',{role:'alert',class:'text-sm text-band-bad'},message));
   try{
    const {auth}=await publicPresentation(signal);
    if(signal.aborted)return;
    if(/^[A-Za-z0-9_]{5,32}$/.test(auth.botUsername??'')){
     region.append(el('a',{class:'btn-secondary mt-3',href:'https://t.me/'+auth.botUsername},
      locale==='uz'?'Botni ochish':'Open the bot'));
    }
   }catch{/* The recovery instruction stays visible if public settings cannot load. */}
  }
  return;
 }

 async function load(){
  if(busy||signal.aborted)return;busy=true;region.dataset.publicAuth='loading';region.replaceChildren(el('div',{role:'status','aria-busy':'true','aria-label':dict.common.loading,class:'h-32 animate-pulse rounded-xl bg-ink-50'}));
  try{
   const presentation=await publicPresentation(signal),{auth}=presentation;if(signal.aborted)return;if(presentation.diagnostics)void enableDiagnostics(signal);
   if(reset&&!auth.passwordEnabled){void navigate('/login',{replace:true});return;}
   // In Telegram-only mode the notice is public, localised UI copy, not an auth decision.
   // Keep ordinary password-mode subtitles unchanged when password login is enabled.
   const isUz=locale==='uz',isRu=locale==='ru',telegramOnly=!reset&&auth.telegramOnly;
   const subtitle=reset?confirm?undefined:dict.auth.resetSubtitle:telegramOnly
    ?register
     ?(isRu?"Сейчас зарегистрироваться можно только через Telegram.":isUz?"Maxfiylik sababli hozir faqatgina Telegram orqali ro'yxatdan o'tishingiz mumkin":"For privacy reasons, you can currently register only through Telegram.")
     :undefined
    :register?dict.auth.registerSubtitle:dict.auth.loginSubtitle;
   shell.querySelector('[data-auth-subtitle]')?.remove();
   const subtitleNode=telegramOnly&&!register
    ?el('p',{'data-auth-subtitle':'',class:'mt-1 text-sm text-ink-500'},
      isRu?"Войдите через Telegram. Нужна помощь? Напишите ":isUz?"Telegram orqali hisobingizga kiring. Yordam kerak bo‘lsa ":"Sign in to your account through Telegram. If you need help, contact ",
      el('a',{href:'https://t.me/uzriw',target:'_blank',rel:'noopener noreferrer',class:'auth-contact-link','data-auth-support-link':'','aria-label':isRu?'Связаться с администратором в Telegram':isUz?'Nurmuhammad bilan Telegram orqali bog\'lanish':'Contact Nurmuhammad on Telegram'},'Nurmuhammad'),
      isUz?' ga yozing.':'.')
    :subtitle?el('p',{'data-auth-subtitle':'',class:'mt-1 text-sm text-ink-500'},subtitle):null;
   if(subtitleNode)shell.querySelector('.card h1').after(subtitleNode);
   const tg=reset?null:telegram({...context,dict},auth,register?'register':'login');
   const form=!reset&&!auth.passwordEnabled?tg:await passwordForm({...context,dict},auth,tg);if(signal.aborted)return;
   region.dataset.publicAuth='ready';region.replaceChildren(form);
  }catch(e){if(signal.aborted)return;region.dataset.publicAuth='error';region.replaceChildren(el('div',{'data-integration-required':'public-bootstrap'},RegionFailureNotice({region:'public-bootstrap',message:dict.auth.errorServer,retryLabel:dict.common.retry,refresh:load})));}
  finally{busy=false;}
 }
 void load();
}
