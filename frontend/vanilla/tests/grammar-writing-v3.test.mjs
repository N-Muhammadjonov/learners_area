import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {mountWritingV3Book} from '../modules/grammar/writing-v3-runtime.js';
import {isWritingPlanTask,writingBookStorageKey} from '../modules/grammar/writing-v2.js';

const read=name=>JSON.parse(readFileSync(new URL('../modules/grammar/writing-v2/'+name,import.meta.url),'utf8'));
const index=read('index.json');
const chapters=[...new Set(index.chapters.map(c=>c.shard))].flatMap(read);
const models=read(index.models),foundation=read(index.foundation),learningRoute=read(index.route);
const ruleRows=chapters.flatMap(c=>c.rules.map(rule=>({chapter:c,rule})));
const bank=JSON.parse(readFileSync(new URL('../../../services/backend/app/data/study_plan_30_writing_v2_answers.json',import.meta.url),'utf8'));
const plan=JSON.parse(readFileSync(new URL('../../../services/backend/app/data/study_plan_30_grammar_catalog.json',import.meta.url),'utf8'));
const kinds=['mcq','judge','match'];

test('Writing v3 content and plan answer bank share all 120 rule IDs and authored answers',()=>{
 assert.equal(index.version,3);
 assert.equal(chapters.length,51);assert.equal(ruleRows.length,120);
 assert.equal(new Set(ruleRows.map(x=>x.rule.id)).size,120);
 assert.equal(ruleRows.reduce((n,x)=>n+x.rule.practice.length,0),6000);
 assert.equal(models.length,24);assert.equal(Object.keys(foundation.terms).length,130);
 assert.equal(learningRoute.modules.length,15);
 for(const {chapter,rule} of ruleRows){
  assert.ok(foundation.rules[rule.id]);assert.ok(learningRoute.routes.some(r=>r.id===rule.id));
  const unit=bank.units.find(u=>u.id===rule.id);
  assert.equal(unit.group,chapter.group);
  assert.deepEqual(unit.answers,kinds.map(kind=>rule.practice.filter(t=>t.stage===1&&t.kind===kind).map(t=>t.answer)));
  assert.deepEqual(unit.answers.map(a=>a.length),[6,6,6]);
  const task=plan.units.find(u=>u.source==='writing'&&u.id===rule.id);
  assert.equal(task.group,chapter.group);assert.equal(task.chapter_id,chapter.id);
  assert.ok(isWritingPlanTask({...task,kind:'grammar',status:'ready'},rule.id));
  assert.ok(isWritingPlanTask({kind:'writing',status:'ready',href:'/app/grammar/practice?book='+rule.id+'&track=writing&from=plan'},rule.id));
 }
 assert.equal(isWritingPlanTask({kind:'writing',status:'ready',href:'/app/grammar?tab=writing&book=wr-002'},'wr-001'),false);
 assert.equal(isWritingPlanTask({kind:'grammar',status:'locked',href:'/app/grammar?tab=writing&book=wr-001'},'wr-001'),false);
 assert.equal(isWritingPlanTask({kind:'grammar',status:'ready',href:'https://evil.invalid/app/grammar?tab=writing&book=wr-001'},'wr-001'),false);
});

test('Writing v3 opens the assigned rule, submits complete checked blocks and isolates account progress',async()=>{
 const dom=new JSDOM('<!doctype html><div id="host"></div>',{url:'https://fixture.invalid/app/grammar/practice?book=wr-001&track=writing'});
 const keys=['window','document','Node','localStorage','Option'];
 const previous=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 try{
  for(const k of keys)globalThis[k]=dom.window[k];
  const root=document.getElementById('host').attachShadow({mode:'open'}),proofs=[];
  const storageKey=id=>writingBookStorageKey({session:{user:{id}}});
  const mount=id=>mountWritingV3Book(root,{chapters,models,foundation,learningRoute,storageKey:storageKey(id),initialRule:'wr-001',onVerify:async(ruleId,answers)=>{proofs.push({ruleId,answers});return 'Verified'}});
  mount('student-a');
  assert.equal(root.querySelector('[data-writing-rule-target]').dataset.ruleId,'wr-001');
  assert.ok(root.querySelector('[data-foundation-rule="wr-001"]'));
  const tabs=[...root.querySelectorAll('.tabs button')];assert.equal(tabs.length,5);
  for(let stage=0;stage<5;stage++){tabs[stage].click();assert.equal(root.querySelector('[data-writing-stage-panel]').dataset.stage,String(stage))}
  tabs[1].click();const selector=root.querySelectorAll('.practice-controls select')[1];
  const {rule}=ruleRows.find(x=>x.rule.id==='wr-001');
  for(const kind of kinds){
   selector.value=kind;selector.dispatchEvent(new dom.window.Event('change'));
   const exercises=rule.practice.filter(t=>t.stage===1&&t.kind===kind);
   for(const [i,t] of exercises.entries()){
    const card=root.querySelector('[data-exercise="'+t.id+'"]');
    [...card.querySelectorAll('.choice')].find(b=>b.textContent===t.answer).click();
    card.querySelector('.actions button.primary').click();
    assert.ok(card.querySelector('.feedback.ok'));
    if(kind!=='match'||i<exercises.length-1)assert.equal(proofs.length,0);
   }
  }
  await Promise.resolve();
  assert.equal(proofs.length,1);assert.equal(proofs[0].ruleId,'wr-001');
  assert.deepEqual(proofs[0].answers,bank.units.find(u=>u.id==='wr-001').answers);
  assert.equal(root.querySelector('[data-writing-plan-proof]').textContent,'Verified');
  assert.equal(Object.values(JSON.parse(localStorage.getItem(storageKey('student-a')))).filter(r=>r.status==='correct').length,18);
  mount('student-b');root.querySelectorAll('.tabs button')[1].click();
  assert.equal(root.querySelectorAll('.choice.selected').length,0);assert.equal(proofs.length,1);
 }finally{
  dom.window.close();
  for(const k of keys){if(previous[k]===undefined)delete globalThis[k];else globalThis[k]=previous[k]}
 }
});
