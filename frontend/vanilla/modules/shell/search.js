import {anySignal} from '../../js/signals.js';
import {loading as loadingView,empty as emptyView} from '../../js/generated/search-states.js';
import {el,listen} from '../../js/dom.js';
import {api} from '../../js/api-client.js';
import {safeNextPath} from '../../js/safe-next.js';
import {IconSearch,IconClose} from '../../js/generated/icons.js';
export function globalSearch({dict,signal,navigate}){
 const apple=/Mac|iPhone|iPad|iPod/i.test(window.navigator.userAgentData?.platform||window.navigator.platform||window.navigator.userAgent);
 let open=false,timer,request,hits=[],active=0,revision=0,opener,restoring=false;
 const holder=el('div',{class:'relative min-w-0 lg:w-full lg:max-w-[420px]','data-global-search':''}),trigger=el('button',{type:'button','data-global-search-trigger':'','aria-label':dict.shell.openSearch,class:'flex items-center justify-center rounded-[10px] border border-ink-100 text-ink-500 lg:hidden',style:{width:'var(--icon-btn)',height:'var(--icon-btn)'}},IconSearch({className:'text-[20px]'}));
 const input=el('input',{placeholder:dict.shell.searchPlaceholder,'aria-label':dict.shell.search,role:'combobox','aria-autocomplete':'list','aria-expanded':'false',class:'min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink-900 outline-none placeholder:text-ink-300'}),clear=el('button',{type:'button','aria-label':dict.shell.clear},IconClose({className:'text-[14px]'})),close=el('button',{type:'button','aria-label':dict.shell.closeSearch},IconClose({className:'text-[18px]'}));
 const field=el('div',{'data-global-search-field':''},IconSearch({className:'shrink-0 text-[18px]'}),input,el('span',{class:'flex w-16 shrink-0 items-center justify-end gap-2'},clear,close));const panel=el('div',{'data-global-search-dialog':'',class:'absolute right-0 top-12 z-50 flex max-h-[65vh] w-[min(85vw,420px)] flex-col overflow-hidden rounded-xl border border-ink-100 bg-paper-raised shadow-raised lg:w-full'}),results=el('div',{class:'min-h-0 flex-1 overflow-y-auto p-2'});panel.append(results,el('div',{class:'border-t border-ink-100 px-4 py-2 text-[0.75rem] text-ink-300'},dict.shell.keyboardHint));holder.append(trigger,field);
 const shortcut=el('kbd',{class:'shrink-0 rounded border border-ink-100 px-1.5 py-0.5 text-[0.6875rem] text-ink-300'},apple?'⌘ F':'Ctrl F');field.lastChild.append(shortcut);input.setAttribute('aria-keyshortcuts',apple?'Meta+F':'Control+F');
 function position(){
  if(!open)return;
  field.style.right='';panel.style.right='';
  if(holder.closest('[data-campus-shell]')){
   // The expanded field overlays only the controls row, not the mobile title.
   const mobile=window.matchMedia('(max-width:767px)').matches;
   if(mobile){
    const bar=holder.closest('[data-shell-topbar]')?.getBoundingClientRect();
    field.style.top=Math.max(8,Math.round((bar?.bottom??52)-52))+'px';
    field.style.left='8px';
    field.style.width='calc(100vw - 16px)';
   }else{
    field.style.top='';field.style.left='';field.style.width='';
   }
   const rect=field.getBoundingClientRect(),width=Math.min(420,window.innerWidth-16);
   panel.style.width=width+'px';panel.style.top=(rect.bottom+6)+'px';
   panel.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-width-8))+'px';
  }else if(window.innerWidth<1024){const shift=Math.min(0,holder.getBoundingClientRect().right-field.getBoundingClientRect().width-8);field.style.right=`${shift}px`;panel.style.right=`${shift}px`;}
 }
 function paint(state='idle'){holder.dataset.searchOpen=String(open);panel.dataset.searchState=state;input.setAttribute('aria-expanded',String(open));field.className=`${open?'flex absolute right-0 top-0 w-[min(85vw,420px)]':'hidden'} h-11 items-center gap-2.5 rounded-[10px] border border-ink-100 bg-paper-sunken px-3 lg:static lg:flex lg:w-full`;clear.hidden=!input.value;close.hidden=!open;shortcut.hidden=open;
 if(!open){panel.remove();results.replaceChildren();input.removeAttribute('aria-controls');input.removeAttribute('aria-activedescendant');return;}holder.append(panel);position();results.replaceChildren();
 if(state==='ready'&&hits.length){const list=el('ul',{id:'global-search-results',class:'flex flex-col gap-0.5',role:'listbox','aria-label':dict.shell.search});input.setAttribute('aria-controls',list.id);input.setAttribute('aria-activedescendant',`${list.id}-${active}`);const labels={dictionary:dict.globalDictionary?.title??dict.nav.vocabulary,reading:dict.nav.reading,vocabulary:dict.nav.vocabulary,lesson:dict.nav.courseModules,grammar:dict.nav.grammar,writing:dict.nav.writing,liveClass:dict.nav.liveClasses,speaking:dict.nav.speaking,assignment:dict.nav.assignments};hits.forEach((hit,i)=>{const b=el('button',{type:'button',role:'option',id:`${list.id}-${i}`,tabindex:-1,'aria-selected':String(i===active),'data-search-result':'',class:`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${i===active?'bg-paper-sunken':'hover:bg-paper-sunken'}`},el('span',{class:'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink-100 text-[0.6875rem] font-semibold uppercase text-ink-300'},(labels[hit.type]??hit.type).slice(0,2)),el('span',{class:'min-w-0 flex-1'},el('span',{class:'block truncate text-[0.9375rem] text-ink-900'},hit.title),el('span',{class:'block truncate text-[0.8125rem] text-ink-300'},[labels[hit.type],hit.context].filter(Boolean).join(' · '))));listen(b,'mouseenter',()=>select(i),signal);listen(b,'click',()=>go(hit),signal);list.append(el('li',{},b));});results.append(list);
 }else{input.removeAttribute('aria-activedescendant');input.removeAttribute('aria-controls');results.append(state==='loading'?loadingView({dict}):state==='ready'?emptyView({dict}):el('p',{class:'px-3 py-6 text-center text-[0.9375rem] '+(state==='error'?'text-band-bad':'text-ink-300'),role:state==='error'?'alert':null},state==='error'?dict.common.error:dict.shell.searchHint));}}
 function select(index){active=index;input.setAttribute('aria-activedescendant',`global-search-results-${active}`);results.querySelectorAll('[data-search-result]').forEach((b,i)=>{b.setAttribute('aria-selected',String(i===active));b.className=`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${i===active?'bg-paper-sunken':'hover:bg-paper-sunken'}`;});}
 function cancel(){revision++;clearTimeout(timer);request?.abort();}
 function hide(restore=true){open=false;cancel();input.value='';hits=[];paint();if(restore&&opener?.isConnected){restoring=true;opener.focus();restoring=false;}}
 function show(){if(!open)opener=document.activeElement;open=true;paint();input.focus();}
 function go(hit){const dest=safeNextPath(hit.href);if(!dest)return;hide();void navigate(dest);}
 listen(trigger,'click',show,signal);listen(input,'focus',()=>{if(!open&&!restoring){opener=input;open=true;paint();}},signal);listen(close,'click',()=>hide(),signal);listen(clear,'click',()=>{cancel();input.value='';hits=[];paint();input.focus();},signal);
 listen(input,'input',()=>{cancel();const q=input.value.trim();hits=[];active=0;if(q.length<2){paint();return;}paint('loading');const version=revision;request=new AbortController();const s=anySignal([signal,request.signal]);timer=setTimeout(async()=>{try{const data=await api.request('/api/search?q='+encodeURIComponent(q),{signal:s});if(s.aborted||version!==revision)return;if(!Array.isArray(data?.results))throw Error('Invalid search response');hits=data.results.filter(h=>h&&typeof h.title==='string'&&typeof h.type==='string'&&(h.context==null||typeof h.context==='string')&&safeNextPath(h.href));paint('ready');}catch{if(!s.aborted&&version===revision)paint('error');}},280);},signal);
 listen(input,'keydown',e=>{if(!hits.length)return;if(['ArrowDown','ArrowUp','Enter'].includes(e.key)){e.preventDefault();if(e.key==='Enter')go(hits[active]);else{select((active+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length);}}},signal);
 listen(document,'keydown',e=>{if(!e.defaultPrevented&&!e.isComposing&&!e.altKey&&!e.shiftKey&&(apple?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey)&&e.key.toLowerCase()==='f'&&!document.querySelector('dialog[open],[aria-modal="true"]')){e.preventDefault();show();}else if(e.key==='Escape'&&open){e.preventDefault();hide();}},signal);listen(window,'resize',position,signal);listen(document,'pointerdown',e=>{if(open&&!holder.contains(e.target))hide(false);},signal);signal.addEventListener('abort',()=>hide(false),{once:true});paint();return {node:holder,close:hide};
}


