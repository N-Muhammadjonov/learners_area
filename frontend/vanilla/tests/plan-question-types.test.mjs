import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup,ID,tick} from './staff-final30/harness.mjs';
import {mountPractice} from '../modules/reading/question-practice.js';
import {exercise,isCorrect} from '../modules/reading/practice-engine.js';
import {readingGoal,goalFor} from '../modules/study-plan/reading-goal.js';
import {SEQUENCE_API} from '../modules/study-plan/sequence-view.js';

const kinds=['grammar','reading','listening','writing','speaking','vocabulary'];
const path='/app/reading/question-types?planDay=1';
function setupPlan(){
 const h=setup({path,role:'student',locale:'en'});
 const days=Array.from({length:7},(_,i)=>({
  day:i+1,status:i?'locked':'active',minutes:120,date:'2026-12-0'+(i+1),
  tasks:kinds.map((kind,slot)=>({kind,slot,title:kind,minutes:20,
    status:i?'locked':'ready',href:i?null:'/app/'+kind})),
 }));
 const day=days[0];
 const goal=day.questionTypes={types:[0,1],first:0,marks:'-'.repeat(40)};
 const plan={currentDay:1,completedDays:0,totalDays:7,state:'active',cycleId:ID(2),days};
 const act=k=>h.click(h.q('[data-qp-action="'+k+'"]'));
 h.stub({
  [SEQUENCE_API]:()=>structuredClone(plan),
  [SEQUENCE_API+'/reading/answer']:(_,options)=>{
    const {cycleId,index,day,answers}=options.body;
    assert.equal(cycleId,plan.cycleId);assert.equal(day,1);
    const correct=isCorrect(exercise(Math.floor(index/5)%2,Math.floor(index/10),index%5),answers);
    goal.marks=goal.marks.slice(0,index)+(correct?'1':'0')+goal.marks.slice(index+1);
    return {correct,marks:goal.marks};
  },
 });
 return {h,goal,plan,day,act};
}

test('reading warm-up has localized entry links and its own progress on both plan surfaces',()=>{
 const {h,day,goal}=setupPlan();
 try{
  goal.marks='011'+'-'.repeat(37);
  for(const [uiLocale,text] of [['en','Question Types'],['ru','Типы заданий'],['uz','Savol turlari']]){
   for(const compact of [true,false]){
    const card=readingGoal({...h.ctx,uiLocale},day,compact);
    assert.ok(card.textContent.includes(text));assert.ok(card.textContent.includes('3 / 10'));
    assert.equal((compact?card:card.querySelector('a')).getAttribute('href'),path);
   }
  }
  assert.equal(goalFor({...day,status:'locked'}),null);
  goal.types=[1,18];assert.equal(goalFor(day),null);
 }finally{h.dispose();}
});

test('day mode advances five stages per extract, then offers corrections and optional sets',async()=>{
 const {h,goal,act}=setupPlan();
 try{
  await mountPractice(h.ctx);
  assert.equal(h.qa('.qp-num').length,0);
  assert.equal(h.qa('.qp-day-groups button').length,2);
  for(let i=0;i<10;i++){
   const q=exercise(Math.floor(i/5),0,i%5);
   assert.equal(h.q('.qp-step[aria-current]').dataset.qpAction,'stage:'+i%5);
   if(q.choices)for(const a of q.right)act('pick:'+q.choices.indexOf(a));
   else h.input(h.q('.qp-options input'),q.right[0]);
   act('grade');await tick();
   assert.equal(h.q('dialog[open] h2').textContent,'Correct');
   act('next');
  }
  assert.ok(goal.marks.startsWith('1111111111-'));
  assert.ok(h.q('.qp-day-summary').textContent.includes('Warm-up complete'));
  assert.equal(h.q('.qp-day-summary a').getAttribute('href'),'/app/assignments#study-plan-30-day-1');
  act('planned:10');
  assert.ok(h.q('.qp-day-meta').textContent.includes('Extra practice 1'));
  assert.equal(h.q('.qp-clip p').textContent,exercise(0,1,0).text[0]);
  assert.equal(h.calls.filter(c=>c.method==='POST').length,10);
 }finally{h.dispose();}
});

test('resume a partial day from its server marks, block locked days, never credit a failed save',async()=>{
 const {h,goal,plan,act}=setupPlan();
 try{
  goal.marks='10'+'-'.repeat(38);
  await mountPractice(h.ctx);
  assert.equal(h.q('.qp-step[aria-current]').dataset.qpAction,'stage:2');
  h.stub({[SEQUENCE_API]:plan});
  act('pick:0');act('grade');await tick();
  assert.match(h.q('.qp-status').textContent,/Not saved/);
  assert.equal(h.q('.qp-day-meta progress').value,2);
  assert.equal(h.q('dialog[open]'),null);
  h.ctx.root.replaceChildren();h.ctx.url.search='?planDay=2';
  await mountPractice(h.ctx);
  assert.equal(h.q('.qp-options'),null);
  assert.match(h.ctx.root.textContent,/unavailable/);
 }finally{h.dispose();}
});

test('a direct completed day opens inline in the router staging host and can review mistakes',async()=>{
 const {h,goal,act}=setupPlan();
 try{
  goal.marks='0'+'1'.repeat(9)+'-'.repeat(30);
  h.ctx.root.remove();
  await mountPractice(h.ctx);
  assert.equal(h.q('dialog[open]'),null);
  assert.ok(h.q('.qp-day-summary'));
  act('planned:0');
  assert.equal(h.q('.qp-step[aria-current]').dataset.status,'miss');
  act('results');act('planned:10');
  assert.equal(h.q('.qp-clip p').textContent,exercise(0,1,0).text[0]);
 }finally{h.dispose();}
});

