import {el as h} from '../../js/dom.js';
import {btn,box,icon,memberAvatar} from './group-controls.js';

export const reactions=['👍','❤️','🔥','👏','😂','🤔','🎉','👎','✅','🙏'];
function rich(text,search){
 return text.split(/(https?:\/\/[^\s<>"\u0000-\u001f]+|(?:@|#)[\p{L}\p{N}_]+)/gu).map((word,i)=>{
  if(!(i%2))return word;
  if(word.startsWith('http')){
   try{
    const url=new URL(word);
    if(url.username||url.password||!['http:','https:'].includes(url.protocol))return word;
    return h('a',{href:url.href,target:'_blank',rel:'noopener noreferrer nofollow'},word);
   }catch{return word;}
  }
  return btn(word,()=>search(word),'','lg-tag');
 });
}
function voiceNote(url,name,t,notify){
 const audio=h('audio',{src:url,preload:'none'});
 const wave=box('wave',Array.from({length:36},()=>h('i')));
 const seek=h('input',{type:'range',min:0,max:100,step:.1,value:0,'aria-label':t.voice});
 const elapsed=h('span',{},'0:00');
 const toggle=btn(t.play,async()=>{
  if(!audio.paused){audio.pause();return;}
  try{await audio.play();}catch{notify(t.failed);}
 },'play','lg-play');
 function progress(){
  const seconds=audio.currentTime;
  elapsed.textContent=Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
  seek.value=Number.isFinite(audio.duration)&&audio.duration?seconds*100/audio.duration:0;
  Array.from(wave.children).forEach((bar,i)=>bar.classList.toggle('played',i<Number(seek.value)*wave.children.length/100));
 }
 seek.addEventListener('input',()=>{if(Number.isFinite(audio.duration))audio.currentTime=audio.duration*Number(seek.value)/100;});
 audio.addEventListener('timeupdate',progress);
 function refresh(){
  toggle.title=audio.paused?t.play:t.pause;toggle.setAttribute('aria-label',toggle.title);
  toggle.replaceChildren(icon(audio.paused?'play':'pause'));
 }
 audio.addEventListener('pause',refresh);audio.addEventListener('play',refresh);
 audio.addEventListener('play',async()=>{
  try{
   const data=await (await fetch(url)).arrayBuffer();
   const decoded=await new OfflineAudioContext(1,1,16000).decodeAudioData(data);
   const track=decoded.getChannelData(0),step=Math.max(1,Math.floor(track.length/wave.children.length));
   const peaks=Array.from(wave.children,(_,i)=>{
    let peak=0;
    for(const x of track.subarray(i*step,(i+1)*step))peak=Math.max(peak,Math.abs(x));
    return peak;
   });
   const max=Math.max(.01,...peaks);
   peaks.forEach((p,i)=>{wave.children[i].style.height=Math.round(3+19*p/max)+'px';});
  }catch{/* Some devices can play but cannot decode the file for visualisation. */}
 },{once:true});
 return box('audio',audio,toggle,box('timeline',wave,seek,elapsed),h('a',{href:url+'?download=1',download:name,'aria-label':name},icon('latest')));
}
export function bubble(m,g,{me,t,time,update,reply,edit,controls,notify,search,jump,write}){
 const mine=m.user===me,admin=g.role!=='member';
 const act=(action,data={})=>update(action,{message:m.id,...data});
 function menu(){
  const action=(label,fn)=>btn(label,()=>{controls.close();fn();});
  controls.sheet(t.menu,[
   !g.restricted?box('emoji',reactions.map(emoji=>action(emoji,()=>act('react',{emoji})))):null,
   box('menu',write?action(t.reply,()=>reply(m)):null,
    m.body?action(t.copy,async()=>{try{await navigator.clipboard.writeText(m.body);notify(t.copied);}catch{controls.sheet(t.copy,[h('textarea',{readonly:true},m.body)]);}}):null,
    m.body&&!m.poll&&m.body.length<2800?action(t.forward,()=>controls.forward(m)):null,
    action(m.saved?t.unsave:t.save,()=>act('save')),
    mine&&write&&!m.poll?action(t.edit,()=>edit(m)):null,
    admin?action(m.pinned?t.unpin:t.pin,()=>act('pin')):null,
    (admin||mine)&&m.poll&&!m.poll.closed?action(t.closePoll,()=>act('close')):null,
    admin||mine?action(t.delete,()=>controls.confirm(t.delete,()=>act('delete'))):null)]);
 }
 const p=m.poll;
 let poll=null;
 if(p){
  const total=p.votes.reduce((a,b)=>a+b,0);
  poll=box('poll',h('small',{},p.quiz?t.quiz:t.poll,' · ',total,' ',total===1?t.vote:t.votes,p.closed?' · '+t.closed:''),
   p.options.map((label,i)=>{
    const percent=total?Math.round(100*p.votes[i]/total):0;
    const b=btn(label,()=>act('vote',{choice:i}),'','lg-choice');
    b.replaceChildren(h('span',{},p.answer===i?'✓ ':p.choice===i?'● ':'',label),h('b',{},percent+'%'));
    b.style.setProperty('--share',percent+'%');b.setAttribute('aria-pressed',String(p.choice===i));
    b.disabled=g.restricted||p.closed||(p.quiz&&p.choice!==null);
    return b;
   }));
 }
 let media=null;
 if(m.file){
  const url='/api/live-groups/'+g.id+'/files/'+m.id;
  const type=m.file.mime.split('/')[0];
  media=type==='audio'?voiceNote(url,m.file.name,t,notify):box('file',type==='image'?h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},
   h('img',{loading:'lazy',src:url,alt:m.file.name})):type==='video'?
   h(type,{src:url,controls:true,preload:'none',playsinline:true}):null,
   h('a',{href:url+'?download=1',download:m.file.name},icon('clip'),m.file.name+' · '+Math.ceil(m.file.size/1024)+' KB'));
 }
 const member=g.members.find(p=>p.id===m.user);
 const timeLabel=h('small',{class:'lg-time'},m.pinned?icon('pin'):null,m.saved?'★ ':null,m.edited?t.edited+' · ':'',time(m.sent),mine?icon('sent'):null);
 const chips=Object.entries(m.reactions).map(([emoji,n])=>{
  const b=btn(emoji+' '+n,()=>act('react',{emoji}),'','lg-reaction');
  b.setAttribute('aria-pressed',String(m.mine===emoji));b.disabled=g.restricted;return b;
 });
 const quote=m.reply?btn(m.reply.text,()=>jump(m.reply.id),'','lg-quote'):null;
 if(quote)quote.replaceChildren(h('strong',{},m.reply.name||'—'),h('span',{},m.reply.text));
 const node=h('article',{class:'lg-bubble'+(mine?' lg-own':''),'data-mid':m.id},
  mine?null:memberAvatar(member||{name:m.name}),
  btn(t.menu,menu,'menu','lg-more'),
  mine?null:h('strong',{class:'lg-author lg-color'+((m.name||'A').codePointAt(0)%4)},m.name||'—'),
  g.topicMode&&m.topic?h('small',{class:'lg-topic-name'},m.topic):null,
  quote,media,m.body?h('p',{},rich(m.body,search),!poll&&!chips.length?timeLabel:null):null,poll,
  poll||chips.length||!m.body?box('footer',chips,timeLabel):null);
 node.addEventListener('click',e=>{
  if(e.target.closest('a,button,input,audio,video')||window.getSelection()?.toString())return;
  menu();
 });
 node.addEventListener('contextmenu',e=>{
  if(e.target.closest('a,input,audio,video')||window.getSelection()?.toString())return;
  e.preventDefault();menu();
 });
 return node;
}
