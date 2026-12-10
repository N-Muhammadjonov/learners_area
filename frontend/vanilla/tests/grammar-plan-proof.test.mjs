import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {retiredWritingGrammar, skillBookIndex} from '../modules/grammar/book-skill-index.js';
import {resolveWritingEntry,filterWritingChapters} from '../modules/grammar/writing-v2.js';
import {adaptSkillUnit} from '../modules/grammar/book-skill-adapter.js';
import {renderInteractiveBook} from '../modules/grammar/book-runtime.js';
import {mountWritingChapter} from '../modules/grammar/writing-v2-runtime.js';

test('Grammar plan proof preserves actual incorrect choices and all three first-stage groups',()=>{
 const dom=new JSDOM('<!doctype html><div id="host"></div>',{
  url:'https://fixture.invalid/app/grammar?tab=speaking&book=spk-64',
  pretendToBeVisual:true,
 });
 const globals=['window','document','Node','localStorage','Option'];
 const old=Object.fromEntries(globals.map(key=>[key,globalThis[key]]));
 try{
  for(const key of globals)globalThis[key]=dom.window[key];
  dom.window.scrollTo=()=>{};
  const source=JSON.parse(readFileSync(new URL(
   '../modules/grammar/book-skill-source-speaking-upper.json',import.meta.url),'utf8'));
  const unit=adaptSkillUnit(source.units[0]);
  const host=document.querySelector('#host'),shadow=host.attachShadow({mode:'open'});
  shadow.innerHTML='<div id="nav"></div><div id="units"></div>';
  const sent=[];
  renderInteractiveBook(shadow,[unit],new AbortController().signal,
    'test:grammar:proof',null,evidence=>sent.push(evidence));
  const groups=[...shadow.querySelectorAll('.unit .panel')][0].querySelectorAll('.exc');
  assert.equal(groups.length,3);
  assert.deepEqual(unit.stages[0].ex.map(ex=>ex.kind),['mcq','judge','match']);

  const mcq=groups[0];
  const first=unit.stages[0].ex[0].items[0];
  const deliberatelyWrong=first.opts.find(option=>option!==first.a);
  const mcqRows=mcq.querySelectorAll('.item');
  for(let i=0;i<mcqRows.length;i++){
   const choice=i===0?deliberatelyWrong:unit.stages[0].ex[0].items[i].a;
   const button=[...mcqRows[i].querySelectorAll('button.opt')].find(b=>b.textContent===choice);
   assert(button,'MCQ option exists');button.click();
  }
  const mcqCheck=[...mcq.querySelectorAll('button.btn')].find(button=>button.textContent==='Tekshirish');
  assert(mcqCheck&&!mcqCheck.disabled);
  assert.equal(sent.length,0,'selection alone must not submit the MCQ block');
  mcqCheck.click();
  assert.equal(sent.length,0,'one completed block never completes a stage');

  const judge=groups[1];
  for(const row of judge.querySelectorAll('.item')){
   const button=[...row.querySelectorAll('button.opt')].find(b=>b.textContent==="Noto'g'ri");
   assert(button);button.click();
  }
  const judgeCheck=[...judge.querySelectorAll('button.btn')].find(button=>button.textContent==='Tekshirish');
  assert(judgeCheck&&!judgeCheck.disabled);
  judgeCheck.click();
  assert.equal(sent.length,0,'two completed blocks never complete a stage');

  const match=groups[2],matches=unit.stages[0].ex[2];
  for(const [i,row] of [...match.querySelectorAll('.item')].entries()){
   const selected=row.querySelector('select');
   selected.value=matches.items[i].r;
  }
  [...match.querySelectorAll('button')].find(button=>button.textContent==='Tekshirish').click();
  assert.equal(sent.length,1);
  assert.equal(sent[0].unitId,unit.id);
  assert.equal(sent[0].stage,0);
  assert.equal(sent[0].answers.length,3);
  assert.equal(sent[0].answers[0][0],deliberatelyWrong,
   'incorrect selected answer must not be replaced by highlighted correct option');
  assert.equal(sent[0].answers[1][0],'Xato',
   'Judge option uses the original content-bank answer vocabulary');
  assert.equal(sent[0].answers[2][0],matches.items[0].r);
 }finally{
  dom.window.close();
  for(const key of globals){
   if(old[key]===undefined)delete globalThis[key];
   else globalThis[key]=old[key];
  }
 }
});


test('Writing v2 preserves all rule IDs and resolves them to exact chapters',()=>{
 const index=JSON.parse(readFileSync(new URL('../modules/grammar/writing-v2/index.json',import.meta.url),'utf8'));
 const writing=skillBookIndex.filter(unit=>unit.track==='writing');
 assert.equal(writing.length,120);
 assert.equal(index.chapters.length,51);
 assert.deepEqual(Object.fromEntries(['academic','general','task2'].map(group=>[group,index.chapters.filter(c=>c.group===group).length])),{academic:13,general:8,task2:30});
 assert.deepEqual(retiredWritingGrammar,{});
 for(const unit of writing){
  const match=resolveWritingEntry(index,unit.id);
  assert.equal(match.rule.id,unit.id);
  assert.equal(match.chapter.group,unit.group);
  assert(match.chapter.rules.includes(unit.id));
 }
 assert.equal(resolveWritingEntry(index,'wr-098').chapter.id,'T11');
 assert.equal(resolveWritingEntry(index,'A01').chapter.id,'A01');
 assert.equal(resolveWritingEntry(index,'nonexistent'),null);
});

