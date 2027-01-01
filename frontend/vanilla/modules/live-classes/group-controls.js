import {el as h} from '../../js/dom.js';

const paths={
 groups:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4a3.5 3.5 0 0 1 0 7 M18 15q4 0 4 6',
 plus:'M12 5v14 M5 12h14',back:'M20 12H4m7-7-7 7 7 7',close:'M6 6l12 12M6 18 18 6',
 find:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0 M16 16l5 5',
 clip:'M21 11 12 20A6 6 0 1 1 3.5 11.5L13 2a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8l8-8',
 send:'M21 3 3 10l8 3 3 8 7-18ZM11 13l10-10',
 mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-4 0h8',
 poll:'M5 20V9M12 20V4M19 20v-7',menu:'M5 12h.1m6.9 0h.1m6.9 0h.1',
 pin:'m14 3 7 7-2 2-1-1-5 5v4L4 11h4l5-5-1-1 2-2ZM8 16l-5 5',
 chat:'M21 12a9 9 0 0 1-13 8l-5 1 1-5a9 9 0 1 1 17-4ZM8 10h8M8 14h5',
 link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 1 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 1 0 6 6l2-2',
 stop:'M6 6h12v12H6z',smile:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M8 14q4 5 8 0 M9 9h.1m5.9 0h.1',
};
export function icon(key){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
 for(const [k,v] of Object.entries({width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':key==='menu'?4:1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 p.setAttribute('d',paths[key]);svg.append(p);return svg;
}
export const box=(name,...items)=>h('div',{class:'lg-'+name},items);
export function btn(label,fn,symbol='',cls='',show=false){
 const b=h('button',{type:'button',class:'lg-btn '+(symbol&&!show?'lg-icon ':'')+cls,title:label,'aria-label':label},
  symbol?icon(symbol):null,!symbol||show?label:null);
 b.addEventListener('click',fn);
 return b;
}
export const option=(v,name)=>h('option',{value:v},name);
export function avatar(name){
 const text=name?.trim()||'?';
 return h('span',{class:'lg-avatar lg-tone'+(text.codePointAt(0)%5),'aria-hidden':'true'},
  text.split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase());
}
export function controls({ctx,root,t,active,index,post,update,show,notify,fail,insert,sendPoll}){
 let dialog;
 function close(){dialog?.close?.();dialog?.remove();dialog=null;}
 ctx.signal.addEventListener('abort',close,{once:true});
 const input=(limit,value='',attrs={})=>h('input',{maxlength:limit,value,required:true,...attrs});
 const field=(name,node)=>h('label',{class:'lg-field'},h('span',{},name),node);
 const toggle=(name,checked)=>h('label',{class:'lg-toggle'},h('input',{type:'checkbox',checked}),name);
 function sheet(title,items,submit,label=t.save){
  close();
  const d=dialog=h('dialog',{class:'lg-dialog','aria-label':title});
  const err=h('p',{class:'lg-error',role:'alert'});
  const form=h('form',{class:'lg-form'},box('line',h('h3',{},title),btn(t.close,close,'close')),items,err);
  if(submit)form.append(h('button',{class:'lg-btn lg-primary',type:'submit'},label));
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(!submit||form.dataset.busy)return;
   form.dataset.busy='1';const b=form.querySelector('[type=submit]');b.disabled=true;
   try{await submit();if(dialog===d)close();}
   catch(error){err.textContent=fail(error);}
   finally{b.disabled=false;delete form.dataset.busy;}
  });
  d.append(form);root.append(d);
  d.addEventListener('close',()=>{if(d===dialog)dialog=null;d.remove();},{once:true});
  if(d.showModal)d.showModal();else d.setAttribute('open','');
 }
 function confirm(text,run){sheet(text,[],run,t.done);}
 function create(){
  const title=input(70),about=h('textarea',{maxlength:400,rows:3});
  const classes=index().classes;
  const select=h('select',{},option('',t.independent),classes.map(c=>option(c.id,c.title)));
  select.value=ctx.url.searchParams.get('lesson')||'';
  sheet(t.create,[field(t.groupName,title),field(t.about,about),classes.length?field(t.classLabel,select):null,
    h('p',{},t.inviteOnly+' · '+t.approval)],async()=>{
     const r=await post({action:'create',title:title.value,about:about.value,classId:select.value});
     await show(r.id);
    },t.create);
 }
 function join(value=''){
  const code=input(500,value);
  sheet(t.join,[field(t.code,code)],async()=>{
   const r=await post({action:'join',code:code.value.trim().split('#invite=').at(-1)});
   if(location.hash.startsWith('#invite='))history.replaceState(history.state,'',location.pathname+location.search);
   await show(r.role==='pending'?null:r.id);
   if(r.role==='pending')notify(t.pending);
  },t.join);
 }
 function settings(){
  const g=active(),title=input(70,g.title),about=h('textarea',{maxlength:400,rows:3},g.about);
  const toggles=['approval','broadcast','media'].map(k=>toggle(k==='media'?t.filesAllowed:t[k],g[k]));
  const slow=h('select',{},[0,10,30,60,300].map(n=>option(n,n?n+' s':t.off)));slow.value=String(g.slow);
  sheet(t.settings,[field(t.groupName,title),field(t.about,about),...toggles,field(t.slowLabel,slow)],
   ()=>update('settings',{title:title.value,about:about.value,slow:Number(slow.value),
    ...Object.fromEntries(['approval','broadcast','media'].map((k,i)=>[k,toggles[i].firstChild.checked]))}));
 }
 function invite(){
  const g=active(),link=input(500,location.origin+'/app/live-classes?groups=1#invite='+g.code,{readonly:true});
  link.addEventListener('click',()=>link.select());
  const days=h('select',{},[0,1,7,30].map(n=>option(n,n?n+' '+t.days:t.forever)));
  sheet(t.invite,[h('p',{},t.joinHelp),link,
   btn(t.copyLink,async e=>{link.select();try{await navigator.clipboard.writeText(link.value);e.currentTarget?.blur();link.select();const b=link.parentElement.querySelector(".lg-primary");if(b)b.textContent=t.copied;}catch{link.focus();}},'link','lg-primary',true),
   g.expires?h('p',{},t.expires+' · '+new Date(g.expires).toLocaleString(ctx.uiLocale??ctx.locale)):null,
   field(t.expires,days),btn(t.rotate,()=>confirm(t.rotate,async()=>{await update('invite',{days:Number(days.value)});invite();}),'','lg-outline')]);
 }
 function topic(){
  const name=input(44);
  sheet(t.topic,[field(t.topicName,name)],()=>update('topic',{topic:name.value}));
 }
 function member(m){
  const g=active(),admin=g.role!=='member',owner=g.role==='owner',actions=[];
  if(['member','admin','owner'].includes(m.role))actions.push(btn(t.mention,()=>{close();insert('@'+m.name+' ');}));
  if(admin&&m.id!==index().me&&m.role!=='owner'&&(owner||m.role!=='admin')){
   let list=m.role==='pending'?['approve','reject']:m.role==='banned'?['unban']:
    m.role==='admin'?['demote','remove',...(!g.classId?['transfer']:[])]:[m.restricted?'allow':'restrict','remove','ban',...(owner?['promote']:[])];
   for(const action of list)actions.push(btn(t[action],()=>confirm(t[action]+' · '+m.name,async()=>{
    await update(action,{target:m.id});if(active())info();
   }),'',['remove','ban','transfer'].includes(action)?'lg-danger':''));
  }
  sheet(m.name,[h('p',{},t[m.role]),actions]);
 }
 function info(){
  const g=active(),admin=g.role!=='member',owner=g.role==='owner';
  const list=h('div',{class:'lg-members'});
  const search=input(70,'',{placeholder:t.members,required:false,'aria-label':t.members});
  function find(){
   list.replaceChildren(...[...g.members].sort((a,b)=>Number(b.role==='pending')-Number(a.role==='pending'))
    .filter(m=>m.name?.toLowerCase().includes(search.value.trim().toLowerCase()))
    .map(m=>{
     const b=btn(m.name,()=>member(m),'','lg-who');
     b.replaceChildren(avatar(m.name),h('span',{},m.name),h('small',{},m.restricted?t.read_only:t[m.role]));return b;
    }));
  }
  find();search.addEventListener('input',find);
  sheet(t.info,[box('profile',avatar(g.title),h('strong',{},g.title),h('p',{},g.about)),
   g.classId?h('a',{href:'/app/live-classes/'+g.classId,class:'lg-btn lg-outline'},t.lesson):null,
   box('tools',admin?[btn(t.invite,invite,'link','lg-primary',true),btn(t.settings,settings),btn(t.topic,topic)]:null,
    btn(g.muted?t.unmute:t.mute,async()=>{close();await update('mute');})),
   search,list,owner?btn(t.destroy,()=>{
    const name=input(70);
    sheet(t.destroy,[field(t.confirmName,name),h('b',{},g.title)],async()=>{
     await post({action:'destroy',id:g.id,confirm:name.value});await show(null);
    },t.destroy);
   },'','lg-danger'):btn(t.leave,()=>confirm(t.leave,async()=>{await post({action:'leave',id:g.id});await show(null);}),'','lg-danger')]);
 }
 function forward(m){
  const targets=index().groups.filter(r=>r.id!==active().id&&r.role!=='pending');
  sheet(t.forward,[h('p',{},m.body.slice(0,130)),targets.length?targets.map(r=>
   btn(r.title,()=>confirm(t.forward+' · '+r.title,async()=>{
    await post({id:r.id,action:'send',body:t.forwarded+' · '+m.name+'\n'+m.body,clientId:crypto.randomUUID()});
    notify(t.done);
   }),'','lg-outline')):h('p',{},t.noResults)]);
 }
 function poll(){
  const q=input(300),lines=h('textarea',{rows:5,required:true,maxlength:1010});
  const answer=h('select',{},option('',t.normal),...Array.from({length:10},(_,i)=>option(i,String(i+1))));
  const id=crypto.randomUUID();
  sheet(t.poll,[field(t.question,q),field(t.answers,lines),field(t.solution,answer)],
   ()=>sendPoll({clientId:id,body:q.value,options:lines.value.split('\n').map(v=>v.trim()).filter(Boolean),
    answer:answer.value===''?null:Number(answer.value)}),t.send);
 }
 return {create,join,info,invite,forward,poll,topic,sheet,close,confirm};
}
