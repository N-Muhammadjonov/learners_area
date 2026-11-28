import {el,listen} from '../../js/dom.js';
import {api} from '../../js/api-client.js';
import {anySignal} from '../../js/signals.js';
import {stealingCopy} from './stealing-copy.js';
/** Exact UTF-16 offsets over the original essay. No HTML, shared notes or global chunks. */
export function sourceStudy(ctx,{sessionId,sourceId,body}){
 const t=stealingCopy(ctx),own=new window.AbortController(),signal=anySignal([ctx.signal,own.signal]);
 const uid=ctx.session?.user?.id,key=uid?`la-writing-study:${uid}:${sourceId}`:null;
 const host=el('section',{'data-stealing-model-study':'',class:'card p-5'}),status=el('span',{role:'status',class:'text-sm','data-study-status':''}),text=el('div',{'data-stealing-model-body':'',class:'stealing-essay-text',tabindex:0});
 const area=el('textarea',{class:'input',maxlength:20000,'aria-label':t.notes,'data-study-notes':''}),notes=el('aside',{id:'stealing-notes-'+sessionId,class:'stealing-notes',hidden:true},el('label',{},el('span',{},t.notes),area),el('p',{class:'text-sm text-ink-500'},t.notesHint));
 let ready=false,open=false,dirty=false,busy=false,version=0,revision=0,digest='',highlights=[],selected=null,timer=null,server=null;
 const button=(label,action,attrs={})=>{const b=el('button',{type:'button',class:'btn-secondary',...attrs},label);listen(b,'click',action,signal);return b;};
 const tools=el('div',{class:'stealing-study-tools','data-study-tools':''});
 const toggle=button('',()=>setNotesOpen(!open,true),{'aria-label':t.notes,'aria-controls':notes.id,'aria-expanded':'false','data-study-notes-toggle':'',class:'stealing-note-icon'});toggle.append(el('span',{'aria-hidden':'true'},'📝'));
 const closeNotes=button('×',()=>setNotesOpen(false,true),{'aria-label':ctx.locale==='uz'?'Yopish':'Close',class:'stealing-note-close'});notes.prepend(closeNotes);tools.append(toggle,notes);document.body.append(tools);
 const retry=button(t.retry,()=>void (ready?save():load()),{hidden:true,'data-study-retry':''});
 const conflicts=el('div',{class:'flex flex-wrap gap-2',hidden:true},el('p',{},t.conflict),button(t.useServer,()=>{if(server){accept(server);erasePending();dirty=false;conflicts.hidden=true;status.textContent=t.saved;}}),button(t.keepMine,()=>{if(server){revision=server.revision;conflicts.hidden=true;dirty=true;persist();void save();}}));
 const palette=el('div',{class:'stealing-color-palette','data-study-palette':'',role:'toolbar','aria-label':ctx.locale==='uz'?'Matnni ranglash':'Highlight text',hidden:true});document.body.append(palette);
 const colors=['yellow','blue','orange'].map(color=>{const b=button('',()=>{if(!ready||!selected)return;const {start,end}=selected;highlights=highlights.filter(h=>h.end<=start||h.start>=end);highlights.push({id:crypto.randomUUID(),start,end,color});highlights.sort((a,b)=>a.start-b.start);selected=null;drawText();changed();},{disabled:true,'data-study-color':color,'aria-label':t[color]});listen(b,'pointerdown',e=>e.preventDefault(),signal);return b;});
 palette.append(...colors);
 const toolbar=el('div',{class:'stealing-study-toolbar'},status,retry);
 host.append(toolbar,el('p',{class:'text-sm text-ink-500'},t.highlightHint),el('div',{class:'stealing-study-layout'},text),conflicts);text.textContent=body;area.disabled=true;
 function sameHighlights(a,b){const canonical=xs=>xs.map(({id,start,end,color})=>[id,start,end,color]).sort((x,y)=>x[1]-y[1]);return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));}
 function erasePending(){if(key)try{localStorage.removeItem(key);}catch{}}
 function snapshot(){return {notes:area.value,highlights:highlights.map(h=>({...h})),sourceHash:digest,revision};}
 function persist(){if(key)try{localStorage.setItem(key,JSON.stringify(snapshot()));}catch{}}
 function drawText(){text.replaceChildren();let cursor=0;for(const h of highlights){text.append(document.createTextNode(body.slice(cursor,h.start)));const mark=el('mark',{'data-highlight-id':h.id,'data-color':h.color,title:t.highlightHint},body.slice(h.start,h.end));listen(mark,'click',()=>{if(!ready)return;highlights=highlights.filter(x=>x.id!==h.id);selected=null;drawText();changed();},signal);text.append(mark);cursor=h.end;}text.append(document.createTextNode(body.slice(cursor)));hidePalette();}
 function accept(data){revision=data.revision;digest=data.sourceHash;highlights=data.highlights;area.value=data.notes;drawText();}
 function changed(){version++;dirty=true;persist();status.textContent=t.pending;clearTimeout(timer);timer=setTimeout(()=>void save(),600);}
 async function save(){if(!ready||!dirty||busy||signal.aborted)return;busy=true;retry.hidden=true;status.textContent=t.saving;const sent=version,b=snapshot();try{const data=await api.request(`/api/writing/stealing/sessions/${sessionId}/study`,{method:'PUT',body:b,signal});if(signal.aborted)return;if(data.ok!==true||!Number.isSafeInteger(data.revision))throw Error('invalid_study');revision=data.revision;if(version===sent){dirty=false;erasePending();status.textContent=t.saved;}else{persist();status.textContent=t.pending;}}catch(e){if(signal.aborted)return;status.textContent=t.failed;retry.hidden=false;if(e.status===409){try{server=await api.request(`/api/writing/stealing/sessions/${sessionId}/study`,{signal});conflicts.hidden=false;}catch{}}}finally{busy=false;if(dirty&&version!==sent&&!signal.aborted)void save();}}
 function hidePalette(){selected=null;palette.hidden=true;colors.forEach(b=>b.disabled=true);}
 function setNotesOpen(next, moveFocus=false) {
  if (open === next) return;
  open=next;
  notes.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
  if (open) {
   positionTools();
   if (moveFocus) area.focus();
  } else {
   clearTimeout(timer);
   void save();
   if (moveFocus) toggle.focus();
  }
 }
 function positionTools() {
  const profile=document.querySelector('[data-profile-menu-trigger]')?.getBoundingClientRect();
  const bar=document.querySelector('[data-shell-topbar]')?.getBoundingClientRect();
  const top=Math.max(12,(bar?.bottom??profile?.bottom??60)+8);
  const right=Math.max(12,window.innerWidth-(profile?.right??window.innerWidth-16));
  const viewport=window.visualViewport;
  const bottom=viewport ? viewport.offsetTop+viewport.height : window.innerHeight;
  tools.style.top=top+'px';
  tools.style.right=right+'px';
  notes.style.setProperty('--notes-available-height',Math.max(0,bottom-top-64)+'px');
 }
 function capture(){const s=window.getSelection();if(!ready||!s?.rangeCount||s.isCollapsed){hidePalette();return;}const range=s.getRangeAt(0);if(!text.contains(range.startContainer)||!text.contains(range.endContainer)){hidePalette();return;}const prefix=document.createRange();prefix.selectNodeContents(text);prefix.setEnd(range.startContainer,range.startOffset);const start=prefix.toString().length,end=start+range.toString().length;if(end<=start||end>body.length){hidePalette();return;}const rect=range.getBoundingClientRect?.()??text.getBoundingClientRect();if(rect.bottom<=0||rect.top>=window.innerHeight){hidePalette();return;}selected={start,end};colors.forEach(b=>b.disabled=false);palette.hidden=false;const width=palette.offsetWidth||132,height=palette.offsetHeight||48;palette.style.left=Math.max(8,Math.min(window.innerWidth-width-8,rect.left+rect.width/2-width/2))+'px';palette.style.top=Math.max(8,rect.top-height-8)+'px';}
 listen(text,'mouseup',capture,signal);listen(text,'keyup',capture,signal);listen(text,'touchend',capture,signal);listen(document,'selectionchange',capture,signal);
 const reposition=()=>{hidePalette();positionTools();};
 document.addEventListener('scroll',reposition,{capture:true,signal});
 listen(window,'resize',reposition,signal);
 if (window.visualViewport) {
  listen(window.visualViewport,'resize',positionTools,signal);
  listen(window.visualViewport,'scroll',positionTools,signal);
 }
 const dismissOutside=event=>{if(!tools.contains(event.target))setNotesOpen(false);};
 document.addEventListener('pointerdown',dismissOutside,{capture:true,signal});
 document.addEventListener('click',dismissOutside,{capture:true,signal});
 listen(document,'pointerdown',e=>{if(!text.contains(e.target)&&!palette.contains(e.target))hidePalette();},signal);
 listen(tools,'keydown',e=>{if(e.key==='Escape'&&open){e.preventDefault();setNotesOpen(false,true);}},signal);
 listen(area,'input',changed,signal);
 positionTools();

 async function load(){retry.hidden=true;try{const data=await api.request(`/api/writing/stealing/sessions/${sessionId}/study`,{signal});if(signal.aborted)return;if(typeof data.notes!=='string'||!Array.isArray(data.highlights)||!Number.isSafeInteger(data.revision)||typeof data.sourceHash!=='string')throw Error('invalid_study');accept(data);ready=true;area.disabled=false;status.textContent=t.saved;
  let local;try{local=key?JSON.parse(localStorage.getItem(key)||'null'):null;}catch{}
  if(local?.sourceHash===digest&&typeof local.notes==='string'&&Array.isArray(local.highlights)){if(local.notes===data.notes&&sameHighlights(local.highlights,data.highlights))erasePending();else{area.value=local.notes;highlights=local.highlights.filter(h=>Number.isSafeInteger(h.start)&&Number.isSafeInteger(h.end)&&h.start>=0&&h.end<=body.length&&h.end>h.start&&['yellow','blue','orange'].includes(h.color));drawText();dirty=true;version++;if(local.revision===revision)void save();else{server=data;conflicts.hidden=false;status.textContent=t.conflict;}}}
 }catch{if(!signal.aborted){status.textContent=t.failed;retry.hidden=false;}}}
 const stop=()=>{clearTimeout(timer);if(dirty)persist();own.abort();tools.remove();palette.remove();ctx.signal.removeEventListener('abort',stop);};ctx.signal.addEventListener('abort',stop,{once:true});void load();return {node:host,stop};
}

