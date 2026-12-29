import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {mountSequenceDashboard,mountSequenceAssignments,SEQUENCE_API,ASSIGNMENTS_PATH} from '../modules/study-plan/sequence-view.js';
import {moduleLayout} from '../modules/shell/module-layout.js';
import {mountGeneral} from '../modules/reading/general.js';
import {learningHistory,periodStart} from '../modules/shared/learning-history.js';
import {bindSeasons,seasonPanel,seasonSurface} from '../modules/shell/seasons.js';

const url=path=>new URL('/app/'+path,'https://fixture.invalid');

test('only browsing surfaces opt in, including each skills catalogue',()=>{
 assert.equal(seasonSurface(new URL("https://fixture.invalid/app")),true);
 for(const page of ['dashboard','management','reading/general','reading/academic','listening/tests','listening/mcq',
   'speaking','writing?tab=lessons','grammar/lessons','vocabulary/games','video-lessons']){
  assert.equal(seasonSurface(url(page)),true,page);
 }
 for(const page of ['?practice=1','reading/attempts/x','reading/general/x','reading/academic/x','reading/articles/x',
  'reading/retention/session','listening/tests/x','listening/mcq/day/3','listening/attempts/x',
  'speaking/practice','writing/exam/x','writing?tab=typing','vocabulary?tab=revision','vocabulary/games/x',
  'grammar/practice','mocks?attempt=x','video-lessons/abc']){
  assert.equal(seasonSurface(url(page)),false,page);
 }
});

test('season selection is owner-only, clears on practice and follows saved settings',async()=>{
 const h=setup({role:'owner',path:'/app/management'});
 try{
  const {root}=h.ctx;
  root.innerHTML='<div class="la-tutor-sky"></div><main data-shell-main></main><div data-module-dock></div>';
  h.stub({'/api/workspace/season':(_,options)=>options.body??{season:'off'}});
  assert.equal(seasonPanel({...h.ctx,session:{user:{role:'admin'}}}),null);
  const update=bindSeasons(h.ctx,root);update(h.ctx.url);
  root.append(seasonPanel(h.ctx));await tick();
  for(const season of ['winter','summer','spring','autumn','off']){
   h.click(h.q('[data-season-choice='+season+']'));await tick();
   assert.equal(h.qa('.la-weather').length,season==='off'?0:1);
   assert.equal(h.qa('.la-penguin').length,season==='winter'?1:0);
   if(season!=='off'){
    const layer=h.q('.la-weather');
    assert.equal(layer.parentElement,root);
    assert.equal(layer.getAttribute('aria-hidden'),'true');
    assert.equal(layer.querySelectorAll('.la-season-art').length,
     season==='winter'?0:season==='summer'?3:13);
   }
   assert.equal(h.q('[aria-pressed=true]').dataset.seasonChoice,season);
   update(url('speaking/practice'));assert.equal(h.q('.la-weather'),null);
   update(url('writing'));
   const editor=document.createElement('div');editor.dataset.examEditor='';
   h.q('[data-shell-main]').append(editor);await tick();
   assert.equal(h.q('.la-weather'),null);editor.remove();await tick();
   assert.equal(h.qa('.la-weather').length,season==='off'?0:1);
  }
 }finally{h.dispose();}
});

test('a learner receives owner changes on the next poll without interrupting practice',async()=>{
 const h=setup({role:'student',path:'/app/reading/general'});
 try{
  let season='off',poll;
  h.ctx.root.innerHTML='<div class="la-tutor-sky"></div><main data-shell-main></main><div data-module-dock></div>';
  const original=window.setInterval;
  window.setInterval=(fn,delay)=>{assert.equal(delay,60000);poll=fn;return 1;};
  h.stub({'/api/workspace/season':()=>({season})});
  const update=bindSeasons(h.ctx,h.ctx.root);
  window.setInterval=original;
  update(h.ctx.url);await tick();
  assert.equal(seasonPanel(h.ctx),null);
  assert.equal(h.q('.la-weather'),null);
  season='winter';poll();await tick();
  assert.equal(h.q('.la-weather').parentElement,h.ctx.root);
  assert(h.q('.la-penguin'));
  update(url('reading/attempts/x'));
  const count=h.calls.length;
  season='summer';poll();await tick();
  assert.equal(h.calls.length,count);
  assert.equal(h.q('.la-weather'),null);
  assert.equal(h.q('.la-penguin'),null);
  update(h.ctx.url);poll();await tick();
  assert.equal(h.qa('.la-swallow').length,3);
  season='off';poll();await tick();
  assert.equal(h.q('.la-weather'),null);
  assert(h.calls.every(c=>c.method==='GET'));
 }finally{h.dispose();}
});

