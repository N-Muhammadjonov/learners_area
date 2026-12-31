import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {exercise,isCorrect,phases,clean} from '../modules/reading/practice-engine.js';
import {sets,titles,demos,guide} from '../modules/reading/practice-material.js';
import {mountPractice} from '../modules/reading/question-practice.js';
import {bindSeasons,seasonPanel} from '../modules/shell/seasons.js';

test('16 independent question banks, 320 texts, five answerable stages each',()=>{
 const sources=new Set(),tasks=new Set();
 for(const list of [titles,guide,phases,demos,sets])assert.equal(list.length,16);
 for(const [t,bank] of sets.entries()){
  assert.equal(bank.length,20);
  assert.equal(phases[t].length,5);
  for(const [n,row] of bank.entries()){
   const source=[];
   for(let k=0;k<5;k++){
    const id=[t,n,k].join('/');
    const q=exercise(t,n,k);
    const text=q.text.join(' ');
    source.push(text);
    assert.ok(text.length>0&&q.instruction&&q.why,id);
    assert.doesNotMatch(JSON.stringify(q),/undefined|\[object Object\]/);
    assert.doesNotMatch(text,/\[|\]|~|\|/);
    assert.ok(q.prompt||q.flow||q.table,id);
    for(const key of q.proofs??[q.proof])assert.ok(text.toLowerCase().includes(key.toLowerCase()),id+' '+key);
    assert.ok(isCorrect(q,[...q.right].reverse().map(v=>' '+v.toUpperCase()+' ')),id);
    assert.ok(!isCorrect(q,[]),id);
    assert.ok(!isCorrect(q,q.right.map(()=>'?')),id);
    if(q.choices){
     assert.ok(q.choices.length>q.right.length,id);
     assert.equal(q.choices.length,new Set(q.choices.map(clean)).size,id);
     for(const key of q.right)assert.ok(q.choices.includes(key),id+' '+key);
    }else{
     assert.ok(text.toLowerCase().includes(q.right[0].toLowerCase()),id);
     assert.equal(q.right[0].split(' ').length,1,id);
    }
    if(t===8||t===9)assert.ok(q.prompt.includes('_____'),id);
    if(q.repair)assert.ok(q.prompt.includes(q.repair),id);
    tasks.add(JSON.stringify([q.text,q.prompt,q.flow,q.table,q.diagram,q.choices?.slice().sort()]));
   }
   sources.add(source.join(' '));
  }
 }
 assert.equal(sources.size,320);
 assert.equal(tasks.size,1600);
});

const path='/app/reading/question-types';
test('type tiles and numbered extracts are local and independent of full tests',()=>{
 const h=setup({role:'student',path,locale:'uz'});
 try{
  mountPractice(h.ctx);
  const act=key=>h.click(h.q('[data-qp-action="'+key+'"]'));
  assert.equal(h.qa('.qp-tile').length,16);
  for(let t=0;t<16;t++){
   act('type:'+t);
   assert.equal(h.qa('.qp-num').length,20);
   assert.equal(h.qa('.qp-step').length,5);
   act('stage:4');act('page:19');
   const q=exercise(t,19,4);
   assert.ok(h.q('.qp-clips').textContent.includes(q.text[0]));
   if(q.choices)for(const a of q.right)act('pick:'+q.choices.indexOf(a));
   else h.input(h.q('.qp-pane input'),q.right[0]);
   act('grade');assert.equal(h.q('#qp-heading').textContent,'To‘g‘ri');
   act('close');act('home');
   assert.equal(h.qa('progress')[t].value,1);
  }
  assert.equal(h.calls.length,0);
 }finally{h.dispose();}
});

