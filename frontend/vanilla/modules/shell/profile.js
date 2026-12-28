import {upgradeItem} from '../shared/pricing.js';
import {logoutControl} from '../shared/confirm-action.js';
import {el,listen} from '../../js/dom.js';
import {IconChevronDown,IconUser,IconEditName,IconDashboard,IconLogout} from '../../js/generated/icons.js';
export function profileMenu(context){const {session,dict,signal}=context;let user={...session.user};let open=false,photo=user.role!=='branch_admin'&&user.photoPresent,version=0;
 const holder=el('div',{class:'relative'}),avatar=el('span',{class:'flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-signal-100 text-[0.875rem] font-semibold text-signal-700'}),trigger=el('button',{type:'button','data-profile-menu-trigger':'','aria-label':dict.nav.profile+': '+user.name,'aria-haspopup':'menu','aria-expanded':'false',class:'flex h-11 items-center gap-2 rounded-[10px] border border-ink-100 pl-1 pr-2 text-ink-500 transition-colors hover:bg-paper-sunken hover:text-ink-900'},avatar,el('span',{'data-profile-name':'',class:'hidden max-w-[9rem] truncate text-[0.875rem] font-medium lg:inline',style:{color:'#000'}},user.name),IconChevronDown({className:'hidden text-[14px] lg:inline'}));
 const menu=el('div',{role:'menu','data-profile-menu':'',class:'absolute right-0 top-[calc(100%+0.5rem)] w-60 overflow-y-auto rounded-[14px] border border-ink-100 bg-paper-raised shadow-raised',style:{zIndex:'var(--z-dropdown)'}}),items=el('div',{class:'profile-commands'});menu.append(el('div',{class:'border-b border-ink-100 px-3.5 py-3'},el('p',{class:'break-words text-[0.9375rem] font-medium text-ink-900'},user.name),user.email?el('p',{class:'break-words text-[0.8125rem] text-ink-300'},user.email):null,el('p',{class:'mt-1.5 inline-flex rounded-full border border-gold/45 px-2 py-0.5 text-[0.75rem] font-medium text-ink-700'},dict.roles[user.role])),items);
 const cls='profile-command flex min-h-[44px] w-full items-center gap-2.5 px-3 text-left text-[0.9375rem]';
 const mark=icon=>icon({className:'profile-command-icon'});
 if(user.role!=='branch_admin'){
  const accountLinks=[
   ['/app/profile',dict.nav.profile,IconUser],
   ['/app/profile?edit=name',dict.profile.editName,IconEditName]
  ];
  if(['owner','admin','teacher'].includes(user.role))accountLinks.push(['/app/management',dict.shell.switchToManagement,IconDashboard]);
  for(const [href,label,icon] of accountLinks){
   const a=el('a',{href,role:'menuitem',class:cls},mark(icon),label);
   if(href==='/app/profile?edit=name')a.setAttribute('data-profile-menu-edit-name','');
   listen(a,'click',hide,signal);items.append(a);
  }
 }
 if(user.role==='student'){
  const upgrade=upgradeItem(context,hide,trigger);
  if(upgrade)items.append(upgrade);
 }
 const logout=logoutControl(context,{label:dict.nav.logout,triggerRole:'menuitem',triggerClassName:cls});
 logout.querySelector('[role=menuitem]').prepend(mark(IconLogout));
 items.append(logout);
 function renderAvatar(){avatar.replaceChildren();if(photo){const currentVersion=version;const img=el('img',{src:`/api/profile/photo/${encodeURIComponent(user.id)}?variant=avatar&v=${version}`,alt:'',width:32,height:32,class:'h-full w-full object-cover'});listen(img,'error',()=>{if(currentVersion!==version||!avatar.contains(img))return;photo=false;renderAvatar();},signal);avatar.append(img);}else avatar.textContent=user.name.charAt(0).toUpperCase();}
 function fitMenu(){
  if(!open)return;
  const top=menu.getBoundingClientRect().top;
  menu.style.maxHeight=`calc(100dvh - ${Math.ceil(top)+8}px - env(safe-area-inset-bottom))`;
 }
 function hide(){open=false;trigger.setAttribute('aria-expanded','false');menu.remove();}
 function toggle(){
  if(open){hide();return;}
  open=true;trigger.setAttribute('aria-expanded','true');holder.append(menu);fitMenu();
 }
 listen(window,'resize',fitMenu,signal);
 listen(trigger,'click',toggle,signal);
 const menuItems=()=>[...items.querySelectorAll('[role=menuitem]:not(:disabled)')];
 listen(trigger,'keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(!open)toggle();(e.key==='ArrowUp'?menuItems().at(-1):menuItems()[0])?.focus();}},signal);
 listen(menu,'keydown',e=>{if(menu.querySelector('dialog[open]'))return;const nodes=menuItems(),index=nodes.indexOf(document.activeElement);let next;if(e.key==='ArrowDown')next=nodes[(index+1)%nodes.length];else if(e.key==='ArrowUp')next=nodes[(index-1+nodes.length)%nodes.length];else if(e.key==='Home')next=nodes[0];else if(e.key==='End')next=nodes.at(-1);if(next){e.preventDefault();next.focus();}},signal);
 listen(holder,'focusout',e=>{if(open&&e.relatedTarget&&!holder.contains(e.relatedTarget)&&!holder.querySelector('dialog[open]'))hide();},signal);
 listen(document,'mousedown',e=>{if(open&&!holder.contains(e.target))hide();},signal);listen(document,'keydown',e=>{if(e.key==='Escape'&&open&&!holder.querySelector('dialog[open]')){hide();trigger.focus();}},signal);listen(window,'profile-photo-changed',e=>{if(e.detail?.userId===user.id){photo=e.detail.present;user.photoPresent=photo;version++;renderAvatar();}},signal);
 function update(next){if(next.id!==user.id||next.name===user.name&&next.email===user.email&&next.role===user.role&&next.photoPresent===user.photoPresent)return;const changedPhoto=next.photoPresent!==user.photoPresent;user={...next};trigger.setAttribute('aria-label',dict.nav.profile+': '+user.name);trigger.querySelector('[data-profile-name]').textContent=user.name;const header=menu.firstElementChild;header.replaceChildren(...[el('p',{class:'break-words text-[0.9375rem] font-medium text-ink-900'},user.name),user.email?el('p',{class:'break-words text-[0.8125rem] text-ink-300'},user.email):null,el('p',{class:'mt-1.5 inline-flex rounded-full border border-gold/45 px-2 py-0.5 text-[0.75rem] font-medium text-ink-700'},dict.roles[user.role])].filter(Boolean));if(changedPhoto){photo=user.role!=='branch_admin'&&user.photoPresent;version++;renderAvatar();}else if(!photo)renderAvatar();}
 renderAvatar();holder.append(trigger);return {node:holder,close:hide,update};
}
