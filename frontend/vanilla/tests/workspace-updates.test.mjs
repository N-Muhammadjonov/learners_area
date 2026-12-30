import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {mountSequenceDashboard,mountSequenceAssignments,SEQUENCE_API,ASSIGNMENTS_PATH} from '../modules/study-plan/sequence-view.js';
import {moduleLayout} from '../modules/shell/module-layout.js';
import {mountGeneral} from '../modules/reading/general.js';
import {learningHistory,periodStart,periodEnd} from '../modules/shared/learning-history.js';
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
 assert.equal(periodEnd('month',Date.parse('2026-11-30T19:00Z')),Date.parse('2026-12-31T19:00Z'));
 assert.equal(periodEnd('month',Date.parse('2028-01-31T19:00Z')),Date.parse('2028-02-29T19:00Z'));
 assert.equal(periodEnd('week',Date.parse('2026-12-27T19:00Z')),Date.parse('2027-01-03T19:00Z'));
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

const historyPath=(skill,period='all')=>'/api/learning/history-summary?period='+period+'&skill='+skill;
const ranges={
 all:{start:null,end:null},
 week:{start:'2026-12-28',end:'2027-01-03'},
 month:{start:'2026-12-01',end:'2026-12-31'}
};
const historyResponse=(skill,earned,possible,samples,period='all')=>({skill,summary:{earned,possible,samples},
 average:{period,...ranges[period],unit:['grammar','vocabulary'].includes(skill)?'practice9':'band',
  value:!samples||skill==='reading'?null:skill==='listening'?5.0:skill==='grammar'?earned*9/possible:earned/samples,
  count:skill==='reading'?0:samples},
 unit:period==='all'?'month':'day',series:samples?[{date:ranges[period].start??'2026-12-01',earned,possible,samples}]:[]});

test('December Listening score remains visible on This month even with an empty current week',async()=>{
 const h=setup({role:'student',path:'/app/listening/history?period=week'});
 try{
  const month=historyResponse('listening',27,40,1,'month');
  month.series[0].date='2026-12-11';month.average.value=6.5;
  const all=historyResponse('listening',67,80,2);
  all.average.value=7.75;
  h.stub({[historyPath('listening','week')]:historyResponse('listening',0,0,0,'week'),
   [historyPath('listening','month')]:month,[historyPath('listening')]:all});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'listening'}));await tick();
  for(const [period,title,range,score] of [
   ['week','Weekly average','Dec 28 – Jan 3','—'],
   ['month','Monthly average','Dec 1 – Dec 31','6.5'],
   ['all','Overall average','All time','7.75'],
   ['week','Weekly average','Dec 28 – Jan 3','—']
  ]){
   h.click(h.q('[data-period='+period+']'));await tick();
   assert.equal(h.q('.la-history-section-label').textContent,title);
   assert.equal(h.q('.la-history-range').textContent,range);
   assert.equal(h.q('.la-history-dial strong').textContent,score);
   if(period==='month'){
    assert.doesNotMatch(h.q('.la-history-focus').textContent,/week|No eligible/i);
    assert.equal(h.q('.la-history-chart-item time').dateTime,'2026-12-11');
   }
  }
 }finally{h.dispose();}
});

test('a weekly payload cannot populate a monthly card even though both have daily charts',async()=>{
 const h=setup({role:'student',path:'/app/listening/history?period=month'});
 try{
  h.stub({[historyPath('listening','month')]:historyResponse('listening',17,40,1,'week')});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'listening'}));await tick();
  assert.ok(h.q('.la-history-unavailable'));
  assert.equal(h.q('.la-history-focus'),null);
 }finally{h.dispose();}
});