test('learner switch follows all four owner settings and persists only on this account',async()=>{
 const h=setup({role:'student',path,locale:'uz'});
 try{
  let season='winter',poll;
  const {root}=h.ctx;
  const init=async id=>{
   h.ctx.session.user.id=id;
   root.innerHTML='<button data-theme-switch></button><main data-shell-main></main>';
   const before=window.setInterval;
   window.setInterval=fn=>{poll=fn;return 1};
   const update=bindSeasons(h.ctx,root);
   window.setInterval=before;
   update(h.ctx.url);await tick();
   return h.q('[data-season-switch]');
  };
  h.stub({'/api/workspace/season':()=>({season})});
  assert.equal(seasonPanel(h.ctx),null);
  const toggle=await init(ID(1));
  assert.equal(toggle.previousElementSibling,h.q('[data-theme-switch]'));
  const art=new Set();
  for(season of ['winter','spring','summer','autumn']){
   poll();await tick();
   assert.equal(toggle.dataset.seasonSwitch,season);
   art.add(toggle.querySelector('path').getAttribute('d'));
   assert.equal(root.dataset.season,season);
   h.click(toggle);
   assert.equal(toggle.getAttribute('aria-checked'),'false');
   assert.equal(toggle.querySelectorAll('path').length,2);
   assert.equal(h.q('.la-weather'),null);
   h.click(toggle);
   assert.equal(root.dataset.season,season);
  }
  assert.equal(art.size,4);
  const panel=document.createElement('section');
  h.q('[data-shell-main]').append(panel);panel.dataset.questionPractice='';await tick();
  assert.equal(h.q('.la-weather'),null);
  delete panel.dataset.questionPractice;await tick();
  assert.ok(h.q('.la-weather'));
  h.click(toggle);
  season='winter';poll();await tick();
  assert.equal(toggle.dataset.seasonSwitch,season);
  assert.equal(h.q('.la-weather'),null);
  assert.equal((await init(ID(1))).getAttribute('aria-checked'),'false');
  const other=await init(ID(2));
  assert.equal(other.getAttribute('aria-checked'),'true');
  season='off';poll();await tick();
  assert.equal(other.disabled,true);
  assert.equal(h.q('.la-weather'),null);
  assert.ok(h.calls.every(c=>c.method==='GET'));
 }finally{h.dispose();}
});

import {practiceLanguage} from '../modules/reading/practice-language.js';
import {sectionIdentity} from '../modules/shell/section-header.js';
import {dictionary} from '../js/preferences.js';

test('all teaching copy follows the UI language without changing IELTS material or answer keys',async()=>{
 const data=['uz','en','ru'].map(practiceLanguage);
 const foreign=/[‘ʻ]|[а-яё]|tanlang|tafsilot|parcha|so‘z|savol|fikr|matnda|toping|yozing|javob|belgilang|ma’no|tushun/i;
 for(const [i,locale] of ['uz','en','ru'].entries()){
  const d=await dictionary(locale);
  assert.equal(sectionIdentity(new URL('https://fixture.invalid'+path),d,locale).title,['Savol turlari','Question Types','Типы заданий'][i]);
 }
 for(let t=0;t<16;t++){
  const localized=data.map(d=>[d.titles[t],...d.phases[t],d.guide[t],...d.example(t).slice(3)]);
  for(const [i,value] of localized[1].entries()){
   assert.ok(value);assert.doesNotMatch(value,foreign);
   assert.match(localized[2][i],/[а-яё]/i);
  }
  for(let k=0;k<5;k++)for(let n=0;n<20;n++){
   const rows=['uz','en','ru'].map(locale=>exercise(t,n,k,locale));
   for(const key of ['instruction','why']){
    const [uz,en,ru]=rows.map(q=>q[key]);
    assert.equal(new Set([uz,en,ru]).size,3,[t,k,n,key].join('/'));
    assert.doesNotMatch(en,foreign);
    assert.match(ru,/[а-яё]/i);
   }
   const content=rows.map(({instruction,why,...q})=>q);
   assert.deepEqual(content[0],content[1]);assert.deepEqual(content[0],content[2]);
  }
 }
});

test('locale changes preserve question, draft and score for the current learner',()=>{
 const h=setup({role:'student',path,locale:'en'});
 try{
  const act=key=>h.click(h.q('[data-qp-action="'+key+'"]'));
  const render=uiLocale=>{h.ctx.root.replaceChildren();mountPractice({...h.ctx,uiLocale});};
  render('en');act('type:0');act('page:4');act('stage:1');
  const question=h.q('.qp-prompt').textContent;
  assert.equal(h.q('.qp-tip b').textContent,'How to solve it');
  h.input(h.q('input'),'answer');
  render('ru');
  assert.equal(h.q('.qp-tip b').textContent,'Как решать');
  assert.equal(h.q('.qp-prompt').textContent,question);
  assert.equal(h.q('input').value,'answer');
  act('grade');
  assert.match(h.q('.qp-dialog-body').textContent,/Замените/);
  act('close');render('uz');
  assert.equal(h.q('.qp-tip b').textContent,'Yechish usuli');
  assert.equal(h.q('input').readOnly,true);
  const log=JSON.parse(window.localStorage.getItem('la:question-practice:1:'+h.ctx.session.user.id));
  assert.equal(log['0-1-4'].tries,1);
  act('review');assert.match(h.q('.qp-dialog-body').textContent,/yozing/);
  h.ctx.session.user.id=ID(740);render('ru');
  assert.equal(h.qa('.qp-tile').length,16);
 }finally{h.dispose();}
});
