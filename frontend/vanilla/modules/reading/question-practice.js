import {el} from '../../js/dom.js';
import {practiceLanguage} from './practice-language.js';
import {exercise,isCorrect} from './practice-engine.js';

const array=(n,create)=>Array.from({length:n},(_,i)=>create(i));
const num=i=>String(i+1).padStart(2,'0');
const div=(name,...children)=>el('div',{class:'qp-'+name},...children);
const button=(name,act,...children)=>el('button',{class:'qp-'+name,type:'button','data-qp-action':act},...children);
const label=(name,...children)=>el('span',{class:'qp-'+name},...children);
const icons=[
 'M20 6 9 17l-5-5','M3 3h18v14H9l-6 4ZM7 8h10M7 12h6',
 'M10 6h11M10 12h11M10 18h11M4 6h1M4 12h1M4 18h1','M3 6l2 2 4-5m3 3h9M3 16l2 2 4-5m3 3h9',
 'M4 4v16M16 4v16M4 12h12M19 16l2-2v6','M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 6 5 5',
 'M3 5h4c5 0 5 14 10 14h4m-4-4 4 4-4 3M3 19h4c5 0 5-14 10-14h4m-4-3 4 3-4 4','M3 5h18M3 12h12m-4-4 4 4-4 4M3 19h18',
 'm3 21 5-1L21 7l-4-4L4 16zM14 6l4 4','M5 2h10l4 4v16H5ZM9 10h6M9 14h6M9 18h4',
 'M6 5H3v16h18V5h-3M8 3h8v4H8ZM7 12h10M7 16h6','M3 4h18v16H3ZM3 10h18M10 10v10M3 15h18',
 'M8 3h8v6H8ZM12 9v4M5 16v-3h14v3M2 16h6v5H2ZM16 16h6v5h-6Z','M3 4h18v16H3ZM3 16l6-6 5 5 3-3 4 4M16 8h1',
 'M4 4h16v13H9l-5 4ZM9 9h6M9 12h4','M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 17h7M17.5 14v7'
];
function icon(d){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:21,height:21,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 path.setAttribute('d',d);svg.append(path);return svg;
}
function withMark(text,keys){
 const parts=[text];
 for(const word of keys){
  if(!word)continue;
  const index=parts.findIndex(p=>typeof p==='string'&&p.toLowerCase().includes(word.toLowerCase()));
  if(index<0)continue;
  const value=parts[index],at=value.toLowerCase().indexOf(word.toLowerCase());
  parts.splice(index,1,value.slice(0,at),el('mark',{},value.slice(at,at+word.length)),value.slice(at+word.length));
 }
 return parts;
}
function board(q,tr){
 if(q.table)return el('table',{lang:'en','aria-label':tr('Xonalar haqida','Room information','Информация о помещениях')},el('thead',{},el('tr',{},['Room','Capacity','Facility'].map(h=>el('th',{},h)))),el('tbody',{},[q.reference,q.table].filter(Boolean).map(row=>el('tr',{},row.map(x=>el('td',{},x))))));
 if(q.flow)return div('flow',q.flow.map(s=>label('flow-step',s)));
 if(q.repair){
  const at=q.prompt.indexOf(q.repair);
  if(at!==-1)return div('prompt',q.prompt.slice(0,at),el('del',{},q.repair),q.prompt.slice(at+q.repair.length));
 }
 return div(q.note?'note':'prompt',q.prompt);
}
function diagram(q){
 return div('diagram',label('north','↑ N'),q.diagram.map((ch,i)=>el('span',{'data-hot':String(q.hot===i)},ch)));
}
const elapsed=sec=>String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
// Preferences rebuild the workspace. Carry the current exercise across a
// language switch within the same tab and account, without another attempt.
let practiceCursor;
export function mountPractice(ctx,plan=null){
 const {signal,root}=ctx,locale=ctx.uiLocale??ctx.locale;
 if(!document.querySelector('[data-qp-style]'))document.head.append(el('link',{rel:'stylesheet',href:'/modules/reading/question-practice.css','data-qp-style':''}));
 if(!plan&&ctx.url?.searchParams?.has('planDay')){
  return import('./practice-day.js').then(({openPracticeDay})=>{
   if(!signal.aborted)return openPracticeDay(ctx,mountPractice);
  });
 }
 let saving=false;
 const copy=practiceLanguage(locale),{say:tr,titles,phases,guide}=copy;
 const main=el('section',{class:'qp','data-question-types':'',lang:locale,'aria-label':tr('Savol turlari','Question Types','Типы заданий')});
 const pop=el('dialog',{class:'qp-modal','aria-labelledby':'qp-heading'});
 root.append(main);main.append(pop);
 const key=ctx.session?.user?.id?'la:question-practice:1:'+ctx.session.user.id:null;
 let log={},stored=!!key,selected=[],t=-1,k=0,n=0,q,started=0,graded=false;
 let catalogTop=0;
 const scroller=()=>main.closest('[data-shell-main]')||document.scrollingElement;
 const id=(type=t,step=k,page=n)=>[type,step,page].join('-');
 const valid=rows=>rows&&typeof rows==='object'&&!Array.isArray(rows)&&Object.entries(rows).every(([i,r])=>
  /^(?:[0-9]|1[0-5])-[0-4]-(?:[0-9]|1[0-9])$/.test(i)&&r&&Number.isInteger(r.tries)&&r.tries>0&&typeof r.first==='boolean'&&typeof r.ok==='boolean'&&Number.isFinite(r.at)&&Number.isFinite(r.time));
 try{const old=key&&JSON.parse(window.localStorage.getItem(key));if(valid(old))log=old;}catch{stored=false;}
 function save(){if(key)try{window.localStorage.setItem(key,JSON.stringify(log));stored=true;}catch{stored=false;}}
 const rows=type=>Object.entries(log).filter(([i])=>type==null||i.startsWith(type+'-'));
 const count=type=>rows(type).length;
 const errors=type=>rows(type).filter(([,r])=>!r.ok).sort((a,b)=>b[1].at-a[1].at);
 const status=r=>!r?'new':r.ok?'right':'miss';
 const all=tr('Barcha turlar','All types','Все типы'),example=tr('Namuna','Example','Пример'),result=tr('Natijalar','Results','Результаты');
 const surface=div('surface');main.append(surface);
 const name=i=>titles[i];
 const arrow=()=>icon('M4 12h16m-7-7 7 7-7 7');
 const small=s=>el('small',{},s);
 function show(title,...children){
  pop.replaceChildren(div('dialog-top',el('h2',{id:'qp-heading'},title),button('btn','close',tr('Yopish','Close','Закрыть'))),div('dialog-body',...children));
  if(!pop.open)pop.showModal();
  pop.scrollTop=0;
 }
 function stats(){
  const allRows=rows(),wrong=errors(),total=allRows.length;
  const ratio=field=>total?Math.round(allRows.filter(([,r])=>r[field]).length*100/total)+'%':'—';
  const list=allRows.sort((a,b)=>b[1].at-a[1].at);
  const line=([i,r])=>{
   const [type,step,page]=i.split('-').map(Number);
   return button('review','go:'+i,label('review-name',name(type),small('  ·  '+(step+1)+'/5  ·  '+num(page)+'/20')),label('review-stat',(r.ok?'✓':'×')+'   '+elapsed(r.time)));
  };
  show(result,div('results',[[tr('Bajarildi','Completed','Выполнено'),total+' / 1600'],[tr('Ilk urinish','First try','Первая попытка'),ratio('first')],[tr('So‘nggi urinish','Latest try','Последняя попытка'),ratio('ok')]].map(([a,b])=>div('metric',small(a),el('strong',{},b)))),
   el('p',{},stored?tr('Natijalar shu brauzerda saqlanadi.','Results are saved in this browser.','Результаты сохраняются в этом браузере.'):tr('Xotira yopiq. Zaxira nusxa oling.','Storage is unavailable. Save a backup.','Хранилище недоступно. Сохраните копию.')),
   div('line',button('btn','export',tr('Zaxira nusxa','Export','Сохранить')),button('btn','import',tr('Tiklash','Restore','Восстановить'))),
   el('h3',{},tr('Xatolarni qayta ishlash','Review mistakes','Работа над ошибками')+' · '+wrong.length),wrong.map(line),
   total?el('h3',{},tr('Oxirgi mashqlar','Recent practice','Недавние задания')):null,list.slice(0,10).map(line));
 }
 function home(){
  practiceCursor=null;t=-1;q=null;main.removeAttribute('data-question-practice');
  const total=count();
  surface.replaceChildren(
   div('hero',div('intro',small(tr('IELTS  /  O‘QISH','IELTS  /  READING','IELTS  /  ЧТЕНИЕ')),el('h2',{},tr('Savol turini tanlang','Choose a question type','Выберите тип задания')),el('p',{},tr('Har bir turda 20 ta alohida matn va 5 ta bosqich bor.','Each type has 20 original texts and 5 stages.','Для каждого типа — 20 отдельных текстов и 5 этапов.'))),
    div('overview',label('summary',total+' / 1 600'),button('btn','results',icon('M4 3v17h17M9 16v-5m5 5V5m5 11V8'),result))),
   div('grid',titles.map((title,i)=>{
    const visited=count(i),meter=el('progress',{max:100,value:visited,'aria-label':title});
    const tile=button('tile','type:'+i,div('line',label('glyph',icon(icons[i])),label('number',num(i))),
     el('strong',{},title),div('line',small(visited+' / 100'),arrow()),meter);
    tile.style.setProperty('--tone',[192,254,29,157][(i+Math.floor(i/4))%4]);return tile;
   }))
  );
 }
 function recap(){
  const r=n-plan.first;
  const title=r?tr('Qo‘shimcha mashq','Extra practice','Дополнительно')+' '+r:plan.dayTitle;
  show(title+' · '+result,plan.summary(r));
 }
 function go(type,step,page){
  t=type;k=step;n=page;q=exercise(t,n,k,locale);selected=[];graded=false;started=Date.now();
  practiceCursor={key,locale,t,k,n,started,selected,graded:false,planKey:plan?.key};
  main.setAttribute('data-question-practice','');
  const back=plan?plan.link():button('btn','home',icon('M20 12H4m7 7-7-7 7-7'),all);
  const header=div('head',back,el('h2',{},name(t)),button('btn','results',result));
  const stages=div('stages',phases[t].map((text,i)=>{
   const step=button('step','stage:'+i,label('step-num',''+(i+1)),label('step-name',text));
   step.setAttribute('aria-label',(i+1)+' · '+text);
   if(plan){
    const mark=plan.stats(n-plan.first).marks[plan.index(t,i,n)%plan.size];
    step.dataset.status=mark==='1'?'right':mark==='0'?'miss':'new';
   }
   if(k===i)step.setAttribute('aria-current','step');return step;
  }));
  const pager=plan?plan.bar(t,n):div('pager',array(20,i=>{
   const tab=button('num','page:'+i,num(i));tab.dataset.status=status(log[id(t,k,i)]);
   tab.setAttribute('aria-label',tr('Parcha ','Extract ','Отрывок ')+num(i));
   if(n===i)tab.setAttribute('aria-current','page');return tab;
  }));
  const passage=div('pane',div('line',small(tr('Parcha','Extract','Отрывок')+' '+num(n)+' / 20'),label('time','00:00')),
   q.diagram?diagram(q):null,div('clips',q.text.map((s,j)=>div('clip',q.text.length>1?label('tag',abc(j)):null,el('p',{lang:'en'},s)))),
   div('tip',el('b',{},tr('Yechish usuli','How to solve it','Как решать')),el('p',{},guide[t])));
  const options=div('options');options.lang='en';
  if(q.choices){
   if(q.choices.every(s=>s.length<12))options.classList.add('qp-compact');
   for(const [i,v] of q.choices.entries()){
    const opt=button('option','pick:'+i,label('tag',abc(i)),label('answer',v));opt.setAttribute('aria-pressed','false');options.append(opt);
   }
  }else options.append(el('input',{type:'text','aria-label':tr('Javob','Answer','Ответ'),placeholder:tr('Bir so‘z yoki son','One word or number','Одно слово или число'),autocomplete:'off',autocapitalize:'off',spellcheck:'false',maxlength:60}));
  const right=div('pane',div('line',small((k+1)+' / 5  ·  '+phases[t][k]),button('example','demo',icon('M9 17v-1a7 7 0 1 1 6 0v1M10 21h4'),example)),el('p',{class:'qp-brief'},q.instruction),board(q,tr),options);
  right.children[2].lang='en';
  const foot=div('foot',label('status',plan||stored?'':tr('Xotira o‘chiq','Storage off','Нет хранилища')),div('actions',button('btn','prev',tr('Oldingi','Previous','Назад')),button('primary','grade',tr('Tekshirish','Check','Проверить'),icon(icons[0]))));
  foot.firstChild.setAttribute('role','status');
  if(plan?plan.index(t,k,n)%plan.size===0:n===0&&k===0)foot.querySelector('button').disabled=true;
  surface.replaceChildren(header,plan?pager:stages,plan?stages:pager,div('panels',passage,right),foot);
 }
 function next(){
  if(plan){
   const slot=plan.index(t,k,n);
   const dest=plan.missing(n-plan.first,slot%plan.size+1);
   if(dest)go(...dest);else recap();
   return;
  }
  const i=k*20+n+1;
  if(i===100){home();stats();return;}
  go(t,Math.floor(i/20),i%20);
 }
 function showReview(){
  const ok=log[id()].ok;
  show(ok?tr('To‘g‘ri','Correct','Верно'):tr('Javob tahlili','Answer review','Разбор ответа'),
   !ok?div('mistake',small(tr('Sizning javobingiz','Your answer','Ваш ответ')),el('p',{},selected.join(' • '))):null,
   div('correct',small(tr('To‘g‘ri javob','Correct answer','Верный ответ')),el('strong',{},q.right.join(' • '))),
   el('p',{},q.why),div('proof',q.text.map((s,i)=>el('p',{lang:'en'},q.text.length>1?abc(i)+' · ':'',withMark(s,q.proofs||[q.proof])))),
   div('actions',button('btn','retry',tr('Qayta ishlash','Retry','Повторить')),button('primary','next',(plan?!plan.missing(n-plan.first):n===19&&k===4)?result:tr('Davom etish','Continue','Далее'),arrow())));
 }
 async function check(restoring=false){
  if(graded||saving)return;
  const input=surface.querySelector('input');
  if(input)selected=[input.value.trim()];
  const msg=surface.querySelector('.qp-status');
  if(selected.length!==q.right.length||selected.includes('')){
   msg.textContent=input?tr('Javobni yozing','Enter an answer','Введите ответ'):tr(q.right.length+' ta javob tanlang','Choose '+q.right.length,'Выберите '+q.right.length);return;
  }
  const at=Date.now(),old=log[id()];
  let ok=isCorrect(q,selected);
  if(plan&&!restoring){
   saving=true;
   const submit=surface.querySelector('[data-qp-action="grade"]');
   submit.disabled=true;
   if(input)input.readOnly=true;
   msg.textContent=tr('Saqlanmoqda…','Saving…','Сохранение…');
   try{
    ok=await plan.submit(t,k,n,selected);
    if(signal.aborted)return;
   }catch(error){
    if(!signal.aborted)msg.textContent=error.status===409?
     tr('Rejani qayta oching.','Reopen your plan.','Откройте план заново.'):
     tr('Saqlanmadi. Qayta tekshiring.','Not saved. Check again.','Не сохранено. Повторите проверку.');
    return;
   }finally{
    saving=false;submit.disabled=false;
    if(input)input.readOnly=false;
   }
  }
  graded=true;
  if(!restoring){
   log[id()]={at,time:Math.floor((at-started)/1000),tries:(old?.tries||0)+1,first:old?.first??ok,ok};save();
  }
  Object.assign(practiceCursor,{selected,graded:true});
  if(plan){
   surface.querySelector('.qp-day-bar').replaceWith(plan.bar(t,n));
   surface.querySelector('.qp-step[aria-current]').dataset.status=status(log[id()]);
  }else surface.querySelector('.qp-num[aria-current]').dataset.status=status(log[id()]);
  surface.querySelectorAll('.qp-option').forEach((b,i)=>{
   b.disabled=true;b.dataset.answer=q.right.includes(q.choices[i])?'yes':selected.includes(q.choices[i])?'no':'';
  });
  if(input)input.readOnly=true;
  msg.textContent=ok?tr('To‘g‘ri','Correct','Верно'):tr('Xato','Incorrect','Ошибка');
  surface.querySelector('.qp-actions').replaceChildren(button('btn','review',tr('Izoh','Review','Разбор')),button('btn','retry',tr('Qayta','Retry','Ещё')),button('primary','next',tr('Davom','Next','Далее'),arrow()));
  if(!restoring)showReview();
 }
 const abc=i=>String.fromCharCode(65+i);
 function restore(){
  const file=el('input',{type:'file',accept:'.json'});
  file.onchange=async()=>{
   if(!file.files.length)return;
   try{
    if(file.files[0].size>2_000_000)throw Error();
    const copy=JSON.parse(await file.files[0].text());
    if(signal.aborted)return;
    if(copy.version!==3||!valid(copy.log))throw Error();
    if(window.confirm(tr('Joriy natijalar nusxadagiga almashtirilsinmi?','Replace your current results?','Заменить текущие результаты?'))){log=copy.log;save();home();stats();}
   }catch{if(!signal.aborted)window.alert(tr('Fayl mos kelmadi.','Invalid backup.','Неверный файл.'));}
  };file.click();
 }
 function act(e){
  const trigger=e.target.closest('button[data-qp-action]');if(!trigger||signal.aborted||saving)return;
  const [action,arg]=trigger.dataset.qpAction.split(':'),i=Number(arg);
  if(pop.open){pop.close();pop.replaceChildren();}
  if(plan&&action==='group')go(...plan.target(n-plan.first,i));
  if(plan&&action==='planned')go(...plan.locate(i));
  if(action==='home'){
   home();
   const view=scroller();
   if(view)view.scrollTop=catalogTop;
  }
  if(action==='type'){
   const view=scroller();
   catalogTop=view?.scrollTop||0;
   const todo=array(100,j=>j).find(j=>!log[id(i,Math.floor(j/20),j%20)])??0;
   go(i,Math.floor(todo/20),todo%20);
   // Entering a type from the lower rows must not hide its extract.
   // Answer, grade, retry and stage buttons never reset the scroll position.
   if(view&&catalogTop){
    const top=view===document.scrollingElement?0:view.getBoundingClientRect().top;
    const gap=surface.getBoundingClientRect().top-top;
    if(gap<0)view.scrollTop=Math.max(0,view.scrollTop+gap-12);
   }
  }
  if(action==='stage'&&i!==k)go(t,i,n);
  if(action==='page'&&i!==n)go(t,k,i);
  if(action==='go')go(...arg.split('-').map(Number));
  if(action==='prev'&&plan)go(...plan.locate(plan.index(t,k,n)-1));
  if(action==='prev'&&!plan)n?go(t,k,n-1):k&&go(t,k-1,19);
  if(action==='pick'&&!graded){
   const value=q.choices[i],limit=q.right.length,flag=surface.querySelector('.qp-status');
   if(limit===1)selected=[value];
   else if(selected.includes(value))selected.splice(selected.indexOf(value),1);
   else if(selected.length<limit)selected.push(value);
   else{flag.textContent=tr('Avval birini bekor qiling','Deselect one first','Сначала снимите выбор');return;}
   practiceCursor.selected=selected;
   flag.textContent=limit>1?selected.length+' / '+limit:'';
   surface.querySelectorAll('.qp-option').forEach((b,j)=>b.setAttribute('aria-pressed',String(selected.includes(q.choices[j]))));
  }
  if(action==='grade')check();
  if(action==='review')showReview();
  if(action==='retry')go(t,k,n);
  if(action==='next')next();
  if(action==='demo'){
   const [s,p,a,w,error]=copy.example(t);
   show(example,div('proof',s),el('b',{lang:'en'},p),div('correct',el('strong',{lang:'en'},a),el('p',{},w)),el('p',{},error));
  }
  if(action==='results')plan?recap():stats();
  if(action==='import')restore();
  if(action==='export'){
   const url=URL.createObjectURL(new Blob([JSON.stringify({version:3,log})],{type:'application/json'}));
   el('a',{href:url,download:'Question-Types-progress.json'}).click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
 }
 main.addEventListener('click',act,{signal});
 main.addEventListener('input',e=>{
  if(e.target.tagName==='INPUT'&&q&&!graded)practiceCursor.selected=[e.target.value];
 },{signal});
 main.addEventListener('keydown',e=>{if(!e.repeat&&!e.isComposing&&e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();check();}},{signal});
 const clock=window.setInterval(()=>{
  const timer=surface.querySelector('.qp-time');
  if(timer&&!graded)timer.textContent=elapsed(Math.floor((Date.now()-started)/1000));
 },1000);
 signal.addEventListener('abort',()=>{window.clearInterval(clock);if(pop.open)pop.close();},{once:true});
 const saved=practiceCursor;
 if(key&&saved?.key===key&&saved.planKey===plan?.key&&saved.locale!==locale){
  go(saved.t,saved.k,saved.n);
  started=practiceCursor.started=saved.started;
  selected=practiceCursor.selected=saved.selected;
  const input=surface.querySelector('input');
  if(input)input.value=selected[0]??'';
  surface.querySelectorAll('.qp-option').forEach((b,j)=>b.setAttribute('aria-pressed',String(selected.includes(q.choices[j]))));
  if(q.right.length>1&&selected.length)surface.querySelector('.qp-status').textContent=selected.length+' / '+q.right.length;
  if(saved.graded&&log[id()])check(true);
 }else if(plan){
  const next=plan.missing();
  if(next)go(...next);
  else{
   // The router mounts into a detached host. Show completed results inline
   // so a direct link or a refresh never opens a modal before commit.
   practiceCursor=null;
   n=plan.first;
   main.setAttribute('data-question-practice','');
   surface.replaceChildren(div('pane',el('h2',{},plan.dayTitle+' · '+result),plan.summary(0)));
  }
 }else home();
}

