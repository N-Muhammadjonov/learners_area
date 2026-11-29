import test from 'node:test';import assert from 'node:assert/strict';import {setup,tick,ID} from './staff-final30/harness.mjs';
import {gradeForm} from '../modules/writing/grade-form.js';import {patternPractice,saveWord,savePattern} from '../modules/writing/pattern-actions.js';import {mountTab as typing} from '../modules/writing/typing.js';import {mount as exam} from '../modules/writing/exam.js';
import {mount as submissions} from '../modules/writing/submissions.js';
function env(path='/app/writing'){const h=setup({path,role:'student'}),fetch=globalThis.fetch;for(const key of ['localStorage','HTMLElement','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement'])globalThis[key]=window[key];const requests=[];h.network=(fn)=>{globalThis.fetch=async(raw,options={})=>{const call={path:raw,method:options.method??'GET',body:options.body?JSON.parse(options.body):undefined};requests.push(call);const result=await fn(call);return new Response(JSON.stringify(result?.data??result),{status:typeof result?.status==='number'?result.status:200,headers:{'Content-Type':'application/json'}});};};h.requests=requests;const dispose=h.dispose;h.dispose=()=>{globalThis.fetch=fetch;dispose();};return h;}
test('published Task 1 keeps its attached visual and retries with one idempotency key',async()=>{
 const h=env();try{let count=0;h.network(call=>{assert.equal(call.path,'/api/writing/grade');count++;return count===1?{status:503,data:{error:'unavailable'}}:{ok:false,id:ID(9),status:'failed'};});gradeForm(h.ctx,h.ctx.root,[{id:ID(2),category:'chart',prompt:'Describe the changes in the chart.',materials:[{id:ID(3),type:'image',objectKey:'writing/chart.png',originalName:'Chart'}]}]);h.click(h.q('[data-grade-task=task1]'));h.click(h.q('[data-grade-use-published]'));assert(h.q('[data-grade-question]').readOnly);assert.equal(h.q('[data-grade-visual] img').getAttribute('src'),'/api/resources/writing/chart.png');h.input(h.q('[data-grade-essay]'),Array(60).fill('learning').join(' '));h.click(h.q('[data-grade-submit]'));await tick();assert(!h.q('[data-grade-submit]').disabled);const saved=JSON.parse(localStorage.getItem('la-writing-grade-draft:'+h.ctx.session.user.id));h.click(h.q('[data-grade-submit]'));await tick();assert.equal(h.requests[0].body.idempotencyKey,h.requests[1].body.idempotencyKey);assert.equal(h.requests[0].body.idempotencyKey,saved.key);assert.equal(h.requests[1].body.promptId,ID(2));assert.equal(h.nav[0].path,'/app/writing/grade/'+ID(9));assert.equal(localStorage.getItem('la-writing-grade-draft:'+h.ctx.session.user.id),null);}finally{h.dispose();}
});
test('pattern practice shows copy guard and nested scores, saves only when allowed and clears old result on editing',async()=>{
 const h=env('/app/writing?tab=language-stealing');try{h.network(c=>c.method==='GET'?{newTopic:'Transport'}:c.method==='PUT'?{ok:true}:{verdict:'acceptable',copy:{nearCopy:true},canSave:true,saved:false,result:{bands:{grammar:7,meaning:8,pattern:7,adaptation:6},feedback:'Use your own context.',improved:'A better example.',fixes:['One correction']}});h.ctx.root.append(patternPractice(h.ctx,ID(1),true));h.click(h.q('button'));await tick();h.input(h.q('textarea'),'Public transport can reduce congestion.');h.click(h.q('.btn-primary'));await tick();assert(h.q('[data-stealing-near-copy]'));assert(h.ctx.root.textContent.includes('A better example.'));assert(h.ctx.root.textContent.includes('One correction'));h.click([...h.qa('button')].find(b=>b.textContent===h.ctx.dict.writingWorkspace.stealing.save));await tick();assert.equal(h.requests.at(-1).method,'PUT');assert.deepEqual(h.requests.at(-1).body,{saved:true});h.input(h.q('textarea'),'Another example.');assert.equal(h.q('[data-stealing-result]'),null);assert.equal(h.requests.length,3);}finally{h.dispose();}
});
test('topic word saves remove the write control, and pattern bank toggle sends the inverse confirmed state',async()=>{
 const h=env();try{h.network(()=>({ok:true}));const labels={save:'Save',saved:'Saved',saving:'Saving',error:'Failed'};h.ctx.root.append(saveWord(h.ctx,{term:'run',definitionEn:'move',example:'I run.',partOfSpeech:'verb',translationUz:'yugurmoq',packId:'travel',saved:false},labels),savePattern(h.ctx,ID(1),false,labels));h.click(h.q('[data-topic-save-word]'));await tick();assert(h.q('[data-topic-word-saved]'));assert.equal(h.q('[data-topic-save-word]'),null);h.click(h.q('[data-topic-save-pattern]'));await tick();assert.equal(h.q('[data-topic-save-pattern]').getAttribute('aria-pressed'),'true');h.click(h.q('[data-topic-save-pattern]'));await tick();assert.deepEqual(h.requests.slice(1).map(r=>r.body),[{saved:true},{saved:false}]);}finally{h.dispose();}
});
test('typing caret stays inside the active word and completed results include the persisted run history',async()=>{
 const h=env('/app/writing?tab=typing');try{const run={wpm:50,rawWpm:52,accuracy:98,correct:10,incorrect:1,extra:0,missed:0,consistency:null,presetSeconds:30,durationMs:1000};h.network(c=>c.path.endsWith('/prepare')?{token:'prepared',text:{id:ID(1),title:'Text',words:['run','walk'],wordCount:2}}:c.path.endsWith('/start')?{runToken:'started'}:{run,summary:{count:1},history:[{...run,title:'Text',createdAt:'2026-10-25T00:00:00Z'}]});typing(h.ctx,h.ctx.root);await tick();const first=h.q('[data-typing-word="0"]'),second=h.q('[data-typing-word="1"]');assert(first.firstElementChild.classList.contains('typing-caret'));h.input(h.q('[data-typing-input]'),'r');assert.equal(h.q('[data-typing-word="1"]'),second);assert.equal(h.q('[data-typing-word="0"]'),first);assert.equal(first.children[1].className,'typing-caret');h.input(h.q('[data-typing-input]'),'run walk');await tick(7);assert.equal(h.q('[data-typing-trainer]').dataset.typingPhase,'result');assert.equal(h.qa('.typing-history tbody tr').length,1);assert(h.q('.typing-history').textContent.includes('Text'));assert(!h.q('.typing-result-stats').textContent.includes(h.ctx.dict.writingWorkspace.typing.consistency));}finally{h.dispose();}
});
test('writing exam keeps prompt materials and restores each Full task draft',async()=>{
 const h=env('/app/writing/exam/'+ID(1));try{const paper={id:ID(1),mode:'full',remainingSeconds:1200,entries:[{position:1,taskType:'task1',promptId:ID(2),prompt:'Describe a chart.',content:'first',revision:0},{position:2,taskType:'task2',promptId:ID(3),prompt:'Discuss education.',content:'second',revision:0}]};h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname,data:{paper,materials:{1:[{id:ID(4),type:'image',objectKey:'writing/chart.png',originalName:'Chart'}]}}}});h.network(()=>({ok:true}));exam(h.ctx);await tick();assert(h.q('[data-exam-materials] img'));h.input(h.q('[data-exam-editor]'),'A first task draft.');h.click(h.q('[data-exam-task-tab=task2]'));assert.equal(h.q('[data-exam-editor]').value,'second');assert.equal(h.q('[data-exam-materials] img'),null);h.input(h.q('[data-exam-editor]'),'A second task draft.');h.click(h.q('[data-exam-task-tab=task1]'));assert.equal(h.q('[data-exam-editor]').value,'A first task draft.');assert.equal(h.q('[data-exam-editor]').labels[0].textContent,h.ctx.dict.writingWorkspace.exam.yourAnswer);assert.equal(JSON.parse(localStorage.getItem('la:writing-exam:'+ID(1)+':2')).text,'A second task draft.');}finally{h.dispose();}
});