test('an open monthly history resets its list, trend and average at Tashkent New Year',async()=>{
 const h=setup({role:'student',path:'/app/listening/history?period=month'});
 const realNow=Date.now;
 try{
  let now=Date.parse('2026-12-31T18:59:59Z'),timer;
  Date.now=()=>now;
  window.setTimeout=(fn,delay)=>{timer={fn,delay};return 1;};
  window.clearTimeout=()=>{timer=null;};
  const december=historyResponse('listening',17,40,1,'month');
  const january=historyResponse('listening',0,0,0,'month');
  Object.assign(january.average,{start:'2027-01-01',end:'2027-01-31'});
  const reports=[december,january];
  h.stub({[historyPath('listening','month')]:()=>reports.shift()});
  h.ctx.root.append(learningHistory(h.ctx,[{date:'2026-12-11',title:'Listening test'}],{skill:'listening'}));
  await tick();
  assert.equal(h.q('.la-history-dial strong').textContent,'5.0');
  assert.equal(h.qa('.la-history-list .la-history-line').length,1);
  assert.equal(timer.delay,2000);
  now+=timer.delay;timer.fn();await tick();
  assert.equal(h.q('.la-history-range').textContent,'Jan 1 – Jan 31');
  assert.equal(h.q('.la-history-dial strong').textContent,'—');
  assert.ok(h.q('.la-history-empty-chart'));
  assert.equal(h.qa('.la-history-list .la-history-line').length,0);
  assert.ok(timer.delay>0&&timer.delay<=2147483647);
  h.controller.abort();
  assert.equal(timer,null);
 }finally{Date.now=realNow;h.dispose();}
});

test('history scopes the request and ignores an older period response',async()=>{
 const h=setup({role:'student',path:'/app/reading/history'});
 try{
  let settle;
  h.stub({[historyPath('reading')]:()=>new Promise(resolve=>settle=resolve),
   [historyPath('reading','week')]:historyResponse('reading',6,8,1,'week')});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'reading'}));
  h.click(h.q('[data-period=week]'));await tick();
  settle(historyResponse('reading',1,8,1));await tick();
  assert.equal(h.q('.la-history-dial strong').textContent,'—');
  assert.equal(h.q('.la-history-grid').dataset.historySkill,'reading');
  assert.equal(h.qa('.la-history-chart-item').length,1);
  assert.equal(h.q('.la-history-chart-value').textContent,'75%');
  assert.equal(h.q('[data-period=week]').getAttribute('aria-pressed'),'true');
  assert.equal(h.q('.la-history-skills'),null);
  assert.equal(h.q('.la-insights [data-skill=listening]'),null);
 }finally{h.dispose();}
});

for(const [skill,earned,possible,samples,expected,metric] of [
 ['listening',17,40,1,'43%','17 / 40'],['reading',13,20,2,'65%','13 / 20'],
 ['writing',13,18,2,'72%','6.5 / 9'],['speaking',7.5,9,1,'83%','7.5 / 9'],
 ['grammar',0,4,4,'0%','0 / 4'],['vocabulary',0,0,0,'—','—']
])test('isolated history data and meaningful denominator for '+skill,async()=>{
 const h=setup({role:'student',path:'/app/'+skill});
 try{
  h.stub({[historyPath(skill)]:historyResponse(skill,earned,possible,samples)});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill}));await tick();
  assert.equal(h.q('.la-history-dial strong').textContent,
   {listening:'5.0',reading:'—',writing:'6.5',speaking:'7.5',grammar:'0.0',vocabulary:'—'}[skill]);
  assert.doesNotMatch(h.q('.la-history-focus').textContent,/%/);
  assert.equal(h.q('.la-history-dial small').textContent,['grammar','vocabulary'].includes(skill)?'Practice score':'IELTS Band');
  if(samples){
   assert.equal(h.q('.la-history-chart-value').textContent,expected);
   assert.equal(h.q('.la-history-chart-item small').textContent,metric);
  }
  assert.equal(h.q('.la-history-grid').dataset.historySkill,skill);
  assert.deepEqual([...h.qa('.la-insights [data-skill]')].map(n=>n.dataset.skill),[skill,skill]);
  assert.equal(h.qa('.la-history-kpi').length,samples?2:0);
  assert.equal(h.qa('.la-history-chart-item').length,samples?1:0);
  assert.equal(Boolean(h.q('.la-history-empty-chart')),!samples);
  assert.equal(h.q('.la-history-skills'),null);
  assert.equal(h.qa('.la-insights a').length,0);
 }finally{h.dispose();}
});