test('reward badges distinguish tests from drills and stay off history pages',()=>{
 for(const [route,amount] of [['listening/tests',5],['listening/mcq',1],['reading/academic',3],
  ['reading/general',1],['reading/history',0],['listening/history',0]]){
  const h=setup({path:'/app/'+route,role:'student',locale:'uz'});
  try{
   h.ctx.root.append(moduleLayout(h.ctx,[]));
   const badges=h.qa('[data-coin-reward-for]');
   assert.equal(badges.length,Number(!!amount),route);
   if(amount)assert.ok(badges[0].textContent.includes('+'+amount));
   if(route==='reading/academic')assert.equal(badges[0].lastChild.textContent,
    '+3 har bir to‘liq bajarilgan Academic Reading testi uchun');
   assert.equal(h.q('[data-module-section=history]').textContent,'Tarix');
  }finally{h.dispose();}
 }
});

test('Tashkent calendar boundaries and links remain available after filtering',()=>{
 assert.equal(periodStart('week',Date.parse('2026-12-20T19:01Z')),Date.parse('2026-12-20T19:00Z'));
 assert.equal(periodStart('month',Date.parse('2026-12-01T01:00Z')),Date.parse('2026-11-30T19:00Z'));
 const h=setup({role:'student'});
 try{
  h.ctx.root.append(learningHistory(h.ctx,[{title:'A',href:'/app/reading',date:new Date().toISOString()},{title:'B',date:'2000-02-03'}]));
  h.click(h.q('[data-period=month]'));assert.equal(h.qa('.la-history-list .la-history-line').length,1);
  assert.equal(h.q('.la-history-list a').getAttribute('href'),'/app/reading');
  h.click(h.q('[data-period=all]'));assert.equal(h.qa('.la-history-list .la-history-line').length,2);
 }finally{h.dispose();}
});

test('General Reading filters the complete library without replacing the form or fetching each query',async()=>{
 const h=setup({path:'/app/reading/general',role:'student'});
 try{
  const items=['Lake Baikal','Snow'].map((title,i)=>({id:ID(i+1),title,setId:ID(9),passageNo:1,status:'not_started',questionCount:13,suggestedMinutes:20,answeredCount:0}));
  h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname,data:{filter:{},facets:{topics:[],types:[]},library:{items,total:2,page:1,pageCount:1}}}});
  let handle;
  h.ctx.onNavigate=fn=>{handle=fn;};
  h.ctx.navigate=(path,options)=>assert.equal(handle(new URL(path,h.ctx.url),options),true);
  mountGeneral(h.ctx);await tick();
  const input=h.q('[data-reading-search]');input.focus();
  h.input(input,'s');h.input(input,'snOw');h.submit(input.form);
  assert.equal(h.qa('[data-passage]:not([hidden])').length,1);
  assert.equal(document.activeElement,input);assert.equal(h.q('[data-reading-search]'),input);
  assert.equal(h.ctx.url.searchParams.get('q'),'snOw');
  assert.equal(new URL(h.q('[data-reading-status=completed]').href).searchParams.get('q'),'snOw');
  h.click(h.q('[data-reading-search-clear]'));
  assert.equal(h.qa('[data-passage]:not([hidden])').length,2);assert.equal(h.calls.length,1);
 }finally{h.dispose();}
});

