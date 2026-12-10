// Native integration of the supplied Grammar-for-Writing v3 HTML. Content remains in the curriculum assets.
export function mountWritingV3Book(root,{chapters,models,foundation,learningRoute,storageKey,legacyStorageKeys=[],initialRule=null,initialTheme='dark',onNavigate,onVerify,signal}){
const surface=document.createElement('div');surface.className='writing-book-surface';surface.innerHTML="<header><div class=\"head\"><div class=\"brand\">Learners Area<small>GRAMMAR FOR WRITING</small></div><div class=\"head-actions\"><button id=\"home\">Kitob</button><button id=\"learning-guide\" type=\"button\">O‘rganish yo‘li</button><button id=\"foundation-glossary\" type=\"button\">Atamalar</button><button id=\"theme\" aria-label=\"Rang rejimi\">Light / Dark</button></div></div></header><div class=\"storage-panel\"><p id=\"storage-status\" role=\"status\" class=\"caption\">Progress tekshirilmoqda…</p><details class=\"backup-controls\"><summary>Progress zaxirasi</summary><div class=\"actions\"><button id=\"backup-export\" type=\"button\">Zaxirani saqlash</button><button id=\"backup-import\" type=\"button\">Zaxirani tiklash</button><input id=\"backup-input\" type=\"file\" accept=\".json,application/json\" hidden></div><p id=\"backup-feedback\" role=\"status\" class=\"caption\"></p><p class=\"caption\">JSON zaxirada javoblar mavjud. Faylni o‘zingizda xavfsiz saqlang. Boshqa qurilma yoki brauzerda tiklashingiz mumkin.</p></details></div><main id=\"app\" class=\"wrap\"></main>";
const css=document.createElement('link');css.rel='stylesheet';css.href='/modules/grammar/writing-v3-runtime.css';root.replaceChildren(css,surface);
'use strict';
const B=chapters, app=root.getElementById('app');
const groups={academic:'Academic Task 1',general:'General Task 1',task2:'Task 2'};
let group='all',query='',current=null,stage=0;
const KEY=storageKey;
const storageBanner=root.getElementById('storage-status');
let saved=Object.create(null), storageAvailable=true; const checkedThisVisit=new Set();
const LEGACY_ALT=Object.create(null);
// The key is stable across the revised offline editions. Validate imported or older records
// against the current curriculum before counting any previous answer as correct.
function storageStatus(ok,detail=''){
 storageAvailable=ok;
 storageBanner.textContent=ok?(detail||'Progress ushbu brauzerda saqlanadi.'): 'Mahalliy saqlash ishlamayapti. Javoblar shu oynada qoladi; zaxira nusxasini saqlang.'+(detail?' '+detail:'');
 storageBanner.classList.toggle('storage-warning',!ok);
}
function store(){try{localStorage.setItem(KEY,JSON.stringify(saved));storageStatus(true);return true}catch{storageStatus(false);return false}}
function record(id,status,value,extra={}){if(status==='correct'||status==='attempted')checkedThisVisit.add(id);else checkedThisVisit.delete(id);const revision=EXERCISES.get(id)?.t?.revision;saved[id]={status,value:String(value??''),...extra,...(revision?{revision}:{})};return store()}
function clearRecord(id){checkedThisVisit.delete(id);delete saved[id];return store()}
function draft(id,value,extra={}){
 value=String(value??'');const old=saved[id];
 if(old?.value===value&&Object.keys(extra).every(k=>JSON.stringify(old[k])===JSON.stringify(extra[k])))return;
 if(!value.trim()&&!Object.keys(extra).length){clearRecord(id);return}
 record(id,'draft',value,extra);
}
function el(tag,cls='',text=''){let n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n}
function btn(text,fn,cls=''){let n=el('button',cls,text);n.type='button';n.onclick=fn;return n}
function p(text,cls=''){return el('p',cls,text)}function title(t,s){return el(t,'',s)}

const FOUNDATION=foundation;
function foundationTerm(key){
 const term=FOUNDATION.terms[key];
 const card=el('article','foundation-term');card.dataset.term=key;
 card.append(title('h5',term.name),p(term.definition),p(term.example,'foundation-example'));return card;
}
function foundationFor(rule){
 const data=FOUNDATION.rules[rule.id];if(!data)throw new Error('Missing foundation '+rule.id);
 const block=el('section','foundation-block');block.dataset.foundationRule=rule.id;
 block.append(title('h4','0. Avval shuni tushunib oling'),p(data.intro,'foundation-intro'));
 const terms=el('details','foundation-terms');terms.open=true;
 terms.append(el('summary','',data.terms.length+' ta zarur atama — sodda izoh va misol'));
 const list=el('div','foundation-term-list');list.append(...data.terms.map(foundationTerm));terms.append(list);
 const check=el('div','foundation-check');check.append(title('h5','O‘zingizni tekshiring'),p(data.question));
 const answer=p(data.answer,'foundation-answer');answer.hidden=true;answer.id='foundation-answer-'+rule.id;
 const toggle=btn('Javob va sababini ko‘rish',()=>{answer.hidden=!answer.hidden;toggle.setAttribute('aria-expanded',String(!answer.hidden));toggle.textContent=answer.hidden?'Javob va sababini ko‘rish':'Javobni yashirish'});
 toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',answer.id);check.append(toggle,answer);
 block.append(terms,check);return block;
}
function foundationGlossary(){
 current=null;app.replaceChildren();
 const host=el('section','foundation-glossary');host.append(btn('← Kitob',home,'back'),title('h1','Writing Grammar atamalari'),p('Atamani inglizcha yoki o‘zbekcha qidiring. Har bir atama sodda tushuntirish va misol bilan berilgan.','muted'));
 const input=el('input','search');input.type='search';input.placeholder='Masalan: clause, ega, ulush';input.setAttribute('aria-label','Atamalarni qidirish');
 const status=p('','muted');status.setAttribute('role','status');const list=el('div','foundation-term-list');
 const normalize=value=>String(value).normalize('NFKC').toLocaleLowerCase().replace(/[‘’ʻʼ]/g,"'").replace(/[–—]/g,'-');
 const refresh=()=>{const tokens=normalize(input.value).trim().split(/\s+/).filter(Boolean);const keys=Object.keys(FOUNDATION.terms).sort((a,b)=>FOUNDATION.terms[a].name.localeCompare(FOUNDATION.terms[b].name,'en')).filter(k=>{const v=FOUNDATION.terms[k],text=normalize(v.name+' '+v.definition+' '+v.example);return tokens.every(q=>text.includes(q))});status.textContent=keys.length+' / '+Object.keys(FOUNDATION.terms).length+' atama';list.replaceChildren(...keys.map(foundationTerm));};
 input.addEventListener('input',refresh);host.append(input,status,list);app.append(host);refresh();root.host?.scrollIntoView?.({block:'start'});
}

const isDone=id=>saved[id]?.status==='correct'||saved[id]?.status==='reviewed';
// Keep punctuation, register and orthographic equivalence separate. In ordinary
// exercises punctuation at sentence boundaries is not a scoring requirement.
// Numerical punctuation (3.5, 1,000, 07:15) and mathematical symbols remain intact.
const SPELLINGS={organize:'organise',organizes:'organises',organized:'organised',organizing:'organising',organization:'organisation',organizations:'organisations',organizational:'organisational',behavior:'behaviour',behaviors:'behaviours',color:'colour',colors:'colours',colored:'coloured',center:'centre',centers:'centres',centered:'centred',labor:'labour',laborers:'labourers',neighbor:'neighbour',neighbors:'neighbours',neighborhood:'neighbourhood',neighborhoods:'neighbourhoods',favor:'favour',favors:'favours',favorable:'favourable',honor:'honour',honors:'honours',analyze:'analyse',analyzes:'analyses',analyzed:'analysed',analyzing:'analysing',digitize:'digitise',digitizes:'digitises',digitized:'digitised',digitizing:'digitising',modernize:'modernise',modernizes:'modernises',modernized:'modernised',modernizing:'modernising',optimize:'optimise',optimizes:'optimises',optimized:'optimised',optimizing:'optimising',prioritize:'prioritise',prioritizes:'prioritises',prioritized:'prioritised',prioritizing:'prioritising',apologize:'apologise',apologizes:'apologises',apologized:'apologised',apologizing:'apologising',summarize:'summarise',summarizes:'summarises',summarized:'summarised',summarizing:'summarising',recognize:'recognise',recognizes:'recognises',recognized:'recognised',recognizing:'recognising',emphasize:'emphasise',emphasizes:'emphasises',emphasized:'emphasised',emphasizing:'emphasising',traveling:'travelling',traveled:'travelled',traveler:'traveller',travelers:'travellers',canceled:'cancelled',canceling:'cancelling',enrollment:'enrolment',enrollments:'enrolments',enrolled:'enrolled',program:'programme',programs:'programmes',liter:'litre',liters:'litres',meter:'metre',meters:'metres'};
function cleanBase(value){return String(value??'').normalize('NFKC').replace(/[\u2018\u2019\u02bb\u02bc`]/g,"'").trim().toLowerCase()}
function practiceNorm(value,strict=false){
 let x=cleanBase(value);
 // A punctuation-only key is handled literally by the caller. Preserve internal
 // punctuation for targeted sentence-boundary/relative-clause exercises.
 if(strict){x=x.replace(/\s*([,.;:!?])\s*/g,'$1');if(/[\p{L}\p{N}]\.$/u.test(x))x=x.slice(0,-1)}
 else{x=x.replace(/[.,!?;:"“”]/g,(ch,idx,s)=>/\d/.test(s[idx-1]||'')&&/\d/.test(s[idx+1]||'')&&/[.,:]/.test(ch)?ch:' ')}
 // No automatic contraction expansion: e.g. she'd can mean she had or she would.
 x=x.replace(/\b[a-z]+\b/g,w=>Object.hasOwn(SPELLINGS,w)?SPELLINGS[w]:w);
 return x.replace(/\s+/g,' ').trim();
}
function equal(a,b,strict=false){const y=String(b??'').trim();if(!y)return false;if(/^[,.;:!?]+$/.test(y))return String(a??'').trim()===y;const x=practiceNorm(a,strict);return !!x&&x===practiceNorm(y,strict)}
function punctuationTarget(t){return !!t.strict&&['wr-064','wr-084','wr-086'].includes(t.rule)}
function practiceOK(t,value){
 const raw=String(value??'').trim();if(!raw)return false;
 if(['mcq','judge','match'].includes(t.kind))return raw===t.answer;
 return (t.accepted||[t.answer]).some(a=>equal(raw,a,punctuationTarget(t)));
}
function legacyStrict(r){return ['wr-077','wr-084','wr-085','wr-086'].includes(r.id)}
function legacyKeys(r,kind){return kind==='fix'?[r.correct,...(r.fixAlternatives||[])]:[r.answer,...(r.rewriteAlternatives||[])]}
function legacyOK(r,kind,value){return legacyKeys(r,kind).some(a=>equal(value,a,legacyStrict(r)))}
function wordCount(text){return (String(text).match(/\p{L}+(?:['’\-]\p{L}+)*|\d+(?:[.,:]\d+)*/gu)||[]).length}
function writingLimits(c){const range=c.prompt.match(/(?:of|in)\s+(\d+)\s*[-–]\s*(\d+)\s+words?/i);const min=c.prompt.match(/(?:at least|minimum(?: of)?)\s+(\d+)\s+words?/i);return range?{min:+range[1],max:+range[2]}:{min:min?+min[1]:Math.max(6,Math.floor(wordCount(c.model)*0.65)),max:null}}
function writingValid(c,value){let n=wordCount(value),limits=writingLimits(c);let words=String(value).toLowerCase().match(/\p{L}+(?:['’\-]\p{L}+)*/gu)||[];return n>=limits.min&&(limits.max===null||n<=limits.max)&&new Set(words).size>=Math.min(5,limits.min)}
function validSelection(t,indices,value){return Array.isArray(indices)&&indices.every(i=>Number.isInteger(i)&&i>=0&&i<t.options.length)&&new Set(indices).size===indices.length&&indices.map(i=>t.options[i]).join(' ')===value}
const EXERCISES=new Map();for(const c of B){EXERCISES.set(c.id+'-q',{type:'quiz',c});EXERCISES.set(c.id+'-write',{type:'writing',c});for(const r of c.rules){for(const kind of ['fix','rewrite'])EXERCISES.set(r.id+'-'+kind,{type:'legacy',r,kind});for(const t of r.practice||[])EXERCISES.set(t.id,{type:'practice',t})}}
function validateSaved(raw){
 const clean=Object.create(null);if(!raw||typeof raw!=='object'||Array.isArray(raw))return clean;
 for(const [id,rec] of Object.entries(raw)){
  const entry=EXERCISES.get(id);if(!entry||!rec||typeof rec!=='object'||typeof rec.value!=='string'||rec.value.length>50000)continue;
  const value=rec.value;let status=['correct','attempted','draft','reviewed'].includes(rec.status)?rec.status:'draft';const row={value,status};
  if(entry.type==='practice'&&entry.t.revision){row.revision=entry.t.revision;if(rec.revision!==entry.t.revision){row.status='draft';if(value.trim())clean[id]=row;continue}}
  if(entry.type==='writing'){
   row.checks=Array.isArray(rec.checks)&&rec.checks.length===3?rec.checks.map(x=>x===true):[false,false,false];
   // Old reviewed writing implied a checklist, but the old engine allowed empty/one-letter work.
   if(!rec.checks&&status==='reviewed'&&writingValid(entry.c,value))row.checks=[true,true,true];
   row.status=status==='reviewed'&&row.checks.every(Boolean)&&writingValid(entry.c,value)?'reviewed':'draft';
  }else{
   const ok=entry.type==='quiz'?value===entry.c.quiz.answer:entry.type==='legacy'?legacyOK(entry.r,entry.kind,value):practiceOK(entry.t,value);
   if(status==='reviewed')row.status=ok?'correct':'attempted';
   if(status==='correct'&&!ok)row.status='attempted';
   if(status==='attempted'&&ok)row.status='correct';
   if(entry.type==='practice'&&entry.t.kind==='order'&&validSelection(entry.t,rec.indices,value))row.indices=rec.indices.slice();
  }
  if(value.trim()||entry.type==='writing'&&row.checks.some(Boolean))clean[id]=row;
 }
 return clean;
}
function loadSaved(){try{const own=localStorage.getItem(KEY);let raw=own===null?Object.create(null):JSON.parse(own);if(own===null){for(const legacyKey of legacyStorageKeys){try{const old=JSON.parse(localStorage.getItem(legacyKey)||'{}');if(old&&typeof old==='object'&&!Array.isArray(old))Object.assign(raw,old)}catch{}}}saved=validateSaved(raw);store()}catch{storageStatus(false,'Avvalgi saqlangan ma’lumot o‘qilmadi.');saved=Object.create(null)}}
// Stage 2: a separate, optional prerequisite route. Original exercise IDs and
// the original progress store remain unchanged; foundation quiz scores are separate.
const ROUTE=learningRoute;
const PREP_KEY=KEY+':prerequisites:v1';
let focusedRule=null,guideGroup='academic',prepSaved=Object.create(null);
const byRule=new Map(B.flatMap(c=>c.rules.map(r=>[r.id,{rule:r,chapter:c}])));
const prepById=new Map(ROUTE.modules.map(m=>[m.id,m]));
const routeById=new Map(ROUTE.routes.map(r=>[r.id,r]));
function cleanPrep(raw){
 const result=Object.create(null);if(!raw||typeof raw!=='object'||Array.isArray(raw))return result;
 for(const m of ROUTE.modules)for(const q of m.questions){const n=raw[q.id];if(Number.isInteger(n)&&n>=0&&n<q.options.length)result[q.id]=n;}
 return result;
}
function savePrep(){try{localStorage.setItem(PREP_KEY,JSON.stringify(prepSaved));return true}catch{return false}}
try{prepSaved=cleanPrep(JSON.parse(localStorage.getItem(PREP_KEY)||'{}'))}catch{}
function prepScore(m){return m.questions.filter(q=>prepSaved[q.id]===q.answer).length}
function prepComplete(m){return prepScore(m)===m.questions.length}
function prepOpen(id,back=learningGuide){
 const m=prepById.get(id);if(!m)return;current=null;focusedRule=null;app.replaceChildren();
 const host=el('section','guide-page');host.dataset.prepModule=id;
 host.append(btn('← O‘rganish yo‘liga qaytish',back,'back'),el('div','eyebrow','Tayyorlov darsi · '+m.id),title('h1',m.title),p('Bu qisqa dars keyingi Writing grammatikasini tushunish uchun zarur poydevorni beradi.','muted'));
 for(const [i,part] of m.sections.entries()){
  const item=el('section','prep-section');item.append(title('h3',`${i+1}. ${part.title}`),p(part.text));host.append(item);
 }
 const check=el('section','prep-section prep-check');check.append(title('h2','Tushunganingizni tekshiring'),p('Javobni tanlang. Nega to‘g‘ri yoki noto‘g‘ri ekanini o‘qing; qayta urinishingiz mumkin. Bu IELTS bandi emas.','muted'));
 const score=p('','prep-score');score.setAttribute('role','status');const refreshScore=()=>{score.textContent=`${prepScore(m)} / ${m.questions.length} to‘g‘ri`+(prepComplete(m)?' · Poydevor savollari bajarildi':'');};
 check.append(score);
 for(const q of m.questions){
  const box=el('article','prep-question');box.dataset.prepQuestion=q.id;box.append(title('h3',q.prompt));
  const opts=el('div','prep-choices');const feedback=p('','prep-feedback');feedback.setAttribute('role','status');
  const buttons=q.options.map((v,i)=>{
   const button=btn(v,()=>{prepSaved[q.id]=i;const persisted=savePrep();render();refreshScore();if(!persisted)score.textContent+=' · Saqlash imkonsiz; bu sessiyada qoladi.'},'prep-option');button.dataset.option=String(i);return button;
  });
  function render(){const selected=prepSaved[q.id];buttons.forEach((b,i)=>{b.classList.toggle('picked',selected===i);b.classList.toggle('correct',selected===i&&i===q.answer);b.classList.toggle('incorrect',selected===i&&i!==q.answer);b.setAttribute('aria-pressed',String(selected===i))});feedback.hidden=selected===undefined;if(selected!==undefined){const correct=selected===q.answer;feedback.className='prep-feedback '+(correct?'ok':'no');feedback.textContent=(correct?'To‘g‘ri. ':'Qayta urinib ko‘ring. To‘g‘ri variant: '+q.options[q.answer]+'. ')+q.explanation;}}
  opts.append(...buttons);box.append(opts,feedback);check.append(box);render();
 }
 refreshScore();host.append(check);
 const actions=el('div','actions');actions.append(btn('O‘rganish yo‘liga qaytish',back,'primary'));
 const next=ROUTE.modules[ROUTE.modules.indexOf(m)+1];if(next)actions.append(btn('Keyingi tayyorlov darsi →',()=>prepOpen(next.id,back)));
 host.append(actions);app.append(host);root.host?.scrollIntoView?.({block:'start'});
}
function ruleRoute(rule){
 const item=routeById.get(rule.id);if(!item)throw Error('Missing learning route '+rule.id);
 const box=el('section','rule-route');box.dataset.learningRule=rule.id;
 const heading=el('div','route-heading');heading.append(el('span','route-kicker','O‘rganish tartibi'),el('span','route-index',`${item.position} / ${ROUTE.routes.filter(x=>x.group===item.group).length}`));
 const steps=el('details','route-details');steps.append(el('summary','','Kerakli poydevor va oldingi mavzular'));
 const links=el('div','route-links');for(const id of item.modules){const m=prepById.get(id);const b=btn((prepComplete(m)?'✓ ':'')+m.title,()=>prepOpen(id,()=>open(rule.id)));b.dataset.prepLink=id;links.append(b)}
 steps.append(p('Avval ushbu bilimlarni tekshiring. Biladigan bo‘lsangiz, qayta o‘qish shart emas.','caption'),links);
 if(item.prerequisites.length){const earlier=el('div','route-links');for(const id of item.prerequisites){const b=btn(byRule.get(id).rule.title,()=>open(id));b.dataset.ruleLink=id;earlier.append(b)}steps.append(p('Oldingi bog‘liq qoidalar (zarur bo‘lsa takrorlang):','caption'),earlier)}
 const goal=el('div','route-goal');goal.append(el('strong','','O‘rganib bo‘lgach, mustaqil bajaring'),p(item.goal),p('Avval qoidani tushunib oling, so‘ng mashqlar va erkin Writing bilan tekshiring.','caption'),btn('Shu qoida mashqlariga o‘tish',()=>open(rule.id,1)));
 box.append(heading,p(item.why,'route-why'),steps,goal);return box;
}
function learningGuide(){
 current=null;focusedRule=null;app.replaceChildren();const host=el('section','guide-page');host.dataset.learningGuide='';
 host.append(btn('← Kitob',home,'back'),el('div','eyebrow','2-bosqich · boshlang‘ich bilimdan amaliyotga'),title('h1','Tavsiya etilgan o‘rganish yo‘li'),p('Kitob katalogi va boblar saqlangan. Bu yo‘l eng sodda poydevordan boshlash, keyin bog‘liq qoidalarni ketma-ket o‘rganish uchun tuzilgan. Bu daraja (CEFR) bahosi emas; istalgan mavzuni ochish mumkin.','muted'));
 const moduleBox=el('section','guide-panel');moduleBox.append(title('h2','Tayyorlov darslari'),p('Har bir darsda 3 ta tekshiruv savoli. Natija original mashqlar hisobiga qo‘shilmaydi.','caption'));
 const modules=el('div','prep-grid');
 for(const m of ROUTE.modules){const card=el('article','prep-card');card.dataset.prepCard=m.id;card.append(el('div','eyebrow',m.id),title('h3',m.title),p(`${prepScore(m)} / ${m.questions.length} to‘g‘ri`,'caption'),btn(prepComplete(m)?'Takrorlash':'Darsni ochish',()=>prepOpen(m.id),'primary'));modules.append(card)}
 moduleBox.append(modules);host.append(moduleBox);
 const section=el('section','guide-panel');section.append(title('h2','120 qoida — o‘rganish tartibi'));
 const filters=el('div','filters'),rows=el('div','route-list');
 const labels={academic:'Task 1 Academic',general:'Task 1 General',task2:'Task 2'};
 const buttons=Object.entries(labels).map(([id,label])=>{const b=btn(label,()=>{guideGroup=id;render()});b.dataset.guideGroup=id;return b});filters.append(...buttons);section.append(filters,rows);host.append(section);app.append(host);
 function render(){buttons.forEach(b=>{const yes=b.dataset.guideGroup===guideGroup;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',String(yes))});const list=ROUTE.routes.filter(r=>r.group===guideGroup);rows.replaceChildren();let phase=null;
  for(const r of list){if(r.phase!==phase){phase=r.phase;rows.append(title('h3',phase))}const meta=byRule.get(r.id);const card=el('article','route-row');card.dataset.routeRow=r.id;const n=el('span','route-num',String(r.position).padStart(2,'0'));const content=el('div','route-content');content.append(title('h4',meta.rule.title),p(meta.chapter.id+' · '+meta.chapter.title,'caption'),p(r.why));const progress=p(`${r.modules.filter(id=>prepComplete(prepById.get(id))).length}/${r.modules.length} tayyorlov darsi tekshirildi`,'caption');content.append(progress);card.append(n,content,btn('Qoidani ochish',()=>open(r.id),'primary'));rows.append(card)}
 }
 render();root.host?.scrollIntoView?.({block:'start'});
}

function backupData(){const transferAnswers={};for(const c of B)for(const r of c.rules){try{const v=localStorage.getItem(KEY+':transfer:v1:'+r.id);if(v)transferAnswers[r.id]=v}catch{}}return {format:'la-writing-progress-v2',version:1,progress:saved,foundationAnswers:prepSaved,transferAnswers}}
function importBackup(raw){if(!raw||raw.format!=='la-writing-progress-v2'||raw.version!==1||!raw.progress||typeof raw.progress!=='object'||Array.isArray(raw.progress))throw Error('Zaxira formati mos emas.');const clean=validateSaved(raw.progress);if(Object.keys(raw.progress).length&&!Object.keys(clean).length)throw Error('Zaxirada yaroqli javob yo‘q.');checkedThisVisit.clear();saved=clean;store();if(raw.foundationAnswers!==undefined){prepSaved=cleanPrep(raw.foundationAnswers);savePrep()}if(raw.transferAnswers&&typeof raw.transferAnswers==='object'&&!Array.isArray(raw.transferAnswers)){for(const c of B)for(const r of c.rules){const v=raw.transferAnswers[r.id];if(typeof v==='string'&&v.length<=50000)try{localStorage.setItem(KEY+':transfer:v1:'+r.id,v)}catch{}}}if(current)open(current,stage);else home();return Object.keys(clean).length}
function progress(c){let ids=[c.id+'-q',...c.rules.flatMap(r=>[r.id+'-fix',r.id+'-rewrite']),c.id+'-write',...c.rules.flatMap(r=>(r.practice||[]).map(t=>t.id))];return [ids.filter(id=>saved[id]?.status==='correct'||saved[id]?.status==='reviewed').length,ids.length]}function home(){current=null;app.replaceChildren();let hero=el('section','hero');hero.append(el('div','eyebrow','Grammar for Writing · v3 yakuniy tahrir'),title('h1','Grammar for Writing'),p('IELTS Writing grammatikasi: bir-biriga yaqin qoidalar bitta bobda, yangi misollar va amaliy mashqlar bilan.','muted'));let stats=el('div','stats');for(let [n,t] of [[String(B.length),'Yirik bob'],[String(B.reduce((n,c)=>n+c.rules.length,0)),'Asosiy qoida'],[String(B.length+B.reduce((n,c)=>n+c.rules.filter(r=>r.visual).length,0)+FULL_MODELS.filter(m=>m.svg).length),'O‘quv chizmasi'],[String(B.reduce((n,c)=>n+progress(c)[1],0)),'Interaktiv topshiriq']]){let d=el('div');d.append(el('b','',n),el('span','caption',t));stats.append(d)}hero.append(stats);const notice=el('div','stage1-notice');notice.append(el('strong','','O‘rganishdan mustaqil qo‘llashgacha'),p('Avval tayyorlov darsi va atamalarni o‘qing. So‘ng nazariya, formula, izohli misollar va mashqlarni bajaring. Har bir qoidani yangi vaziyatda yozib ko‘ring. Javob kaliti bilan ishlash grammatikani to‘liq egallaganingizni yoki IELTS bandini avtomatik isbotlamaydi.'),el('div','actions'));notice.lastChild.append(btn('Tavsiya etilgan o‘rganish yo‘li',learningGuide,'primary'),btn('130 ta atamani ko‘rish',foundationGlossary));hero.append(notice);app.append(hero);let input=el('input','search');input.type='search';input.placeholder='Mavzu, formula yoki so\'zni qidiring...';input.value=query;input.setAttribute('aria-label','Mavzuni qidiring');app.append(input);let filters=el('div','filters'),count=p('','muted'),grid=el('div','grid');grid.dataset.grammarSkillGrid='writing';input.dataset.writingGrammarSearch='';let options={all:'All',...groups};let buttons=Object.keys(options).map(k=>{let b=btn(options[k],()=>{group=k;refresh()},k===group?'active':'');b.dataset.group=k;return b});filters.append(...buttons);app.append(filters,count,grid);function refresh(){buttons.forEach(b=>{b.classList.toggle('active',b.dataset.group===group);b.setAttribute('aria-pressed',String(b.dataset.group===group))});let list=B.filter(c=>(group==='all'||c.group===group)&&[c.title,c.description,...c.rules.flatMap(r=>[r.title,r.formula,r.rule,r.id,...(r.theory||[]).map(x=>x.text),...(r.moreExamples||[]).flatMap(x=>[x.en,x.uz,x.note])]),...c.aliases].join(' ').toLowerCase().includes(query.toLowerCase().trim()));count.textContent=list.length+' ta bob';grid.replaceChildren(...list.map(c=>{let card=el('article','card');card.dataset.chapter=c.id;card.dataset.grammarSkillUnit=c.id;let [done,total]=progress(c);let bar=el('div','progress');let span=el('span');span.style.width=(100*done/total)+'%';bar.append(span);card.append(el('div','eyebrow',groups[c.group]+' | '+c.id),title('h2',c.title),p(c.description,'muted'),p(c.rules.length+' qoida | '+total+' mashq','caption'),bar,p((done-(saved[c.id+'-write']?.status==='reviewed'?1:0))+'/'+(total-1)+' kalitga mos · Erkin yozuv: '+(saved[c.id+'-write']?.status==='reviewed'?'o‘zi tekshirgan':'hali tekshirilmagan'),'caption'),btn(done?'Continue':'Start',()=>onNavigate?onNavigate(c.id):open(c.id), 'primary'));return card}));if(!list.length)grid.append(p('Mos mavzu topilmadi.','muted'))}input.oninput=()=>{query=input.value;refresh()};refresh();let f=el('footer');f.append(p('v3 Final — 51 bob, 120 qoida, 6 342 asosiy topshiriq, 120 qo‘shimcha mustaqil qo‘llash vazifasi, 15 tayyorlov darsi va 24 ta Writing namunasi. Erkin yozuv mustaqil tekshiriladi; javob kalitiga kirmagan tabiiy variantlar bo‘lishi mumkin. Chizmalardagi qiymatlar o\'quv uchun shartli.'));app.append(f)}
function reveal(q,answer,ok,alternative=false){q.hidden=false;q.className='feedback '+(ok?'ok':'no');q.textContent=(ok?'To‘g‘ri.':alternative?'Javob kalitiga mos kelmadi. Boshqa tabiiy variant ham mumkin; ma’no va berilgan tuzilmani namuna bilan solishtiring.':'Javob kalitiga mos emas. Qayta urinib ko‘ring.')+'\nNamuna: '+answer}
function textQuestion(r,kind){
 const fix=kind==='fix',id=r.id+'-'+kind,model=fix?r.correct:r.answer;
 const card=el('div','question');card.dataset.exercise=id;card.append(el('div','eyebrow',r.title),p(fix?'Xatoni tuzating yoki ko‘rsatma bo‘yicha qayta yozing.':'Ma’nosini saqlab qayta yozing.','caption'),p(fix?r.err:r.rewrite,'q'));
 const field=el('textarea','answer');field.rows=2;field.placeholder='Javobingiz...';field.value=saved[id]?.value||'';field.setAttribute('aria-label','Javob');
 const fb=el('div','feedback');fb.hidden=true;fb.setAttribute('role','status');
 field.oninput=()=>{draft(id,field.value);fb.hidden=true;};
 if(fix&&r.fixAlternatives?.length)card.append(p('Tuzatilgan so‘z yoki ibora (agar bitta aniq tuzatish bo‘lsa) yoxud to‘liq gap qabul qilinadi.','caption'));
 const actions=el('div','actions');actions.append(btn('Tekshirish',()=>{if(!field.value.trim()){fb.hidden=false;fb.className='feedback no';fb.textContent='Avval javob kiriting.';return}const ok=legacyOK(r,kind,field.value);record(id,ok?'correct':'attempted',field.value);reveal(fb,model,ok,!fix);},'primary'),btn('Qayta ishlash',()=>{clearRecord(id);field.value='';fb.hidden=true;field.focus()}));
 card.append(field,actions,fb);if(['correct','attempted'].includes(saved[id]?.status))reveal(fb,model,legacyOK(r,kind,saved[id].value),!fix);return card;
}
function mcq(c){
 const id=c.id+'-q',q=c.quiz,card=el('div','question');let choice=saved[id]?.value||'';card.dataset.exercise=id;card.append(p(q.q,'q'));
 const fb=el('div','feedback');fb.hidden=true;fb.setAttribute('role','status');let opts=q.answers.slice(),n=Number(c.id.slice(1))%opts.length;opts=[...opts.slice(n),...opts.slice(0,n)];
 const bs=opts.map(a=>btn(a,()=>{choice=a;draft(id,choice);fb.hidden=true;draw()},'choice'));
 function draw(){bs.forEach(b=>{const active=b.textContent===choice;b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active))})}draw();
 card.append(...bs,btn('Tekshirish',()=>{if(!choice)return;let ok=choice===q.answer;record(id,ok?'correct':'attempted',choice);reveal(fb,q.answer,ok)},'primary'),btn('Qayta ishlash',()=>{choice='';clearRecord(id);fb.hidden=true;draw()}),fb);
 if(['correct','attempted'].includes(saved[id]?.status))reveal(fb,q.answer,choice===q.answer);return card;
}

function transferPractice(c){
 const section=el('section','transfer-practice');section.dataset.transferChapter=c.id;
 section.append(title('h2','Mustaqil qo‘llash — har bir qoida'),p('Yangi vaziyatda qoidani mustaqil ishlating. Avval javob yozing, so‘ng namuna va tekshiruv mezonini oching. Bu o‘zini tekshirish, IELTS bandi yoki avtomatik grammatika bahosi emas.','muted'));
 for(const r of c.rules){const t=r.transfer,card=el('article','question transfer-card');card.dataset.transferRule=r.id;card.append(title('h3',r.title),p(t.task,'q'));
  const field=el('textarea','answer');field.rows=4;field.placeholder='Inglizcha javobingizni yozing…';field.setAttribute('aria-label',r.title+' — mustaqil javob');const key=KEY+':transfer:v1:'+r.id;try{field.value=localStorage.getItem(key)||''}catch{};
  const status=p('','caption');status.setAttribute('role','status');field.oninput=()=>{try{localStorage.setItem(key,field.value);status.textContent='Qoralama saqlandi.'}catch{status.textContent='Saqlash ishlamayapti; javob shu oynada qoladi.'}};
  const review=el('div','transfer-review');review.hidden=true;review.append(title('h4','Namunaviy javob'),p(t.model,'model'),title('h4','O‘zingizni tekshirish mezoni'),p(t.criteria),p('Namuna yagona to‘g‘ri javob emas. Mazmun, maqsadli tuzilma va grammatik aniqlikni solishtiring.','caption'));
  const show=btn('Namuna va mezonni ochish',()=>{review.hidden=!review.hidden;show.setAttribute('aria-expanded',String(!review.hidden));show.textContent=review.hidden?'Namuna va mezonni ochish':'Namunani yashirish'},'primary');show.setAttribute('aria-expanded','false');
  card.append(field,show,status,review);section.append(card);
 }return section;
}

function writing(c){
 const id=c.id+'-write',card=el('div','question');card.dataset.exercise=id;card.append(title('h3','Mustaqil Writing'),p(c.prompt,'q'));
 const limits=writingLimits(c);card.append(p('Ushbu qisqa grammatika mashqi uchun '+(limits.max===null?'kamida '+limits.min:limits.min+'–'+limits.max)+' so‘z yozing. Bu to‘liq IELTS inshosi uchun so‘z me’yori emas.','caption'));
 const ta=el('textarea','answer');ta.rows=7;ta.placeholder='Write your answer in English...';ta.value=saved[id]?.value||'';ta.setAttribute('aria-label','Mustaqil yozma javob');
 const counter=p('','caption'),model=el('div','model',c.model);model.hidden=true;let cl=el('div','checklist');const checks=['Vazifa to‘liq bajarildi.','Maqsadli grammatik tuzilma to‘g‘ri ishlatildi.','Mazmun, zamon va mantiq mos.'];
 const cb=checks.map((s,j)=>{const l=el('label'),i=el('input');i.type='checkbox';i.checked=!!saved[id]?.checks?.[j];l.append(i,document.createTextNode(s));cl.append(l);return i});
 const done=p('','caption');done.setAttribute('role','status');const values=()=>cb.map(b=>b.checked);
 function showCount(){counter.textContent=wordCount(ta.value)+' words';counter.classList.toggle('writing-short',!writingValid(c,ta.value));}
 function changed(){cb.forEach(b=>b.checked=false);draft(id,ta.value,{checks:values()});showCount();done.textContent='Tahrirlandi. Mustaqil tekshiruvni qayta bajaring.';}
 ta.oninput=changed;cb.forEach(b=>b.onchange=()=>{draft(id,ta.value,{checks:values()});done.textContent=''});showCount();
 if(saved[id]?.status==='reviewed')done.textContent='Mustaqil tekshiruv yakunlangan (IELTS band emas).';
 const show=btn('Namunani ko‘rish',()=>{model.hidden=!model.hidden;show.setAttribute('aria-expanded',String(!model.hidden))});show.setAttribute('aria-expanded','false');
 const check=btn('Mustaqil tekshiruvni yakunlash',()=>{if(!writingValid(c,ta.value)){done.textContent='So‘z soni va turli so‘zlardan iborat yozma javob talabiga rioya qiling.';return}if(!cb.every(b=>b.checked)){done.textContent='Avval barcha mezonlarni mustaqil tekshiring.';return}record(id,'reviewed',ta.value,{checks:values()});done.textContent='Mustaqil tekshiruv yakunlandi. IELTS band avtomatik qo‘yilmadi.';},'primary');
 const retry=btn('Qayta ishlash',()=>{clearRecord(id);ta.value='';cb.forEach(b=>b.checked=false);done.textContent='';showCount();ta.focus()});
 card.append(ta,counter,show,model,cl,check,retry,done,p('Bu erkin yozuv. So‘z soni va checklist matn sifatini avtomatik tasdiqlamaydi. Namuna yagona to‘g‘ri javob emas.','caption'));return card;
}
const PRACTICE_TYPES={mcq:'Multiple Choice',judge:'True / False',match:'Matching',bank:'Word Bank',fix:'Error Correction',order:'Sentence Ordering',gap:'Gap Filling',transform:'Sentence Transformation'};
const PRACTICE_HELP={mcq:'Mazmun va qoidaga mos bitta variantni tanlang.',judge:'Gap berilgan vaziyatga va qoidaga mosligini belgilang.',match:'Berilgan mazmunni eng aniq ifodalagan variantni tanlang.',bank:'Variantni bosing, sudrab tashlang yoki javobni o‘zingiz yozing.',fix:'Tuzatilgan so‘z yoki iborani, yoxud to‘liq gapni yozing.',order:'So‘z va ibora bo‘laklarini to‘g‘ri tartibda joylashtiring.',gap:'Bo‘sh joy uchun javobni yoki to‘liq gapni yozing.',transform:'Berilgan gap yoki mazmunni ko‘rsatmadagi tuzilma yordamida qayta yozing.'};
function writingFeedback(t,r,ok){
 const objective=['mcq','judge','match'].includes(t.kind);
 const verdict=ok?'Javob kalitiga mos.':objective?'Tanlangan variant berilgan javob kalitiga mos emas.':'Javob kalitiga mos kelmadi. Boshqa grammatik jihatdan to‘g‘ri variant ham bo‘lishi mumkin.';
 const model=t.kind==='judge'?t.answer+' — '+t.model:t.model;
 const next=t.kind==='match'?'Asl ma’no, vaqt, miqdor va shart o‘zgarmaganini tekshiring.':t.kind==='judge'?'Berilgan gapni ko‘rsatma va vaziyat bilan solishtiring.':t.kind==='order'?'Ega, fe’l va qolgan bo‘laklarning tartibini solishtiring.':['gap','bank','fix'].includes(t.kind)?'Bo‘sh joy yoki tuzatiladigan qismning vazifasini namuna bilan solishtiring.':'Ma’no saqlanganini va maqsadli konstruksiya to‘g‘ri ishlatilganini tekshiring.';
 return [verdict,'Namuna: '+model,t.explanation?'Mashqqa oid izoh: '+t.explanation:'Mashq talabi: '+t.hint,'Qoida qanday ishlaydi: '+r.formulaGuide.parts,'Ehtiyot bo‘ling: '+r.formulaGuide.warning,'Keyingi qadam: '+next].join('\n\n');
}
function practiceCard(t,r,onChange){
 const card=el('article','question practice-question');card.dataset.exercise=t.id;card.dataset.practiceType=t.kind;
 const titleLine=el('div','eyebrow',r.title+' · '+PRACTICE_TYPES[t.kind]);card.append(titleLine);
 const promptLines=new Set(String(t.prompt).split('\n').map(x=>x.trim()).filter(Boolean));const contextLines=[...new Set(String(t.context||'').split('\n').map(x=>x.trim()).filter(Boolean))].filter(line=>!promptLines.has(line));if(contextLines.length)card.append(p(contextLines.join('\n'),'practice-context'));
 if(t.rule==='wr-087')card.append(p('Ushbu vazifada rasmiy yozma uslub talab qilinadi.','caption'));
 if(t.rule==='wr-084'||t.rule==='wr-086')card.append(p('Bu mashqda gap chegarasi va tinish belgisi baholanishi mumkin.','caption'));
 card.append(p(t.prompt,'q'));
 if(t.instruction&&!promptLines.has(t.instruction.trim()))card.append(p(t.instruction,'practice-instruction'));else if(!t.instruction&&t.kind==='transform')card.append(p(t.hint,'practice-instruction'));
 const feedback=el('div','feedback');feedback.hidden=true;feedback.setAttribute('role','status');
 const controls=el('div','actions');const fieldKinds=['bank','gap','fix','transform'];let value=saved[t.id]?.value||'',field=null,selected=validSelection(t,saved[t.id]?.indices,value)?saved[t.id].indices.slice():[],setValue=null,resetVisual=()=>{};
 function changed(v,indices=null){value=v;draft(t.id,value,indices===null?{}:{indices:indices.slice()});feedback.hidden=true;onChange();}
 function setFeedback(ok){feedback.hidden=false;feedback.className='feedback '+(ok?'ok':'no');feedback.textContent=writingFeedback(t,r,ok);}
 if(['mcq','judge','match'].includes(t.kind)){
  const options=el('div','practice-choices');let buttons=t.options.map(option=>{let b=btn(option,()=>{changed(option);buttons.forEach(x=>{const active=x.textContent===option;x.classList.toggle('selected',active);x.setAttribute('aria-pressed',String(active));});},'choice');b.setAttribute('aria-pressed',String(value===option));b.classList.toggle('selected',value===option);return b;});options.append(...buttons);card.append(options);resetVisual=()=>buttons.forEach(b=>{b.classList.remove('selected');b.setAttribute('aria-pressed','false')});
 }else if(fieldKinds.includes(t.kind)){
  field=el(t.kind==='bank'||t.kind==='gap'?'input':'textarea','answer');if(field.tagName==='INPUT')field.type='text';else field.rows=3;
  field.placeholder='Javobingiz…';field.value=value;field.setAttribute('aria-label','Javob');field.oninput=()=>changed(field.value);setValue=v=>{field.value=v;changed(v);field.focus()};
  if(t.kind==='bank'){
   const bank=el('div','practice-bank');bank.setAttribute('aria-label','Word Bank variantlari');
   for(const option of t.options){const b=btn(option,()=>setValue(option),'bank-chip');b.draggable=true;b.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',option);e.dataTransfer.effectAllowed='copy'});bank.append(b)}
   field.addEventListener('dragover',e=>{e.preventDefault();field.classList.add('drop-active')});field.addEventListener('dragleave',()=>field.classList.remove('drop-active'));field.addEventListener('drop',e=>{e.preventDefault();field.classList.remove('drop-active');setValue(e.dataTransfer.getData('text/plain'))});card.append(bank,p('Variantni bosish, drag and drop yoki klaviaturada yozish mumkin.','caption'));
  }
  if(t.kind==='bank'||t.kind==='gap')card.append(p('Missing word/phrase yoki to‘liq gap qabul qilinadi. ∅ = artikl ishlatilmaydi.','caption'));
  if(t.kind==='fix')card.append(p('Faqat tuzatilgan qism yoki to‘liq tuzatilgan gap qabul qilinadi.','caption'));
  card.append(field);resetVisual=()=>{field.value='';field.focus()};
 }else if(t.kind==='order'){
  const available=el('div','practice-bank'),placed=el('div','order-placed');placed.setAttribute('aria-label','Tuzilgan gap');
  const typed=el('textarea','answer');typed.rows=2;typed.placeholder='Yoki gapni to‘liq yozing…';typed.value=value;typed.setAttribute('aria-label','To‘liq gap');typed.oninput=()=>{selected=[];draw();changed(typed.value,[])};
  const draw=()=>{available.replaceChildren();placed.replaceChildren();t.options.forEach((word,i)=>{const b=btn(word,()=>{selected.push(i);draw();typed.value=selected.map(j=>t.options[j]).join(' ');changed(typed.value,selected)},'bank-chip');b.disabled=selected.includes(i);available.append(b)});selected.forEach((i,j)=>placed.append(btn(t.options[i],()=>{selected.splice(j,1);draw();typed.value=selected.map(k=>t.options[k]).join(' ');changed(typed.value,selected)},'bank-chip selected')));if(!selected.length)placed.append(p('Bo‘laklarni shu yerga joylashtiring.','caption'))};
  draw();card.append(available,placed,typed);resetVisual=()=>{selected=[];typed.value='';draw()};
 }
 const check=btn('Tekshirish',()=>{if(!String(value).trim()){feedback.hidden=false;feedback.className='feedback no';feedback.textContent='Avval javob kiriting.';return}const ok=practiceOK(t,value);record(t.id,ok?'correct':'attempted',value,t.kind==='order'?{indices:selected.slice()}:{});setFeedback(ok);onChange();},'primary');
 const retry=btn('Qayta ishlash',()=>{clearRecord(t.id);value='';resetVisual();feedback.hidden=true;onChange()});
 const hint=btn('Maslahat',()=>{hintText.hidden=!hintText.hidden});const hintText=p(t.hint,'practice-instruction');hintText.hidden=true;
 controls.append(check,retry);if(t.kind!=='transform')controls.append(hint);card.append(controls,hintText,feedback);if(['correct','attempted'].includes(saved[t.id]?.status))setFeedback(practiceOK(t,value));return card;
}
function practiceBank(c,stage){
 const host=el('section','practice-bank-section');const rules=c.rules.filter(r=>r.practice?.some(t=>t.stage===stage));if(!rules.length)return host;
 host.append(title('h2','Kengaytirilgan mashqlar banki'),p('Qoidani va mashq turini tanlang. Har bir blok mustaqil tekshiriladi; bajarilgan javoblar saqlanadi.','muted'));
 const chooser=el('div','practice-controls'),ruleLabel=el('label','caption','Grammatik qoida'),ruleSelect=el('select','practice-select');ruleSelect.setAttribute('aria-label','Grammatik qoida');rules.forEach(r=>{const opt=el('option','',r.title);opt.value=r.id;ruleSelect.append(opt)});if(focusedRule&&rules.some(r=>r.id===focusedRule))ruleSelect.value=focusedRule;ruleLabel.append(ruleSelect);const typeLabel=el('label','caption','Mashq turi'),typeSelect=el('select','practice-select');typeSelect.setAttribute('aria-label','Mashq turi');typeLabel.append(typeSelect);chooser.append(ruleLabel,typeLabel);const status=p('','caption');status.setAttribute('role','status');const panel=el('div','practice-items');host.append(chooser,status,panel);
 const proof=p('','caption');proof.setAttribute('role','status');proof.dataset.writingPlanProof='';const verifyButton=btn('Rejadagi darsni tasdiqlash',()=>void verify(true),'primary');verifyButton.dataset.writingPlanVerify='';verifyButton.disabled=true;let verifying=false,lastSignature='';if(stage===1&&onVerify)host.append(verifyButton,proof);
 function submitted(){const r=rules.find(x=>x.id===ruleSelect.value)||rules[0];const blocks=['mcq','judge','match'].map(k=>r.practice.filter(t=>t.stage===1&&t.kind===k));if(blocks.some(block=>!block.length||block.some(t=>!checkedThisVisit.has(t.id)||!['correct','attempted'].includes(saved[t.id]?.status)||!saved[t.id]?.value)))return null;return {id:r.id,answers:blocks.map(block=>block.map(t=>saved[t.id].value))};}
 async function verify(force=false){if(stage!==1||!onVerify||signal?.aborted||verifying)return;const data=submitted();verifyButton.disabled=!data;if(!data)return;const signature=JSON.stringify(data);if(!force&&signature===lastSignature)return;lastSignature=signature;verifying=true;verifyButton.disabled=true;proof.textContent='Javoblar serverda tekshirilmoqda…';try{const message=await onVerify(data.id,data.answers);if(!signal?.aborted)proof.textContent=message||'';}catch{if(!signal?.aborted)proof.textContent='Reja natijasi tasdiqlanmadi. Qayta urinib ko‘ring.';}finally{verifying=false;verifyButton.disabled=!submitted();}}
 function syncProof(){if(stage===1&&onVerify){verifyButton.disabled=verifying||!submitted();if(!verifying&&submitted())void verify();}}
 function render(){const r=rules.find(x=>x.id===ruleSelect.value)||rules[0];const types=[...new Set(r.practice.filter(t=>t.stage===stage).map(t=>t.kind))];const oldType=typeSelect.value;typeSelect.replaceChildren(...types.map(k=>{const opt=el('option','',PRACTICE_TYPES[k]);opt.value=k;return opt}));if(types.includes(oldType))typeSelect.value=oldType;const items=r.practice.filter(t=>t.stage===stage&&t.kind===typeSelect.value);const stageItems=c.rules.flatMap(x=>x.practice||[]).filter(t=>t.stage===stage);function update(){const score=list=>({correct:list.filter(t=>saved[t.id]?.status==='correct').length,attempted:list.filter(t=>saved[t.id]?.status==='attempted').length,draft:list.filter(t=>saved[t.id]?.status==='draft').length});const a=score(items),b=score(stageItems);status.textContent='Blok: '+a.correct+'/'+items.length+' to‘g‘ri · '+a.attempted+' qayta ishlash kerak · '+a.draft+' qoralama | Bosqich: '+b.correct+'/'+stageItems.length+' to‘g‘ri';syncProof();}const reference=el('details','practice-reference');reference.append(el('summary','','Qoida va formulani qayta ko‘rish'),renderFormulaGuide(r));panel.replaceChildren(p(PRACTICE_HELP[typeSelect.value]||'','practice-instruction'),reference,...items.map(t=>practiceCard(t,r,update)));update()}
 ruleSelect.onchange=render;typeSelect.onchange=render;render();return host;
}


const FULL_MODELS=models;
function fullModelTable(tb){const wrap=el('div','full-model-table-wrap'),table=el('table','full-model-table');wrap.tabIndex=0;wrap.setAttribute('aria-label','Writing ma’lumotlari');let head=el('thead'),hr=el('tr');tb.headers.forEach(s=>{let th=el('th','',String(s));th.scope='col';hr.append(th)});head.append(hr);table.append(head);let body=el('tbody');for(const row of tb.rows){let tr=el('tr');row.forEach((v,i)=>{let cell=el(i===0?'th':'td','',String(v));if(i===0)cell.scope='row';tr.append(cell)});body.append(tr)}table.append(body);wrap.append(table);return wrap;}
function fullWritingModels(c){const host=el('section','full-writing-models');host.dataset.fullWritingModels=c.id;host.append(title('h2','To‘liq IELTS Writing namunalari'),p('Quyidagilar mustaqil, to‘liq javob namunalari. Savol va manba ma’lumotlari bobning qisqa Writing mashqidan alohida. Academic ma’lumotlar o‘quv uchun shartli.','muted'));for(const m of FULL_MODELS.filter(x=>x.chapters.includes(c.id))){let card=el('article','question full-model');card.dataset.fullModel=m.id;card.append(el('div','eyebrow',groups[m.group]+' · '+m.id),title('h3',m.title),p(m.prompt,'q'),p('Talab: kamida '+m.minimum+' so‘z. Namuna '+m.bodyWords+' so‘z'+(m.group==='general'?' (xatning asosiy matni)':'')+'.','caption'));if(m.svg){let fig=el('figure','rule-visual'),scroll=el('div','visual-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label',m.title);scroll.innerHTML=m.svg;fig.append(scroll,p('O‘quv chizmasi; ma’lumotlar shartli. Kichik ekranda yon tomonga suring.','visual-hint'));card.append(fig)}for(const tb of m.tables)card.append(fullModelTable(tb));let details=el('details','full-model-details');details.append(el('summary','','To‘liq namunaviy javobni ko‘rish'),el('div','model full-model-text',m.model),title('h4','Nima uchun bu tuzilmalar ishlatilgan?'));let list=el('ul','full-model-notes');for(const n of m.notes)list.append(el('li','',n));details.append(list,p('Bu o‘quv namunasi. Rasmiy IELTS bandi berilmaydi. Boshqa tabiiy va to‘g‘ri yozilgan javoblar ham mumkin.','caption'));card.append(details);host.append(card)}return host}


/* Stage 7: rule-specific explanation, not a universal memorised template. */
function renderFormulaGuide(r){
 const box=el('section','academic-formula formula-guide');box.dataset.formulaRule=r.id;
 const label=title('h4','Formula: qanday tuziladi?');
 box.append(label,p('Avval ma’noni tushuning. Keyin kerakli shaklni tanlang.','formula-intro'),el('div','formula',r.formula));
 const legend=[];const f=r.formula;
 if(/\bS[12]?\b/.test(f))legend.push('S — ega (kim/nima); S1 va S2 — birinchi va ikkinchi gap egasi.');
 if(/\bV1\b/.test(f))legend.push('V1 — fe’lning asosiy shakli: go, write, work.');
 if(/\bV2\b/.test(f))legend.push('V2 — o‘tgan zamon shakli: went, wrote, worked.');
 if(/\bV3\b/.test(f))legend.push('V3 — fe’lning uchinchi shakli: gone, written, worked.');
 if(/V-ing/.test(f))legend.push('V-ing — fe’lning -ing shakli: going, writing, working.');
 if(f.includes('['))legend.push('[ ] — shu joyga o‘zingizga kerakli so‘z yoki gap bo‘lagini qo‘ying.');
 if(f.includes('+'))legend.push('+ — qismlarni ko‘rsatilgan tartibda bog‘lang; belgining o‘zini yozmang.');
 if(f.includes('/')||f.includes(' OR ')||f.includes(' | '))legend.push('/, OR yoki | — ma’noga mos muqobil shaklni tanlang.');
 if(f.includes('→'))legend.push('→ — bir shakldan boshqasiga o‘tish yoki amallar ketma-ketligi.');
 if(legend.length){const keys=el('div','formula-keys');keys.append(title('h5','Belgilarni o‘qish'));const list=el('ul');for(const item of legend)list.append(el('li','',item));keys.append(list);box.append(keys)}
 const guide=r.formulaGuide;
 if(guide){for(const [key,heading,cls] of [['parts','1. Har bir qismning vazifasi','formula-parts'],['assembly','2. Gapni yig‘amiz','formula-assembly'],['warning','3. Adashmang: farq va xatolar','formula-warning']]){const part=el('div','formula-step '+cls);part.append(title('h5',heading),p(guide[key]));box.append(part)}}
 return box;
}


/* Stage 8: each original example has its own contextual analysis. */
function renderAnalyzedExample(r,index){
 const item=index===0?r:r.moreExamples[index-1];
 const box=el('article','example example-analyzed');box.dataset.exampleRule=r.id;box.dataset.exampleIndex=String(index+1);
 box.append(el('div','example-kicker','MISOL '+(index+1)+' / 5'));
 const english=p(item.en,'example-english');english.lang='en';
 box.append(english);
 const translation=el('div','example-translation');translation.append(title('h5','O‘zbekcha tarjima'),p(item.uz));
 box.append(translation);
 const analysis=el('div','example-analysis');analysis.append(title('h5','Nega aynan shu shakl ishlatilgan?'),p(r.exampleAnalysis[index]));
 box.append(analysis);
 // Retain chart-specific source hints without repeating obsolete short explanations.
 if(index>0&&/\bA\d{2}\b/.test(item.note||'')){
  const hint=el('div','example-chart-note');hint.append(title('h5','Chizmaga oid eslatma'),p(item.note));box.append(hint);
 }
 return box;
}

const RELATED={"wr-078": ["wr-083", "Bu qoida miqdor bildiruvchi so‘zlar va ma’no farqiga qaratilgan. Ega-kesimning the number of / a number of farqi alohida darsda chuqurlashtiriladi."], "wr-083": ["wr-078", "Bu darsning markazi — sonning o‘zi va guruh a’zolari orasidagi ega-kesim farqi. Many/much, few/little va miqdor tanlovi Quantifiers darsida."], "wr-071": ["wr-119", "Bu yerda oddiy taqqoslash va ikki o‘zgaruvchili taqqoslashni ajrating. Keyingi dars correlative comparatives ni chuqurlashtiradi."], "wr-119": ["wr-071", "Bu dars ikki o‘zgaruvchining birga o‘zgarishini ifodalashga ixtisoslashadi. Oddiy more ... than taqqoslashini avvalgi darsdan ko‘ring."], "wr-065": ["wr-102", "Bu dars participle clause turlarining umumiy poydevori. Having + V3 bilan oldin tugagan harakat alohida darsda chuqurlashtiriladi."], "wr-102": ["wr-065", "Bu dars faqat perfect participle: oldin tugagan harakat va bir xil ega. Boshqa participle shakllari umumiy darsda."], "wr-068": ["wr-095", "Bu dars inversionning umumiy tamoyili; rarely/seldom bilan yordamchi fe’l tanlash maxsus darsda."], "wr-095": ["wr-068", "Bu dars rarely/seldom bilan negative adverbial inversionga ixtisoslashadi; umumiy inversion darsini avval ko‘rish mumkin."], "wr-069": ["wr-109", "Bu dars cleft gaplarning umumiy maqsadi. It-cleft orqali bitta bo‘lakni ajratish maxsus darsda."], "wr-109": ["wr-069", "Bu dars it-cleftning bitta elementga urg‘u berish vazifasiga qaratilgan. Cleftning umumiy tushunchasi oldingi darsda."], "wr-067": ["wr-120", "Bu dars fe’l/sifatni otga aylantirish asoslari; sabab-natijani ot birikmalari bilan ifodalash alohida darsda."], "wr-120": ["wr-067", "Bu dars nominalisation yordamida sababdan natijaga aniq yo‘nalishni qurishga qaratilgan; ot yasash asoslari alohida darsda."]};
function relatedNote(r){const data=RELATED[r.id];if(!data)return null;const box=el("div","related-note");box.append(p(data[1]),btn("Bog‘liq darsni ochish",()=>open(data[0])));return box;}
function open(id,tab=0){let c=B.find(c=>c.id===id||c.rules.some(r=>r.id===id)||c.aliases.includes(id));if(!c){home();return}current=c.id;focusedRule=c.rules.some(r=>r.id===id)?id:null;stage=tab;app.replaceChildren();let d=el('section','detail');d.append(btn('← Kitob',home,'back'),el('div','eyebrow',groups[c.group]+' | '+c.id),title('h1',c.title),p(c.description,'muted'));let fig=el('div','figure');fig.innerHTML=c.svg;d.append(fig,p('Bobning mustaqil Writing topshirig‘i uchun o‘quv chizmasi; raqamlar shartli.','caption'));let tabs=el('div','tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Writing o‘rganish bosqichlari');if(focusedRule){const assigned=c.rules.find(r=>r.id===focusedRule);if(assigned)d.append(p('Rejadagi qoida: '+assigned.title,'writing-assignment-focus'));}const labels=['Qoida va misollar','1. Tushunish','2. Mustahkamlash','3. Qo\'llash','4. Erkin Writing'];let panel=el('div','writing-stage-panel');panel.dataset.writingStagePanel='';function display(i){stage=i;panel.dataset.stage=String(i);tabs.querySelectorAll('button').forEach((b,j)=>{b.classList.toggle('active',i===j);b.setAttribute('aria-pressed',String(i===j))});panel.replaceChildren();if(i===0){for(const r of c.rules){let sec=el('article','rule');sec.dataset.ruleId=r.id;if(focusedRule===r.id){sec.dataset.learningTarget='';sec.dataset.writingRuleTarget='true';}sec.append(title('h3',r.title),ruleRoute(r),foundationFor(r));const cross=relatedNote(r);if(cross)sec.append(cross);const revised=c.group==='academic'||c.group==='general'||c.group==='task2';if(!revised)sec.append(el('div','formula',r.formula));if(r.theory){let theory=el('div','theory-sections'+(revised?' revised-theory':''));if(revised)theory.dataset.theoryRevision=c.group==='task2'?(Number(r.id.slice(3))>=94?'6':'5'):c.group==='general'?'4':'3';for(const [idx,t] of r.theory.entries()){let part=el('section','theory-part');part.append(title('h4',t.label));if(revised){for(const paragraph of t.text.split(/\n\n+/))part.append(p(paragraph));}else part.append(p(t.text));theory.append(part);if(revised&&idx===0){theory.append(renderFormulaGuide(r))}}sec.append(theory,title('h4','Misollar'));}else{sec.append(p(r.rule))}sec.append(renderAnalyzedExample(r,0));if(r.visual){let visual=el('figure','rule-visual'),scroll=el('div','visual-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label',r.title+' — vizual tushuntirish');scroll.innerHTML=r.visual.svg;visual.append(scroll,p('Kichik ekranda chizmani yon tomonga surishingiz mumkin.','visual-hint'),el('figcaption','',r.visual.caption));sec.append(visual)}if(r.moreExamples){for(let j=0;j<r.moreExamples.length;j++)sec.append(renderAnalyzedExample(r,j+1));sec.append(p('Misollardagi sonlar va vaziyatlar o‘quv uchun shartli, alohida chizmaga havola berilgan holatlar bundan mustasno.','caption'))}panel.append(sec)}panel.append(btn('Mashqlarni boshlash',()=>display(1),'primary'))}if(i>0&&i<4){panel.append(practiceBank(c,i));let review=el('details','practice-original');review.append(el('summary','','Avvalgi mashqlar'));if(i===1)review.append(mcq(c));if(i===2)review.append(...c.rules.map(r=>textQuestion(r,'fix')));if(i===3)review.append(...c.rules.map(r=>textQuestion(r,'rewrite')));panel.append(review);}if(i===4)panel.append(transferPractice(c),writing(c),fullWritingModels(c));if(i>0&&i<4)panel.append(btn('Keyingi bosqich',()=>display(i+1),'primary'))}labels.forEach((label,i)=>tabs.append(btn(label,()=>display(i))));d.append(tabs,panel,p('Eski dars IDlari: '+c.rules.map(r=>r.id).join(', ')+(c.aliases.length?' | Birlashtirilgan eski IDlar: '+c.aliases.join(', '):''),'source-list'));let idx=B.indexOf(c);let nav=el('div','actions');if(idx>0)nav.append(btn('Oldingi bob',()=>open(B[idx-1].id)));if(idx<B.length-1)nav.append(btn('Keyingi bob',()=>open(B[idx+1].id),'primary'));d.append(nav);app.append(d);display(tab);root.host?.scrollIntoView?.({block:'start'});if(focusedRule&&tab===0){const target=d.querySelector('[data-learning-target]');if(target)target.scrollIntoView?.({block:'start'})}}
loadSaved();
root.getElementById('backup-export').onclick=()=>{const blob=new Blob([JSON.stringify(backupData(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download='Grammar-for-Writing-progress.json';surface.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const backupInput=root.getElementById('backup-input');root.getElementById('backup-import').onclick=()=>backupInput.click();
backupInput.onchange=async()=>{try{const f=backupInput.files[0];if(!f)return;if(f.size>20*1024*1024)throw Error('Zaxira fayli juda katta.');const raw=JSON.parse(await f.text());if(Object.keys(saved).length&&!confirm('Zaxira nusxasi ushbu oynadagi joriy javoblarni almashtiradi. Davom etasizmi?'))return;const n=importBackup(raw);root.getElementById('backup-feedback').textContent=n+' ta javob tiklandi.';}catch(e){root.getElementById('backup-feedback').textContent='Zaxira tiklanmadi: '+(e.message||'Noto‘g‘ri format');}finally{backupInput.value=''}};
root.getElementById('home').onclick=home;root.getElementById('learning-guide').onclick=learningGuide;root.getElementById('foundation-glossary').onclick=foundationGlossary;let theme='dark';try{theme=localStorage.getItem(KEY+':theme')||initialTheme||'dark'}catch{}function setTheme(){surface.classList.toggle('light',theme==='light');try{localStorage.setItem(KEY+':theme',theme)}catch{}}setTheme();root.getElementById('theme').onclick=()=>{theme=theme==='light'?'dark':'light';setTheme()};initialRule?open(initialRule):home();

}