test('history rejects a response for the wrong module without hiding attempt rows',async()=>{
 const h=setup({role:'student',path:'/app/reading/history'});
 try{
  h.stub({[historyPath('reading')]:historyResponse('listening',4,5,1)});
  h.ctx.root.append(learningHistory(h.ctx,[{title:'My passage',date:'2026-12-01',result:'4 / 5',status:'Completed',rate:80}],{skill:'reading'}));await tick();
  assert.ok(h.q('.la-history-unavailable'));
  assert.match(h.q('.la-history-list').textContent,/My passage/);
  assert.equal(h.q('.la-history-grid'),null);
 }finally{h.dispose();}
});


test('scoped history keeps Russian labels and avoids fabricated empty scores',async()=>{
 const h=setup({role:'student',path:'/app/writing/history'});
 try{
  h.ctx.uiLocale='ru';h.stub({[historyPath('writing')]:historyResponse('writing',0,0,0)});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'writing'}));await tick();
  assert.match(h.q('.la-history-trend').textContent,/Динамика результатов/);
  assert.match(h.q('.la-history-empty-chart').textContent,/Нет оценённых результатов/);
  assert.equal(h.q('.la-history-dial strong').textContent,'—');
 }finally{h.dispose();}
});

test('a busy month shows every scored day and calculates change before rounding',async()=>{
 const h=setup({role:'student',path:'/app/listening/history?period=month'});
 try{
  const series=Array.from({length:31},(_,i)=>({
   date:'2026-12-'+String(i+1).padStart(2,'0'),earned:i===30?2:1,possible:3,samples:1
  }));
  h.stub({[historyPath('listening','month')]:{skill:'listening',unit:'day',series,average:{period:'month',...ranges.month,unit:'band',value:6.25,count:2},summary:{earned:32,possible:93,samples:31}}});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'listening'}));await tick();
  assert.equal(h.qa('.la-history-chart-item').length,31);
  assert.equal(h.q('.la-history-chart-item time').dateTime,'2026-12-01');
  assert.equal(h.q('[data-direction=up] strong').textContent,'+33.3 pp');
  assert.equal(h.q('.la-history-dial strong').textContent,'6.25');
  assert.equal(h.qa('.la-history-kpi').length,4);
 }finally{h.dispose();}
});

test('practice rows from a different module cannot replace a scoped result',async()=>{
 const {practiceHistory}=await import('../modules/shared/learning-history.js');
 const h=setup({role:'student',path:'/app/grammar?tab=history'});
 try{
  h.stub({[historyPath('grammar')]:historyResponse('grammar',1,2,2),
   '/api/learning/history/grammar?period=all&page=1':{skill:'vocabulary',more:false,rows:[{title:'Wrong topic pack'}]}});
  h.ctx.root.append(practiceHistory(h.ctx,'grammar'));await tick();
  assert.ok(h.q('.la-history-list [role=alert]'));
  assert.doesNotMatch(h.ctx.root.textContent,/Wrong topic pack/);
  assert.equal(h.q('.la-history-dial strong').textContent,'4.5');
 }finally{h.dispose();}
});