test('a plan writing response uses the practice submission path and the Task 1 word minimum',async()=>{
 const h=env('/app/writing/submissions/'+ID(1)+'?fromPlan=1');
 try{
  const data={submission:{id:ID(1),status:'draft',content:Array(149).fill('word').join(' ')},
    prompt:{id:ID(2),taskType:'task1',prompt:'Describe the chart.',targetWordCount:150}};
  h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname+h.ctx.url.search,data}});
  window.confirm=()=>true;h.ctx.refresh=()=>{};
  submissions(h.ctx);await tick();
  const save=h.qa('button').find(button=>button.textContent==='Submit practice');
  assert(save.disabled);
  h.network(()=>({ok:true}));
  h.input(h.q('textarea'),data.submission.content+' word');
  h.click(save);await tick(5);
  assert(h.requests.some(call=>call.path.endsWith('/submit?mode=practice')));
 }finally{h.dispose();}
});


test('Grade My Work restores drafts only for the signed-in author',()=>{
 const h=env();
 try{
  gradeForm(h.ctx,h.ctx.root,[]);
  h.input(h.q('[data-grade-essay]'),'First learner draft');
  h.ctx.root.replaceChildren();
  gradeForm({...h.ctx,session:{user:{...h.ctx.session.user,id:ID(27)}}},h.ctx.root,[]);
  assert.equal(h.q('[data-grade-essay]').value,'');
  h.ctx.root.replaceChildren();
  gradeForm(h.ctx,h.ctx.root,[]);
  assert.equal(h.q('[data-grade-essay]').value,'First learner draft');
 }finally{h.dispose();}
});