test('Writing v2 search spans all chapters and combines with the task filter',()=>{
 const index=JSON.parse(readFileSync(new URL('../modules/grammar/writing-v2/index.json',import.meta.url),'utf8'));
 assert.equal(filterWritingChapters(index,'all','').length,51);
 for(const [group,count] of Object.entries({academic:13,general:8,task2:30})){
  assert.equal(filterWritingChapters(index,group,'').length,count);
 }
 for(const rule of index.rules){
  const results=filterWritingChapters(index,'all',rule.id.toUpperCase());
  assert.deepEqual(results.map(c=>c.id),[rule.chapter]);
  assert.deepEqual(filterWritingChapters(index,rule.group,rule.id).map(c=>c.id),[rule.chapter]);
  const wrong=['academic','general','task2'].find(g=>g!==rule.group);
  assert.equal(filterWritingChapters(index,wrong,rule.id).length,0);
 }
 assert.deepEqual(filterWritingChapters(index,'all','WR-098').map(c=>c.id),['T11']);
 assert.equal(filterWritingChapters(index,'all','no-such-grammar-topic-12345').length,0);
});

test('Writing chapter keeps the assigned rule and all five stage controls accessible',()=>{
 const dom=new JSDOM('<!doctype html><div id="host"></div>',{url:'https://fixture.invalid/app/grammar/practice?book=wr-078&track=writing'});
 const globals=['window','document','Node','localStorage','Option'];
 const old=Object.fromEntries(globals.map(key=>[key,globalThis[key]]));
 try{
  for(const key of globals)globalThis[key]=dom.window[key];
  const source=JSON.parse(readFileSync(new URL('../modules/grammar/writing-v2/task2-13.json',import.meta.url),'utf8'));
  const chapter=source.find(c=>c.id==='T18');
  const shadow=document.querySelector('#host').attachShadow({mode:'open'});
  const asset=name=>JSON.parse(readFileSync(new URL('../modules/grammar/writing-v2/'+name,import.meta.url),'utf8'));
  mountWritingChapter(shadow,{chapter,models:[],foundation:asset('foundation.json'),learningRoute:asset('learning-route.json'),index:asset('index.json'),storageKey:'test-writing',initialRule:'wr-078',signal:new AbortController().signal});
  const tabs=[...shadow.querySelectorAll('.tabs button')];
  assert.equal(tabs.length,5);
  assert(shadow.querySelector('[data-foundation-rule="wr-078"]'));
  assert(shadow.querySelector('[data-formula-rule="wr-078"]'));
  assert.equal(shadow.querySelectorAll('[data-example-rule="wr-078"]').length,5);
  assert.equal(shadow.querySelector('[data-writing-rule-target]').dataset.ruleId,'wr-078');
  assert.match(shadow.querySelector('.writing-assignment-focus').textContent,/Quantifiers and generalisations/);
  for(let i=0;i<tabs.length;i++){
   tabs[i].click();
   assert.equal(shadow.querySelector('[data-writing-stage-panel]').dataset.stage,String(i));
   assert.deepEqual(tabs.map(b=>b.getAttribute('aria-pressed')),tabs.map((_,j)=>String(j===i)));
   if(i===1)assert.equal(shadow.querySelector('.practice-controls select').value,'wr-078');
  }
 }finally{
  dom.window.close();
  for(const key of globals){if(old[key]===undefined)delete globalThis[key];else globalThis[key]=old[key]}
 }
});

test('Writing v3 authored chapter data, prerequisites and server plan answer keys cover every stable rule',()=>{
 const asset=name=>JSON.parse(readFileSync(new URL('../modules/grammar/writing-v2/'+name,import.meta.url),'utf8'));
 const index=asset('index.json'),foundation=asset('foundation.json'),route=asset('learning-route.json');
 const keys=JSON.parse(readFileSync(new URL('../../../services/backend/app/data/study_plan_30_writing_v2_answers.json',import.meta.url),'utf8')).units;
 const plan=JSON.parse(readFileSync(new URL('../../../services/backend/app/data/study_plan_30_grammar_catalog.json',import.meta.url),'utf8')).units.filter(u=>u.source==='writing');
 const chapters=[...new Set(index.chapters.map(c=>c.shard))].flatMap(asset);
 assert.equal(chapters.length,51);assert.equal(plan.length,120);assert.equal(keys.length,120);
 for(const c of chapters)for(const r of c.rules){
  assert(foundation.rules[r.id]);assert(route.routes.some(x=>x.id===r.id));assert(r.formulaGuide);assert(r.transfer);assert.equal(r.exampleAnalysis.length,5);
  const p=plan.find(u=>u.id===r.id),k=keys.find(u=>u.id===r.id);
  assert.equal(p.href,'/app/grammar?tab=writing&book='+r.id);assert.equal(p.chapter_id,c.id);assert.equal(p.title,r.title);assert.equal(p.group,c.group);
  assert.deepEqual(k.answers,['mcq','judge','match'].map(kind=>r.practice.filter(t=>t.stage===1&&t.kind===kind).map(t=>t.answer)));
  assert.equal(resolveWritingEntry(index,r.id).chapter.id,c.id);
 }
});
