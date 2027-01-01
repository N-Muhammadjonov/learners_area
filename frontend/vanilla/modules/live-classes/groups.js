import {api} from '../../js/api-client.js';
import {el as h,listen} from '../../js/dom.js';
import {groupLanguage} from './group-language.js';
import {box,btn,icon,groupAvatar,option,controls} from './group-controls.js';
import {bubble,reactions} from './group-messages.js';

import {voiceRoom} from './group-voice.js';

const API='/api/live-groups';
const FILE_MAX=1536*1024;

export function mountGroups(ctx,root){
 const {signal}=ctx,t=groupLanguage(ctx),lang=ctx.uiLocale??ctx.locale;
 const short=new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit',hour12:false});
 const day=new Intl.DateTimeFormat(lang,{day:'numeric',month:'short',year:'numeric'});
 const time=value=>short.format(new Date(value));
 let index={groups:[],classes:[]},g=null,selected=null,epoch=0,serial=0,listing=0;
 let topic='',filter='',recipient='',replyTo=null,editing=null,file=null,recording=null;
 let pending=false,refreshing=false,composerKey=null,typingAt=0,readAt='',searchTimer,toastTimer;
 const drafts=new Map(),toast=h('div',{class:'lg-toast',role:'status',hidden:true});
 const find=h('input',{type:'search',placeholder:t.find,'aria-label':t.find});
 const rooms=box('rooms'),panel=box('panel'),top=box('top'),topics=box('topics'),pin=box('pinned');
 const query=h('input',{type:'search',placeholder:t.search,'aria-label':t.search});
 const people=h('select',{'aria-label':t.sender});
 const categories=h('select',{'aria-label':t.filter},['','pinned','saved','media','polls'].map(k=>option(k,t[k||'all'])));
 const filters=box('filters',query,people,categories,btn(t.close,()=>setFilter(''),'close'));
 const history=h('div',{class:'lg-history',role:'log','aria-label':t.chat,tabindex:0,'aria-live':'off'});
 const notice=btn(t.latest,()=>{history.scrollTop=history.scrollHeight;notice.hidden=true;},'latest','lg-latest');
 const sub=box('sub'),entry=h('textarea',{rows:1,placeholder:t.text,maxlength:3000,'aria-label':t.text});
 const chooser=h('input',{type:'file',hidden:true,accept:'.jpeg,.jpg,.gif,.webp,.png,.pdf,.ogg,.webm,.m4a,.mp3,.mp4'});
 const attach=btn(t.attach,attachments,'clip'),voice=btn(t.voice,record,'mic');
 const send=btn(t.send,sendMessage,'send','lg-send');
 const emoji=btn(t.emoji,()=>methods.sheet(t.emoji,[emojis()]),'smile');
 const composer=box('composer',sub,box('compose',attach,box('write',entry,emoji),voice,send,chooser));
 const locked=box('locked',t.read_only);
 const methods=controls({ctx,root,t,active:()=>g,index:()=>index,post,update,show,notify,fail,insert,
  browse:term=>api.request(API+'?explore='+encodeURIComponent(term),{signal,fresh:true}),
  sendPoll:async data=>{if(!await update('send',{...data,topic}))throw new Error(t.failed);}});
 const call=voiceRoom({signal,t,active:()=>g,me:()=>index.me,notify,methods,onChange:()=>{
  if(recording)stopRecording(false);
  buttons();
 }});
 const create=btn(t.create,methods.create,'plus','lg-primary');
 create.hidden=true;
 let pinId=null,dismissed=null,changing=false;
 const draftKey=()=>selected+'|'+topic;
 function rememberDraft(){
  if(!selected||editing)return;
  const key=draftKey();
  if(entry.value||replyTo||file)drafts.set(key,{text:entry.value,reply:replyTo,file,key:composerKey});
  else drafts.delete(key);
 }
 function restoreDraft(){
  const d=drafts.get(draftKey());
  entry.value=d?.text||'';replyTo=d?.reply||null;file=d?.file||null;
  editing=null;composerKey=d?.key||null;typingAt=0;readAt='';
 }
 function resetSearch(){
  clearTimeout(searchTimer);
  query.value=filter=recipient=people.value=categories.value='';
  filters.hidden=true;
 }
 function moveTopic(name){
  rememberDraft();stopRecording(false);
  topic=name;pinId=dismissed=null;resetSearch();restoreDraft();
 }
 async function selectTopic(name){
  if(!g||name===topic||changing||pending||recording)return;
  const prior=topic,token=epoch;
  changing=true;
  moveTopic(name);
  panel.inert=true;
  panel.setAttribute('aria-busy','true');
  try{
   await refresh(true,true);
   if(epoch===token&&g){
    // A failed fetch must never leave an old conversation under a new composer.
    if(g.scope!==topic){moveTopic(prior);renderSub();}
    resize();
   }
  }finally{
   if(epoch===token){
    changing=false;panel.inert=false;panel.removeAttribute('aria-busy');markRead();
   }
  }
 }
 const side=box('side',box('line',h('h2',{},t.groups),create),box('finder',icon('find'),find),rooms,
  box('side-actions',btn(t.directory,methods.directory,'world','',true),
   btn(t.join,()=>methods.join(),'link','lg-outline',true)));
 const layout=box('layout',side,panel);
 root.replaceChildren(layout,toast);
 rooms.append(box('loading',t.loading));
 const main=root.closest('[data-shell-main]');
 function fit(){
  const viewport=window.visualViewport;
  const bottom=Math.min(main?.getBoundingClientRect().bottom??Infinity,
   viewport?viewport.height+viewport.offsetTop:window.innerHeight);
  const dock=document.querySelector('[data-module-dock]')?.getBoundingClientRect();
  const edge=dock&&dock.width>dock.height&&dock.top>bottom*.55?Math.min(dock.top,bottom):bottom;
  const available=Math.floor(edge-layout.getBoundingClientRect().top-10);
  const height=Math.max(180,available)+'px';
  layout.toggleAttribute('data-short',available<435);
  layout.toggleAttribute('data-tight',available<310);
  if(layout.style.height!==height)layout.style.height=height;
 }
 fit();
 listen(window,'resize',fit,signal);
 if(window.visualViewport){
  listen(window.visualViewport,'resize',fit,signal);
  listen(window.visualViewport,'scroll',fit,signal);
 }
 if(typeof ResizeObserver!=='undefined'){
  let lastHeight=history.clientHeight,frame;
  function measure(){
   fit();
   const height=history.clientHeight;
   if(height&&height<lastHeight&&history.scrollHeight-history.scrollTop-lastHeight<80)
    history.scrollTop=history.scrollHeight;
   lastHeight=height;
  }
  const observer=new ResizeObserver(()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(measure);
  });
  if(main)observer.observe(main);
  observer.observe(history);
  const tabs=root.parentElement.querySelector('.lg-tabs');
  if(tabs)observer.observe(tabs);
  signal.addEventListener('abort',()=>{observer.disconnect();cancelAnimationFrame(frame);},{once:true});
 }
 function notify(message){
  if(signal.aborted)return;
  clearTimeout(toastTimer);toast.textContent=message;toast.hidden=false;
  toastTimer=setTimeout(()=>{toast.hidden=true;},3200);
 }
 function fail(e){return Object.hasOwn(t,e?.code)?t[e.code]:(e?.status===413?t.file_size:t.failed);}
 function post(data,attachment){
  let body=data;
  if(attachment){
   body=new FormData();body.append('data',JSON.stringify(data));body.append('file',attachment);
  }
  return api.request(API,{method:'POST',body,signal});
 }
 function renderRooms(){
  const matches=index.groups.filter(x=>x.title.toLowerCase().includes(find.value.trim().toLowerCase()));
  rooms.replaceChildren(...matches.map(row=>{
   const button=btn(row.title,()=>{if(row.role==='pending')methods.confirm(t.cancelRequest+' · '+row.title,async()=>{
    await post({action:'cancel',id:row.id});await list();
   });else if(row.id!==selected)void show(row.id);},'','lg-room');
   button.dataset.gid=row.id;
   button.setAttribute('aria-pressed',String(row.id===selected));
   const count=row.id!==selected?row.unread:g?.topicMode?otherUnread():0;
   button.replaceChildren(groupAvatar(row),box('room-name',h('strong',{},row.title),
    h('small',{},row.role==='pending'?t.pending:row.preview||(row.public?t.public:t.inviteOnly))),
    box('room-meta',row.sent?h('small',{},time(row.sent)):null,
     count?h('b',{class:row.muted?'lg-muted':''},count===100?'99+':count):null));
   return button;
  }));
  if(!matches.length)rooms.append(index.groups.length?box('loading',t.noResults):welcome(true));
 }
 function welcome(small=false){
  return box('welcome',box('emblem',icon('chat')),h('h3',{},small?t.empty:t.choose),
   h('p',{},index.canCreate?t.intro:t.discover),!small?btn(t.directory,methods.directory,'world','lg-outline',true):null,
   index.canCreate?btn(t.create,methods.create,'plus','lg-primary',true):null);
 }
 async function list(){
  const n=++listing;
  try{
   const data=await api.request(API,{signal,fresh:true});
   if(n!==listing||signal.aborted)return;
   const arrivals=data.groups.find(r=>r.id!==selected&&!r.muted&&r.unread>0&&
    index.groups.some(prev=>prev.id===r.id&&prev.unread<r.unread));
   const changed=index.canCreate!==data.canCreate;
   index=data;create.hidden=!index.canCreate;renderRooms();
   if(changed&&!selected)panel.replaceChildren(welcome());
   if(arrivals)notify(arrivals.title+' · '+t.latest);
  }catch(e){
   if(!signal.aborted&&n===listing){
    if(!index.groups.length)rooms.replaceChildren(box('loading',fail(e),btn(t.retry,list)));
    else notify(fail(e));
   }
  }
 }
 async function show(id){
  if(signal.aborted)return;
  rememberDraft();changing=false;panel.inert=false;panel.removeAttribute('aria-busy');
  stopRecording(false);methods.close();call.leave();pinId=dismissed=null;
  for(const media of history.querySelectorAll('audio,video'))media.pause();
  selected=id;g=null;epoch++;serial++;pending=false;composerKey=null;
  topic='';resetSearch();notice.hidden=true;restoreDraft();
  layout.dataset.open=id?'yes':'no';
  panel.replaceChildren(id?box('loading',t.loading):welcome());
  renderRooms();
  const token=epoch;
  void list();
  if(id){await refresh(true,true);if(token===epoch&&g)resize();}
 }
 function clearAccess(){
  for(const key of drafts.keys())if(key.startsWith(selected+'|'))drafts.delete(key);
  entry.value='';replyTo=file=null;void show(null);notify(t.no_access);
 }
 async function update(action,data={},attachment=null){
  const id=selected,token=epoch,submitted=!!root.querySelector('dialog form[data-busy]');
  if(!id)return false;
  try{
   await post({action,id,...data},attachment);
   if(token!==epoch||signal.aborted)return false;
   if(action==='send')resetSearch();
   await refresh(true,action==='send');
   if(['send','delete','edit','mute','settings','transfer','photo'].includes(action))void list();
   return true;
  }catch(e){
   if(token!==epoch||signal.aborted)return false;
   if(e.status===404&&e.code==='no_access')clearAccess();
   else if(submitted)throw e;
   else notify(fail(e));
   return false;
  }
 }
 function currentQuery(){
  return new URLSearchParams({q:query.value.trim(),filter,topic,sender:recipient});
 }
 async function refresh(force=false,bottom=false,older=false){
  if(!selected||signal.aborted)return;
  const request=++serial,params=currentQuery();
  if(older&&g?.messages.length)params.set('before',g.messages[0].id);
  else if(!force&&g)params.set('rev',g.rev);
  try{
   const value=await api.request(API+'/'+selected+'?'+params,{signal,fresh:true});
   if(signal.aborted||request!==serial)return;
   if(value.unchanged){status(value.typing);g.voice=value.voice;call.render();markRead();return;}
   const near=history.scrollHeight-history.scrollTop-history.clientHeight<80;
   const prevTop=history.scrollTop,prevHeight=history.scrollHeight;
   const last=g?.messages.at(-1)?.id;
   if(older){g.messages=[...value.messages,...g.messages];g.more=value.more;}
   else{
    const first=!g;g=value;
    if(first)panel.replaceChildren(top,call.bar,topics,filters,pin,history,notice,composer,locked);
    if(topic&&!g.topicMode)moveTopic('');
    g.scope=topic;
    call.render();
    renderHeader();status(g.typing);renderSub();
   }
   renderHistory();
   if(older)history.scrollTop=prevTop+history.scrollHeight-prevHeight;
   else if(bottom||near){history.scrollTop=history.scrollHeight;notice.hidden=true;}
   else{history.scrollTop=prevTop;notice.hidden=last===g.messages.at(-1)?.id;}
   markRead();
  }catch(e){
   if(signal.aborted||request!==serial)return;
   if(e.status===404||e.status===403||e.status===401)clearAccess();
   else if(!g)panel.replaceChildren(box('loading',fail(e),btn(t.retry,()=>refresh(true,true))));
   else if(force)notify(fail(e));
  }
 }
 function otherUnread(){
  return Math.min(100,(g.topicUnread||[]).reduce((n,row)=>n+(row.topic===topic?0:row.count),0));
 }
 function markRead(){
  if(!g||changing||filter||recipient||query.value.trim()||document.hidden||g.scope!==topic)return;
  const last=g.messages.at(-1);
  if(!last||last.id===readAt||history.scrollHeight-history.scrollTop-history.clientHeight>80)return;
  readAt=last.id;
  const row=index.groups.find(x=>x.id===g.id);
  if(row)row.unread=otherUnread();
  if(g.topicMode)renderRooms();
  if(last.user!==index.me||g.topicMode){
   const key=draftKey();
   void post({action:'read',id:g.id,topic,message:last.id}).catch(()=>{
    if(draftKey()===key&&readAt===last.id)readAt='';
   });
  }
 }
 function setFilter(value,word=''){
  query.value=word;categories.value=filter=value;recipient=people.value='';
  filters.hidden=!(value||word);void refresh(true,true);
 }
 function status(names=[]){
  const el=top.querySelector('small');if(!el||!g)return;
  const count=g.members.filter(m=>!['pending','banned'].includes(m.role)).length;
  const wait=g.members.filter(m=>m.role==='pending').length;
  const detail=names.length?names.join(', ')+' '+t.typing:t.members+' · '+count+(wait?'  /  '+t.pending+' · '+wait:'');
  el.textContent=g.topicMode?(topic||t.general)+' · '+detail:detail;
 }
 function renderHeader(){
  const admin=g.role!=='member';
  const readOnly=g.restricted||g.broadcast&&!admin;
  entry.placeholder=g.topicMode?(topic||t.general)+' · '+t.text:t.text;
  entry.setAttribute('aria-label',entry.placeholder);
  const info=btn(t.info,methods.info,'','lg-group-name');
  info.replaceChildren(groupAvatar(g),box('room-name',h('strong',{},g.title),h('small')));
  top.replaceChildren(btn(t.back,()=>show(null),'back','lg-back'),info,box('actions',call.button,
   btn(t.search,()=>{if(filters.hidden){filters.hidden=false;query.focus();}else setFilter('');},'find'),
   btn(t.info,methods.info,'menu')));
  people.replaceChildren(option('',t.sender),...g.members.filter(m=>!['banned','pending'].includes(m.role)).map(m=>option(m.id,m.name)));
  people.value=recipient;
  const counts=new Map((g.topicUnread||[]).map(r=>[r.topic,r.count]));
  const previous=topics.scrollLeft;
  topics.replaceChildren(...['',...g.topics].map(name=>{
   const label=name||t.general,b=btn(label,()=>selectTopic(name));
   if(name!==topic&&counts.get(name)){
    const count=counts.get(name)>=100?'99+':String(counts.get(name));
    b.append(h('b',{class:'lg-count'},count));
    b.setAttribute('aria-label',label+' · '+count);
   }
   b.setAttribute('aria-pressed',String(topic===name));return b;
  }));
  if(admin&&g.topicMode)topics.append(btn(t.topic,methods.topic,'plus'));
  topics.hidden=!g.topicMode;
  if(topics.hidden)topics.replaceChildren();
  else{
   topics.scrollLeft=previous;
   const active=topics.querySelector('[aria-pressed=true]');
   if(active&&changing){
    const x=active.getBoundingClientRect(),parent=topics.getBoundingClientRect();
    if(x.right>parent.right-(admin?45:0)||x.left<parent.left)topics.scrollLeft+=x.left-parent.left-12;
   }
  }
  renderPins();
  composer.hidden=readOnly;locked.hidden=!readOnly;
  if(readOnly||(!admin&&!g.media))stopRecording(false);
 }
 function jump(id){
  const elem=history.querySelector('[data-mid="'+id+'"]');
  if(!elem){void openParent(id);return;}
  history.scrollTop+=elem.getBoundingClientRect().top-history.getBoundingClientRect().top-(pin.hidden||!pin.clientHeight?12:pin.clientHeight+12);
  elem.classList.add('lg-highlight');
  setTimeout(()=>elem.classList.remove('lg-highlight'),1200);
 }
 function renderPins(){
  const pins=g.pins??(g.pin?[g.pin]:[]),last=pins.at(-1);
  pin.hidden=!last||last.id===dismissed;
  pin.replaceChildren();
  if(pin.hidden)return;
  const i=pins.some(x=>x.id===pinId)?pins.findIndex(x=>x.id===pinId):pins.length-1;
  const current=pins[i];
  const view=btn(t.pinText+' · '+current.text,()=>jump(current.id),'','lg-pin-link');
  view.replaceChildren(box('rail',pins.slice(Math.max(0,i-3),i+4).map(x=>h('i',{class:x===current?'is-current':''}))),
   box('doc',icon('doc')),box('room-name',h('strong',{},h('span',{},t.pinText),
    pins.length>1?h('b',{},' · '+(i+1)+' / '+pins.length):null),
    h('span',{},current.text)));
  pin.append(view);
  if(pins.length>1){
   for(const dir of [-1,1]){
    const next=pins[i+dir];
    const step=btn(dir===1?t.nextPin:t.previousPin,()=>{pinId=next.id;renderPins();jump(next.id);},dir===1?'down':'up');
    step.disabled=!next;pin.append(step);
   }
   pin.append(btn(t.pinned,()=>setFilter('pinned'),'pin'));
  }
  pin.append(btn(t.close,()=>{dismissed=last.id;pin.hidden=true;},'close'));
 }
 function renderHistory(){
  const nodes=[];
  if(g.more)nodes.push(btn(t.older,()=>refresh(true,false,true),'','lg-older'));
  let date='';
  for(const m of g.messages){
   const next=day.format(new Date(m.sent));
   if(date!==next){date=next;nodes.push(box('date',next===day.format(new Date())?t.today:next));}
   nodes.push(bubble(m,g,{me:index.me,t,time,update,controls:methods,write:!composer.hidden,notify,
    search:word=>setFilter('',word),
    jump,
    reply:msg=>{editing=null;replyTo=msg;renderSub();entry.focus();},
    edit:msg=>{if(!editing)rememberDraft();editing=msg;replyTo=file=null;entry.value=msg.body;renderSub();resize();entry.focus();}}));
  }
  if(!g.messages.length)nodes.push(box('empty',icon('chat'),query.value||filter||recipient?t.noResults:t.start));
  // Keep a playing note connected to its controls during polling.
  for(const audio of history.querySelectorAll('audio,video')){
   if(audio.paused)continue;
   const id=audio.closest('[data-mid]').dataset.mid;
   const next=nodes.find(n=>n.dataset.mid===id)?.querySelector('.lg-audio,.lg-file');
   if(next)next.replaceWith(audio.closest('.lg-audio,.lg-file'));
   else audio.pause();
  }
  history.replaceChildren(...nodes);
 }
 async function openParent(id){
  const token=epoch;
  try{
   const params=new URLSearchParams({before:String(BigInt(id)+1n),topic});
   const snapshot=await api.request(API+'/'+selected+'?'+params,{signal});
   if(token!==epoch||signal.aborted||params.get('topic')!==topic)return;
   const msg=snapshot.messages.find(m=>m.id===id);
   if(msg)methods.sheet(msg.name||t.reply,[h('p',{},msg.body||msg.file?.name)]);
  }catch(e){if(!signal.aborted)notify(fail(e));}
 }
 function renderSub(){
  sub.replaceChildren();
  if(replyTo||editing){
   const target=replyTo||editing;
   sub.append(box('line',h('span',{},(editing?t.edit:t.reply)+' · '+(target.body||target.file?.name)),btn(t.cancel,()=>{
    if(editing)restoreDraft();else{replyTo=null;composerKey=null;}
    renderSub();resize();
   },'close')));
  }
  if(file||recording)sub.append(box('line',h('span',{},file?file.name:t.record),btn(t.cancel,()=>{
   stopRecording(false);file=null;composerKey=null;renderSub();
  },'close')));
  sub.hidden=!sub.childElementCount;
  buttons();
  send.disabled=pending||!!recording;
  for(const b of topics.querySelectorAll('button'))b.disabled=pending||!!recording;
  voice.disabled=!!editing||pending;attach.disabled=!!recording||pending;
  voice.replaceChildren(icon(recording?'stop':'mic'));voice.title=recording?t.stop:t.voice;
  voice.setAttribute('aria-label',voice.title);voice.classList.toggle('lg-recording',!!recording);
 }
 function buttons(){
  const canRecord=g&&!call.joined&&(g.media||g.role!=='member')&&typeof MediaRecorder!=='undefined';
  voice.hidden=!recording&&(!canRecord||!!file||!!editing||!!entry.value.trim());
  send.hidden=!voice.hidden;
 }
 function resize(){buttons();entry.style.height='auto';entry.style.height=Math.min(106,Math.max(36,entry.scrollHeight))+'px';}
 function insert(text){entry.setRangeText(text,entry.selectionStart,entry.selectionEnd,'end');entry.focus();resize();composerKey=null;}
 function emojis(){
  return box('emoji',[...reactions,'🙂','🚀','📚','✨','💡','⭐','🥳','😊','👌','🫶'].map(emoji=>
   btn(emoji,()=>{methods.close();insert(emoji);})));
 }
 function attachments(){
  const mediaAllowed=!editing&&(g.media||g.role!=='member');
  methods.sheet(t.menu,[
   mediaAllowed?btn(t.attach,()=>{methods.close();chooser.click();},'clip','lg-outline',true):null,
   mediaAllowed?h('small',{},t.fileHint):null,
   !editing?btn(t.poll,methods.poll,'poll','lg-outline',true):null,
   btn(t.mention,methods.info),btn(t.saved,()=>{methods.close();setFilter('saved');})]);
 }
 async function sendMessage(){
  if(changing||pending||!g||recording||(!entry.value.trim()&&!file))return;
  const token=epoch,content=entry.value,key=draftKey();
  pending=true;renderSub();
  composerKey??=crypto.randomUUID();
  const ok=editing?await update('edit',{body:content,message:editing.id}):
   await update('send',{body:content,clientId:composerKey,topic,reply:replyTo?.id},file);
  if(token!==epoch||signal.aborted)return;
  if(ok){
   if(key===draftKey()){
    if(editing&&entry.value===content)restoreDraft();
    else{
     if(entry.value===content)entry.value='';
     editing=replyTo=file=composerKey=null;
    }
    rememberDraft();resize();
   }
  }
  pending=false;renderSub();entry.focus();
 }
 function stopRecording(keep){
  const r=recording;if(!r)return;
  recording=null;r.keep=keep;clearTimeout(r.timer);
  if(r.device.state!=='inactive')r.device.stop();
  r.stream.getTracks().forEach(t=>t.stop());
  renderSub();
 }
 async function record(){
  if(recording){stopRecording(true);return;}
  if(editing||pending||changing||call.joined)return;
  const token=epoch,key=draftKey();
  let stream;
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(signal.aborted||token!==epoch||key!==draftKey()||recording||changing||call.joined){stream.getTracks().forEach(t=>t.stop());return;}
   const device=new MediaRecorder(stream,{audioBitsPerSecond:48000}),chunks=[];
   const r=recording={device,stream};editing=null;file=null;
   device.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   device.onstop=()=>{
    if(!r.keep||token!==epoch||key!==draftKey()||signal.aborted||changing||call.joined)return;
    const ext=device.mimeType.includes('mp4')?'m4a':device.mimeType.includes('ogg')?'ogg':'webm';
    const voiceFile=new File(chunks,['voice',ext].join('.'),{type:device.mimeType});
    if(voiceFile.size<=FILE_MAX){file=voiceFile;composerKey=null;renderSub();}else notify(t.file_size);
   };
   device.start();r.timer=setTimeout(()=>stopRecording(true),90000);renderSub();
  }catch{
   stream?.getTracks().forEach(t=>t.stop());
   if(token!==epoch||key!==draftKey()||signal.aborted)return;
   if(stream&&recording?.stream===stream)recording=null;
   renderSub();notify(t.micError);
  }
 }
 listen(chooser,'change',()=>{
  const item=chooser.files[0];chooser.value='';
  if(!item)return;
  if(item.size>FILE_MAX){notify(t.file_size);return;}
  file=item;composerKey=null;renderSub();
 },signal);
 listen(find,'input',renderRooms,signal);
 listen(query,'input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>refresh(true,true),300);},signal);
 listen(people,'change',()=>{recipient=people.value;void refresh(true,true);},signal);
 listen(categories,'change',()=>{filter=categories.value;void refresh(true,true);},signal);
 listen(history,'scroll',()=>{
  notice.hidden=history.scrollHeight-history.scrollTop-history.clientHeight<80;
  if(notice.hidden)markRead();
 },signal);
 listen(entry,'keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();void sendMessage();}
 },signal);
 listen(entry,'input',()=>{
  resize();composerKey=null;
  if(selected&&!changing&&entry.value&&Date.now()-typingAt>4000){
   typingAt=Date.now();void post({action:'typing',id:selected,topic}).catch(()=>{});
  }
 },signal);
 let tick=0;
 async function sync(){
  if(document.hidden||signal.aborted||refreshing||pending||changing)return;
  refreshing=true;
  try{
   if(g&&!root.querySelector('dialog[open]'))await refresh();
   if(++tick%4===0||!selected)await list();
  }finally{refreshing=false;}
 }
 const timer=setInterval(sync,3200);
 listen(document,'visibilitychange',sync,signal);
 signal.addEventListener('abort',()=>{
  epoch++;serial++;clearInterval(timer);clearTimeout(searchTimer);clearTimeout(toastTimer);
  drafts.clear();stopRecording(false);
  for(const media of history.querySelectorAll('audio,video'))media.pause();
  root.replaceChildren();
 },{once:true});
 const lesson=ctx.url.searchParams.get('lesson');
 const invite=ctx.url.hash.match(/^#invite=([a-f\d-]{36})$/i);
 layout.dataset.open='no';panel.replaceChildren(welcome());
 void list().then(()=>{
  if(signal.aborted||selected)return;
  if(invite)methods.join(invite[1]);
  else if(lesson){
   const match=index.groups.find(x=>x.classId===lesson&&x.role!=='pending');
   if(match)void show(match.id);
   else if(index.canCreate&&index.classes.some(x=>x.id===lesson))methods.create();
  }
 });
}
