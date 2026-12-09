/** Revised Writing book: chapter-local original exercise engine, with server proof handoff. */
export function mountWritingChapter(root,{chapter,models,storageKey,initialRule=null,onBack,onVerify,signal}){
 const B=[chapter],groups={academic:'Academic Task 1',general:'General Task 1',task2:'Task 2'};
 let current=null,stage=0;const KEY=storageKey,checkedThisVisit=new Set();
 const storageBanner=document.createElement('p');storageBanner.className='caption';storageBanner.setAttribute('role','status');
 const app=document.createElement('div');app.className='wrap writing-book';root.append(storageBanner,app);
 // Render authored SVG as an isolated image, not executable document markup.
 function svgImage(markup,alt){const img=document.createElement('img');img.alt=alt;img.src='data:image/svg+xml,'+encodeURIComponent(markup);return img;}
let saved=Object.create(null), storageAvailable=true;
const LEGACY_ALT=Object.create(null);
// The key is stable across the revised offline editions. Validate imported or older records
// against the current curriculum before counting any previous answer as correct.
function storageStatus(ok,detail=''){
 storageAvailable=ok;
 storageBanner.textContent=ok?(detail||'Progress ushbu brauzerda saqlanadi.'): 'Mahalliy saqlash ishlamayapti. Javoblar shu oynada qoladi; zaxira nusxasini saqlang.'+(detail?' '+detail:'');
 storageBanner.classList.toggle('storage-warning',!ok);
}
function store(){try{localStorage.setItem(KEY,JSON.stringify(saved));storageStatus(true);return true}catch{storageStatus(false);return false}}
function record(id,status,value,extra={}){saved[id]={status,value:String(value??''),...extra};if(status==='correct'||status==='attempted')checkedThisVisit.add(id);else checkedThisVisit.delete(id);return store()}
function clearRecord(id){delete saved[id];checkedThisVisit.delete(id);return store()}
function draft(id,value,extra={}){
 value=String(value??'');const old=saved[id];
 if(old?.value===value&&Object.keys(extra).every(k=>JSON.stringify(old[k])===JSON.stringify(extra[k])))return;
 if(!value.trim()&&!Object.keys(extra).length){clearRecord(id);return}
 record(id,'draft',value,extra);
}
function el(tag,cls='',text=''){let n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n}
function btn(text,fn,cls=''){let n=el('button',cls,text);n.type='button';n.onclick=fn;return n}
function p(text,cls=''){return el('p',cls,text)}function title(t,s){return el(t,'',s)}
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
function loadSaved(){try{saved=validateSaved(JSON.parse(localStorage.getItem(KEY)||'{}'));store()}catch{storageStatus(false,'Avvalgi saqlangan ma’lumot o‘qilmadi.');saved=Object.create(null)}}
function home(){onBack?.();}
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
function practiceCard(t,r,onChange){
 const card=el('article','question practice-question');card.dataset.exercise=t.id;card.dataset.practiceType=t.kind;
 const titleLine=el('div','eyebrow',r.title+' · '+PRACTICE_TYPES[t.kind]);card.append(titleLine);
 if(t.context)card.append(p(t.context,'practice-context'));
 if(t.rule==='wr-087')card.append(p('Ushbu vazifada rasmiy yozma uslub talab qilinadi.','caption'));
 if(t.rule==='wr-084'||t.rule==='wr-086')card.append(p('Bu mashqda gap chegarasi va tinish belgisi baholanishi mumkin.','caption'));
 card.append(p(t.prompt,'q'));
 if(t.instruction)card.append(p(t.instruction,'practice-instruction'));else if(t.kind==='transform')card.append(p(t.hint,'practice-instruction'));
 const feedback=el('div','feedback');feedback.hidden=true;feedback.setAttribute('role','status');
 const controls=el('div','actions');const fieldKinds=['bank','gap','fix','transform'];let value=saved[t.id]?.value||'',field=null,selected=validSelection(t,saved[t.id]?.indices,value)?saved[t.id].indices.slice():[],setValue=null,resetVisual=()=>{};
 function changed(v,indices=null){value=v;draft(t.id,value,indices===null?{}:{indices:indices.slice()});feedback.hidden=true;onChange();}
 function setFeedback(ok){feedback.hidden=false;feedback.className='feedback '+(ok?'ok':'no');feedback.textContent=(ok?'To‘g‘ri.':(t.kind==='transform'?'Javob kalitiga mos kelmadi. Boshqa tabiiy variant ham mumkin; tuzilma va ma’noni namuna bilan solishtiring.':'Javob kalitiga mos emas. Qayta urinib ko‘ring.'))+'\nTo‘g‘ri namuna: '+(t.kind==='judge'?t.answer+' — '+t.model:t.model)+'\nIzoh: '+t.hint;}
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
 const chooser=el('div','practice-controls'),ruleLabel=el('label','caption','Grammatik qoida'),ruleSelect=el('select','practice-select');ruleSelect.setAttribute('aria-label','Grammatik qoida');rules.forEach(r=>{const opt=el('option','',r.title);opt.value=r.id;ruleSelect.append(opt)});if(rules.some(r=>r.id===initialRule))ruleSelect.value=initialRule;ruleLabel.append(ruleSelect);const typeLabel=el('label','caption','Mashq turi'),typeSelect=el('select','practice-select');typeSelect.setAttribute('aria-label','Mashq turi');typeLabel.append(typeSelect);chooser.append(ruleLabel,typeLabel);const status=p('','caption');status.setAttribute('role','status');const panel=el('div','practice-items');host.append(chooser,status,panel);const proof=p('','caption');proof.setAttribute('role','status');proof.dataset.writingPlanProof='';const verifyButton=btn('Rejadagi darsni tasdiqlash',()=>void verify(true),'primary');verifyButton.dataset.writingPlanVerify='';let verifying=false;let lastSignature='';if(stage===1&&onVerify){verifyButton.disabled=true;host.append(verifyButton,proof);}
 function submitted(){const r=rules.find(x=>x.id===ruleSelect.value)||rules[0];const blocks=['mcq','judge','match'].map(k=>r.practice.filter(t=>t.stage===1&&t.kind===k));if(blocks.some(block=>!block.length||block.some(t=>!checkedThisVisit.has(t.id)||!['correct','attempted'].includes(saved[t.id]?.status)||!saved[t.id]?.value)))return null;return {id:r.id,answers:blocks.map(block=>block.map(t=>saved[t.id].value))};}
 async function verify(force=false){if(stage!==1||!onVerify||signal?.aborted||verifying)return;const data=submitted();verifyButton.disabled=!data;if(!data)return;const signature=JSON.stringify(data);if(!force&&signature===lastSignature)return;lastSignature=signature;verifying=true;verifyButton.disabled=true;proof.textContent='Javoblar serverda tekshirilmoqda…';try{const message=await onVerify(data.id,data.answers);if(!signal?.aborted)proof.textContent=message||'';}catch(error){if(!signal?.aborted)proof.textContent='Reja natijasi tasdiqlanmadi. Qayta urinib ko‘ring.';}finally{verifying=false;verifyButton.disabled=!submitted();}}
 function syncProof(){if(stage===1&&onVerify){verifyButton.disabled=verifying||!submitted();if(!verifying&&submitted())void verify();}}
 function render(){const r=rules.find(x=>x.id===ruleSelect.value)||rules[0];const types=[...new Set(r.practice.filter(t=>t.stage===stage).map(t=>t.kind))];const oldType=typeSelect.value;typeSelect.replaceChildren(...types.map(k=>{const opt=el('option','',PRACTICE_TYPES[k]);opt.value=k;return opt}));if(types.includes(oldType))typeSelect.value=oldType;const items=r.practice.filter(t=>t.stage===stage&&t.kind===typeSelect.value);const stageItems=c.rules.flatMap(x=>x.practice||[]).filter(t=>t.stage===stage);function update(){status.textContent='Blok: '+items.filter(t=>isDone(t.id)).length+'/'+items.length+' · Bosqich: '+stageItems.filter(t=>isDone(t.id)).length+'/'+stageItems.length+' bajarilgan';syncProof();}panel.replaceChildren(p(PRACTICE_HELP[typeSelect.value]||'','practice-instruction'),...items.map(t=>practiceCard(t,r,update)));update()}
 ruleSelect.onchange=render;typeSelect.onchange=render;render();return host;
}


const FULL_MODELS=models;
function fullModelTable(tb){const wrap=el('div','full-model-table-wrap'),table=el('table','full-model-table');wrap.tabIndex=0;wrap.setAttribute('aria-label','Writing ma’lumotlari');let head=el('thead'),hr=el('tr');tb.headers.forEach(s=>{let th=el('th','',String(s));th.scope='col';hr.append(th)});head.append(hr);table.append(head);let body=el('tbody');for(const row of tb.rows){let tr=el('tr');row.forEach((v,i)=>{let cell=el(i===0?'th':'td','',String(v));if(i===0)cell.scope='row';tr.append(cell)});body.append(tr)}table.append(body);wrap.append(table);return wrap;}
function fullWritingModels(c){const host=el('section','full-writing-models');host.dataset.fullWritingModels=c.id;host.append(title('h2','To‘liq IELTS Writing namunalari'),p('Quyidagilar mustaqil, to‘liq javob namunalari. Savol va manba ma’lumotlari bobning qisqa Writing mashqidan alohida. Academic ma’lumotlar o‘quv uchun shartli.','muted'));for(const m of FULL_MODELS.filter(x=>x.chapters.includes(c.id))){let card=el('article','question full-model');card.dataset.fullModel=m.id;card.append(el('div','eyebrow',groups[m.group]+' · '+m.id),title('h3',m.title),p(m.prompt,'q'),p('Talab: kamida '+m.minimum+' so‘z. Namuna '+m.bodyWords+' so‘z'+(m.group==='general'?' (xatning asosiy matni)':'')+'.','caption'));if(m.svg){let fig=el('figure','rule-visual'),scroll=el('div','visual-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label',m.title);scroll.append(svgImage(m.svg,m.title));fig.append(scroll,p('O‘quv chizmasi; ma’lumotlar shartli. Kichik ekranda yon tomonga suring.','visual-hint'));card.append(fig)}for(const tb of m.tables)card.append(fullModelTable(tb));let details=el('details','full-model-details');details.append(el('summary','','To‘liq namunaviy javobni ko‘rish'),el('div','model full-model-text',m.model),title('h4','Nima uchun bu tuzilmalar ishlatilgan?'));let list=el('ul','full-model-notes');for(const n of m.notes)list.append(el('li','',n));details.append(list,p('Bu o‘quv namunasi. Rasmiy IELTS bandi berilmaydi. Boshqa tabiiy va to‘g‘ri yozilgan javoblar ham mumkin.','caption'));card.append(details);host.append(card)}return host}

function open(id,tab=0){let c=B.find(c=>c.id===id||c.rules.some(r=>r.id===id)||c.aliases.includes(id));if(!c){home();return}current=c.id;stage=tab;app.replaceChildren();let d=el('section','detail');d.append(btn('← Kitob',home,'back'),el('div','eyebrow',groups[c.group]+' | '+c.id),title('h1',c.title),p(c.description,'muted'));let fig=el('div','figure');fig.append(svgImage(c.svg,c.title));d.append(fig,p('Bobning mustaqil Writing topshirig‘i uchun o‘quv chizmasi; raqamlar shartli.','caption'));let tabs=el('div','tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Writing bosqichlari');const assigned=c.rules.find(r=>r.id===initialRule);if(assigned)d.append(p('Rejadagi qoida: '+assigned.title,'writing-assignment-focus'));const labels=['Qoida va misollar','1. Tushunish','2. Mustahkamlash','3. Qo\'llash','4. Erkin Writing'];let panel=el('div','writing-stage-panel');panel.dataset.writingStagePanel='';function display(i){stage=i;panel.dataset.stage=String(i);tabs.querySelectorAll('button').forEach((b,j)=>{b.classList.toggle('active',i===j);b.setAttribute('aria-pressed',String(i===j))});panel.replaceChildren();if(i===0){for(const r of c.rules){let sec=el('article','rule');sec.dataset.ruleId=r.id;if(r.id===initialRule)sec.dataset.writingRuleTarget='true';sec.append(title('h3',r.title),el('div','formula',r.formula));if(r.theory){let theory=el('div','theory-sections');for(const t of r.theory){let part=el('section','theory-part');part.append(title('h4',t.label),p(t.text));theory.append(part)}sec.append(theory,title('h4','Misollar'));}else{sec.append(p(r.rule))}let ex=el('div','example');ex.append(p(r.en),p(r.uz,'muted'));sec.append(ex);if(r.visual){let visual=el('figure','rule-visual'),scroll=el('div','visual-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label',r.title+' — vizual tushuntirish');scroll.append(svgImage(r.visual.svg,r.title));visual.append(scroll,p('Kichik ekranda chizmani yon tomonga surishingiz mumkin.','visual-hint'),el('figcaption','',r.visual.caption));sec.append(visual)}if(r.moreExamples){for(const item of r.moreExamples){let extra=el('div','example extra-example');extra.append(p(item.en),p(item.uz,'muted'),p(item.note,'example-note'));sec.append(extra)}sec.append(p('Misollardagi sonlar va vaziyatlar o‘quv uchun shartli, alohida chizmaga havola berilgan holatlar bundan mustasno.','caption'))}panel.append(sec)}panel.append(btn('Mashqlarni boshlash',()=>display(1),'primary'))}if(i>0&&i<4){panel.append(practiceBank(c,i));let review=el('details','practice-original');review.append(el('summary','','Avvalgi mashqlar'));if(i===1)review.append(mcq(c));if(i===2)review.append(...c.rules.map(r=>textQuestion(r,'fix')));if(i===3)review.append(...c.rules.map(r=>textQuestion(r,'rewrite')));panel.append(review);}if(i===4)panel.append(writing(c),fullWritingModels(c));if(i>0&&i<4)panel.append(btn('Keyingi bosqich',()=>display(i+1),'primary'))}labels.forEach((label,i)=>tabs.append(btn(label,()=>display(i))));d.append(tabs,panel,p('Eski dars IDlari: '+c.rules.map(r=>r.id).join(', ')+(c.aliases.length?' | Birlashtirilgan eski IDlar: '+c.aliases.join(', '):''),'source-list'));app.append(d);display(tab)}
 loadSaved();open(initialRule||chapter.id);return app;
}