test('speaking keeps the selected period across pages and reloads recordings for that page',async()=>{
 const {mount}=await import('../modules/speaking/history.js');
 const h=setup({role:'student',path:'/app/speaking/history?period=week'});
 try{
  const page=n=>{
   const route='/app/speaking/history?period=week&page='+n;
   return {['/api/frontend/view?route='+encodeURIComponent(route)]:{version:1,route,data:{
    kind:'speaking_history',more:n===1,attempts:[{id:ID(n+10),part:'part1',status:'submitted',submittedAt:'2026-12-29T06:00:00Z',
     recordingObjectKey:'archive/sample'+n+'.webm',prompt:{topic:'Speaking #'+n}}],evaluations:{}
   }}};
  };
  h.stub({...page(1),...page(2),[historyPath('speaking','week')]:historyResponse('speaking',7,9,1,'week')});
  mount(h.ctx);await tick();
  assert.match(h.q('.la-history-list').textContent,/Speaking #1/);
  h.click(h.q('.la-history-pages button'));await tick();
  assert.match(h.q('.la-history-list').textContent,/Speaking #2/);
  assert.equal(h.q('audio').getAttribute('src'),'/api/resources/archive/sample2.webm');
  assert.equal(h.q('[data-period=week]').getAttribute('aria-pressed'),'true');
  assert.equal(h.calls.filter(x=>x.path.includes('history-summary')).length,1);
  assert.equal(h.q('.la-history-dial strong').textContent,'7.0');
  h.q('audio').pause=()=>{};
 }finally{h.dispose();}
});

test('type bars use individual verdict counts, keep zeros and share the existing trend',async()=>{
 const h=setup({role:'student',path:'/app/listening/history'});
 try{
  const data=historyResponse('listening',27,40,1);
  data.average.value=6.5;
  data.questionTypes=[{type:'mcq_single',correct:18,total:20},{type:'matching',correct:9,total:12},{type:'map_labeling',correct:0,total:8}];
  h.stub({[historyPath('listening')]:data,[historyPath('listening','week')]:historyResponse('listening',0,0,0,'week')});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'listening'}));await tick();
  assert.equal(h.q('.la-history-dial strong').textContent,'6.5');
  assert.deepEqual(h.qa('.la-types-list strong').map(el=>el.textContent),['90%','75%','0%']);
  assert.deepEqual(h.qa('.la-types-track i').map(el=>el.style.width),['90%','75%','0%']);
  assert.equal(h.q('[data-format=matching] small').textContent,'9 / 12');
  assert.equal(h.q('.la-history-trend-header p').textContent,'Correct answers · 27 / 40 · 68%');
  h.click(h.q('.la-types-toggle'));
  assert.equal(h.q('.la-history-chart-value').textContent,'68%');
  h.click(h.q('.la-types-toggle'));
  assert.equal(h.qa('.la-types-list li').length,3);
  assert.equal(h.calls.length,1);
  h.click(h.q('[data-period=week]'));await tick();
  assert.ok(h.q('.la-history-empty-chart'));
  assert.equal(h.q('.la-types-list'),null);
 }finally{h.dispose();}
});

test('Reading localizes partial evidence and never invents a type for ungraded history',async()=>{
 const h=setup({role:'student',path:'/app/reading/history'});
 try{
  h.ctx.uiLocale='ru';
  const full=historyResponse('reading',8,10,1);
  full.questionTypes=[{type:'matching_headings',correct:4,total:5}];
  const week=historyResponse('reading',3,4,1,'week');
  week.questionTypes=[];
  h.stub({[historyPath('reading')]:full,[historyPath('reading','week')]:week});
  h.ctx.root.append(learningHistory(h.ctx,[],{skill:'reading'}));await tick();
  assert.match(h.q('.la-types-list').textContent,/Подбор заголовков/);
  assert.match(h.q('.la-types-note').textContent,/5 \/ 10/);
  h.click(h.q('[data-period=week]'));await tick();
  assert.equal(h.q('.la-types-list'),null);
  assert.match(h.q('.la-types-note').textContent,/недоступны/);
  assert.equal(h.q('.la-history-chart-value').textContent,'75%');
 }finally{h.dispose();}
});