test('the plan meter and weekday links follow projected dates, including skipped days and locked tasks',async()=>{
 const plan={state:'active',currentDay:3,completedDays:2,totalDays:7,today:'2026-12-24',
  days:[21,22,24,25,26,28,29].map((date,i)=>({
   day:i+1,date:'2026-12-'+date,minutes:120,status:i<2?'completed':i===2?'active':'locked',
   tasks:['grammar','reading','listening','writing','speaking','vocabulary'].map((kind,slot)=>({
    title:kind,kind,slot,minutes:20,status:i<2?'completed':i===2?'ready':'locked',
    href:i===2?'/app/'+kind:null,
   })),
  }))};
 const h=setup({role:'student',path:'/app'});
 try{
  h.stub({[SEQUENCE_API]:plan});
  mountSequenceDashboard(h.ctx,h.ctx.root);await tick();
  const meter=h.q('.sequence-meter');
  assert.equal(meter.querySelector('strong').textContent,'3');
  assert.equal(meter.querySelector('progress').value,2);
  assert.equal(meter.querySelector('progress').max,7);
  assert.equal(meter.querySelector('circle[fill=white]').getAttribute('transform'),'rotate('+360*(2/7)+' 62 62)');
  assert.equal(h.qa('.sequence-week>*').length,7);
  assert.equal(h.qa('.sequence-week a').length,3);
  assert.equal(h.qa('.sequence-week [data-plan-state=completed]').length,2);
  assert.equal(h.q('.sequence-week [aria-current=date]').textContent,'Thu');
  assert.equal(h.q('.sequence-week a').getAttribute('href'),ASSIGNMENTS_PATH+'-day-1');
  assert.equal(h.q('[data-dashboard-plan-open]').getAttribute('href'),ASSIGNMENTS_PATH);
 }finally{h.dispose();}
 for(const [day,expected] of [[1,1],[6,3],[99,3]]){
  const a=setup({role:'student',path:ASSIGNMENTS_PATH+'-day-'+day});
  try{
   a.stub({[SEQUENCE_API]:plan});
   mountSequenceAssignments(a.ctx,a.ctx.root);await tick();
   assert.equal(a.q('[data-sequence-day][aria-pressed=true]').dataset.sequenceDay,String(expected));
  }finally{a.dispose();}
 }
});

test('winter flakes start outside the active rail and follow width changes',async()=>{
 const h=setup({role:'owner',path:'/app/management'});
 try{
  const {root}=h.ctx;
  root.innerHTML='<aside data-module-sidebar hidden></aside><main data-shell-main><aside class="mw-rail"></aside></main>';
  const rail=h.q('.mw-rail'),study=h.q('[data-module-sidebar]');
  let right=246;
  rail.getBoundingClientRect=()=>({right});
  h.stub({'/api/workspace/season':{season:'winter'}});
  const update=bindSeasons(h.ctx,root);
  update(h.ctx.url);await tick();
  assert.equal(h.q('.la-weather').style.left,'246px');
  right=94;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(h.q('.la-weather').style.left,'94px');
  rail.remove();study.hidden=false;
  study.getBoundingClientRect=()=>({right:192.3});
  update(url('reading'));
  assert.equal(h.q('.la-weather').style.left,'193px');
 }finally{h.dispose();}
});

test('two daily time sources remain distinct and only the ring is capped',async()=>{
 const {dailyMeter}=await import('../modules/study-plan/sequence-view.js');
 const h=setup({role:'student',path:'/app'});
 try{
  const day={minutes:120,tasks:[{status:'completed',minutes:45},{status:'ready',minutes:75}]};
  const timed=dailyMeter(h.ctx,day,2100);
  assert.equal(timed.dataset.timeSource,'timer');
  assert.equal(timed.querySelector('strong').textContent,'29%');
  assert.match(timed.title,/35 \/ 120 min .*85 min/);
  assert.equal(dailyMeter(h.ctx,day,0).querySelector('strong').textContent,'0%');
  assert.equal(dailyMeter(h.ctx,day,7500).querySelector('strong').textContent,'100%');
  assert.match(dailyMeter(h.ctx,day,7500).title,/125 \/ 120 min/);
  assert.match(dailyMeter(h.ctx,day).title,/Planned .*45 \/ 120 min/);
 }finally{h.dispose();}
});

test('all six skills keep the chosen period, ungraded work is distinct from a zero',async()=>{
 const h=setup({role:'student',path:'/app/reading/history'});
 try{
  const keys=['listening','reading','writing','speaking','grammar','vocabulary'];
  const skills=Object.fromEntries(keys.map(k=>[k,{earned:0,possible:0,samples:0}]));
  skills.reading={earned:6,possible:8,samples:1};
  skills.listening={earned:0,possible:5,samples:1};
  let settle;
  h.stub({'/api/learning/history-summary?period=all':()=>new Promise(resolve=>settle=resolve),
   '/api/learning/history-summary?period=week':{skills}});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'reading'}));
  h.click(h.q('[data-period=week]'));await tick();
  settle({skills:{...skills,reading:{earned:1,possible:8,samples:1}}});await tick();
  assert.equal(h.q('.la-history-dial strong').textContent,'75%');
  assert.equal(h.qa('.la-history-skills a').length,6);
  assert.equal(h.q('a[data-skill=listening] strong').textContent,'0%');
  assert.equal(h.q('a[data-skill=speaking] strong').textContent,'—');
  assert.equal(h.q('a[data-skill=vocabulary]').getAttribute('href'),'/app/vocabulary?tab=history&period=week');
 }finally{h.dispose();}
});
