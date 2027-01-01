import {el as h} from '../../js/dom.js';
import {btn,box,icon} from './group-controls.js';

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
  media=box('file',type==='image'?h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},
   h('img',{loading:'lazy',src:url,alt:m.file.name})):['audio','video'].includes(type)?
   h(type,{src:url,controls:true,preload:'none',playsinline:true}):null,
   h('a',{href:url+'?download=1',download:m.file.name},icon('clip'),m.file.name+' · '+Math.ceil(m.file.size/1024)+' KB'));
 }
 return h('article',{class:'lg-bubble'+(mine?' lg-own':''),'data-mid':m.id},
  box('line',h('strong',{},m.name||'—'),btn(t.menu,menu,'menu')),
  m.topic?h('small',{class:'lg-topic-name'},m.topic):null,
  m.reply?btn((m.reply.name||'—')+' · '+m.reply.text,()=>jump(m.reply.id),'','lg-quote'):null,
  media,m.body?h('p',{},rich(m.body,search)):null,poll,
  box('footer',Object.entries(m.reactions).map(([emoji,n])=>{
   const b=btn(emoji+' '+n,()=>act('react',{emoji}),'','lg-reaction');
   b.setAttribute('aria-pressed',String(m.mine===emoji));b.disabled=g.restricted;return b;
  }),write?btn(t.reply,()=>reply(m),'','lg-reply'):null,
  h('small',{},m.pinned?icon('pin'):null,m.saved?'★ ':null,m.edited?t.edited+' · ':'',time(m.sent))));
}
