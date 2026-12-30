// Real authenticated router with isolated synthetic module-specific data.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {fixtureSession,publicPolicy,testId,viewFixture} from './fixtures.mjs';
const root=path.resolve(fileURLToPath(new URL('../',import.meta.url))),origin='http://la-history-fixture.local';
const kinds=['listening','reading','writing','speaking','grammar','vocabulary'];
const routeOf=kind=>'/app/'+kind+(['grammar','vocabulary'].includes(kind)?'?tab=history':'/history');
const bands={listening:6.5,reading:null,writing:6.5,speaking:8,grammar:0,vocabulary:7.9};
const values={listening:[27,40,1],reading:[7,10,1],writing:[6.5,9,1],speaking:[8,9,1],grammar:[0,4,4],vocabulary:[7,8,8]};
const names={listening:'Listening test fixture',reading:'Reading passage fixture',writing:'Writing task fixture',speaking:'Speaking topic fixture',grammar:'Sentence boundaries fixture',vocabulary:'Travel topic pack fixture'};
const date='2026-12-11T06:00:00Z';
const attempt=(score,totalQuestions)=>({id:testId,status:'completed',score,totalQuestions,submittedAt:date});
function historyView(kind){
 if(kind==='listening')return {rows:[{attempt:attempt(27,40),test:{title:names[kind]}}]};
 if(kind==='reading')return {rows:[{attempt:attempt(7,10),passage:{title:names[kind]}}]};
 if(kind==='writing')return {rows:[{submission:{id:testId,status:'evaluated',wordCount:270,submittedAt:date},prompt:{taskType:'task2',category:names[kind]},evaluation:{overallEstimate:6.5}}]};
 if(kind==='speaking')return {kind:'speaking_history',attempts:[{id:testId,part:'part1',status:'submitted',submittedAt:date,prompt:{topic:names[kind]},recordingDurationMs:90000}],evaluations:{[testId]:{overallEstimate:8,confidence:.7,criteria:[],processedInMs:12}}};
 return viewFixture('/app/'+kind);
}
function summary(kind,period){
 const [earned,possible,samples]=values[kind];
 // Make the selected period visibly different without introducing other module data.
 const count=period==='all'?12:period==='month'?1:0,unit=period==='all'?'month':'day';
 const variation=[-.7,-.45,-.55,-.2,-.25,.1,-.1,.15,.2,.08,.3,0];
 const series=Array.from({length:count},(_,i)=>({
  date:count===1?'2026-12-11':'2026-'+String(i+1).padStart(2,'0')+'-01',
  earned:count===1?earned:Math.min(possible,Math.max(0,Math.round((earned+(earned||1)*variation[i])*(['writing','speaking'].includes(kind)?2:1))/(['writing','speaking'].includes(kind)?2:1))),possible,samples}));
 const [start,end]={week:['2026-12-28','2027-01-03'],month:['2026-12-01','2026-12-31'],all:[null,null]}[period];
 const average={period,start,end,unit:['grammar','vocabulary'].includes(kind)?'practice9':'band',
  value:count?bands[kind]:null,count:bands[kind]==null?0:samples*count};
 const formats={
  listening:[['mcq_single',9,10],['matching',7,8],['note_completion',6,10],['map_labeling',3,6],['short_answer',2,6]],
  reading:[['matching_headings',2,2],['true_false_not_given',2,2],['summary_completion',1,1],
    ['matching_sentence_endings',1,2],['multiple_choice',1,2],['matching_features',0,1]]
 };
 const questionTypes=formats[kind]&&(period==='week'?[]:formats[kind].map(([type,correct,total])=>({type,correct,total})));
 return {skill:kind,unit,average,questionTypes,summary:{earned:series.reduce((sum,row)=>sum+row.earned,0),possible:possible*count,samples:samples*count},series};
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
try{
 for(const [width,theme,locale] of [[320,'night','uz'],[390,'day','en'],[1440,'night','en']]){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<800,hasTouch:width<800,reducedMotion:'reduce',serviceWorkers:'block'});
  const calls=[];
  await context.addCookies([{name:'la_locale',value:locale,url:origin},{name:'la_theme',value:theme,url:origin}]);
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=u.pathname,send=json=>route.fulfill({json});
   if(u.origin!==origin)return route.abort();
   if(p==='/api/frontend/public')return send(publicPolicy);
   if(p==='/api/frontend/session')return send(fixtureSession());
   if(p==='/api/frontend/view'){
    const url=u.searchParams.get('route')??'',kind=url.split('/')[2]?.split('?')[0];
    return send({version:1,route:url,region:u.searchParams.get('region')??undefined,data:kinds.includes(kind)?historyView(kind):viewFixture(url.split('?')[0])});
   }
   if(p==='/api/learning/history-summary'){
    const kind=u.searchParams.get('skill'),period=u.searchParams.get('period');
    calls.push({kind,period});assert.ok(kinds.includes(kind));return send(summary(kind,period));
   }
   if(p==='/api/learning/history/grammar')return send({skill:'grammar',rows:[{title:names.grammar,date,result:'incorrect',count:null,stage:null,exercise:null}],more:false});
   if(p==='/api/learning/history/vocabulary')return send({skill:'vocabulary',rows:[{kind:'pack',title:names.vocabulary,date,count:8,graded:8,correct:7},{kind:'folder',title:'Class list.xlsx',date,count:4,graded:0,correct:0}],more:false});
   if(p==='/api/workspace/season')return send({season:'off'});
   if(p==='/api/auth/state')return send({ok:true,role:'student',accountStatus:'active',expiresAt:Math.floor(Date.now()/1000)+3600});
   if(p==='/api/notifications')return send({notifications:[],unread:0});
   if(p.startsWith('/api/'))return route.fulfill({status:503,json:{error:'fixture_not_configured'}});
   const name=p==='/app'||p.startsWith('/app/')?'index.html':p.slice(1),file=path.resolve(root,name);
   if(!file.startsWith(root+path.sep)||!await fs.stat(file).then(s=>s.isFile(),()=>false))return route.fulfill({status:404});
   return route.fulfill({path:file});
  });
  const page=await context.newPage();page.setDefaultTimeout(20000);
  await page.clock.setFixedTime(new Date('2026-12-30T06:00:00Z'));
  try{
   for(const kind of kinds){
    await page.goto(origin+routeOf(kind));
    const host=page.locator('.la-history');await host.waitFor();
    const chart=host.locator('[data-history-skill]');await chart.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const rating=bands[kind]===null?'—':bands[kind].toFixed(1);
    assert.equal(await chart.getAttribute('data-history-skill'),kind);
    assert.equal(await chart.locator('.la-history-dial strong').textContent(),rating);
    assert.doesNotMatch(await chart.locator('.la-history-focus').textContent(),/%/);
    assert.equal(await chart.locator('.la-history-focus').getAttribute('data-average-period'),'all');
    assert.equal(await chart.locator('.la-history-focus').getAttribute('data-average-unit'),['grammar','vocabulary'].includes(kind)?'practice9':'band');
    assert.deepEqual(await chart.locator('[data-skill]').evaluateAll(e=>e.map(n=>n.dataset.skill)),[kind,kind]);
    const objective=kind==='listening'||kind==='reading';
    if(objective){
     assert.equal(await chart.locator('.la-types-list li:visible').count(),5);
     await chart.locator('.la-types-toggle').click();
    }else assert.equal(await chart.locator('.la-types-toggle').count(),0);
    assert.equal(await chart.locator('.la-history-chart-item').count(),12);
    assert.equal(await chart.locator('.la-history-kpi').count(),4);
    assert.equal(await chart.locator('.la-history-chart-fill').last().evaluate(n=>n.getBoundingClientRect().height>0),kind!=='grammar');
    assert.equal(await chart.locator('.la-history-skills').count(),0);
    assert.match(await host.locator('.la-history-list').textContent(),new RegExp(names[kind]));
    if(kind==='vocabulary')assert.match(await host.locator('.la-history-list').textContent(),/Class list\.xlsx/);
    if(kind==='writing')assert.match(await host.locator('.la-history-list').textContent(),/6\.5 \/ 9/);
    if(kind==='speaking')assert.match(await host.locator('.la-history-list').textContent(),/8\.0 \/ 9/);
    const geometry=await host.evaluate(el=>{
     const dial=el.querySelector('.la-history-dial>div');
     if(dial.scrollWidth>dial.clientWidth+1||dial.scrollHeight>dial.clientHeight+1)throw Error('average score overflow');
     const b=el.getBoundingClientRect(),inner=el.querySelector('.la-history-chart'),cont=inner.getBoundingClientRect(),card=el.querySelector('.la-history-trend').getBoundingClientRect();
     return {hostFit:b.left>=-1&&b.right<=innerWidth+1,chartFits:cont.left>=card.left&&cont.right<=card.right+1,
      noCardOverflow:[...el.querySelectorAll('.la-history-focus,.la-history-trend,.la-history-kpi,.la-history-panel')].every(x=>x.scrollWidth<=x.clientWidth+1),
      overflows:[...el.querySelectorAll('.la-history-focus,.la-history-trend,.la-history-kpi,.la-history-panel')].filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>({class:x.className,scroll:x.scrollWidth,client:x.clientWidth})),
      noPageOverflow:document.body.scrollWidth<=innerWidth+1,scroll:inner.scrollWidth>inner.clientWidth};
    });
    if(process.env.HISTORY_SHOTS)await host.screenshot({path:path.join(process.env.HISTORY_SHOTS,kind+'-'+width+'.png')});
    assert.ok(geometry.hostFit&&geometry.chartFits&&geometry.noCardOverflow&&geometry.noPageOverflow,JSON.stringify({width,kind,geometry}));
    if(width===320){
     assert.equal(geometry.scroll,true);
     const barList=chart.locator('.la-history-chart');
     await page.waitForFunction(()=>{const el=document.querySelector('.la-history-chart');return el.scrollWidth-el.scrollLeft-el.clientWidth<=1;});
     const older=chart.locator('.la-history-browse button').first();
     await older.click();
     assert.ok(await barList.evaluate(el=>el.scrollLeft+el.clientWidth<el.scrollWidth));
    }
    if(width===1440)assert.equal(geometry.scroll,false);
    const lastRow=host.locator('.la-history-list .la-history-line').last();
    await lastRow.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    const reachable=await lastRow.evaluate(el=>{
     const row=el.getBoundingClientRect(),dock=document.querySelector('[data-module-dock]')?.getBoundingClientRect();
     return row.top>=-1&&row.bottom<=(dock&&dock.top>0?dock.top:innerHeight)+1;
    });
    assert.equal(reachable,true,kind+' final history row must be reachable above the dock');
    await host.locator('[data-period=week]').click();
    await chart.locator('[data-average-period=week]').waitFor();
    assert.deepEqual(calls.at(-1),{kind,period:'week'});
    assert.equal(await chart.locator('.la-history-dial strong').textContent(),'—');
    assert.equal(await chart.locator('.la-history-section-label').textContent(),locale==='uz'?'Haftalik o‘rtacha':'Weekly average');
    assert.equal(await chart.locator('.la-history-empty-chart').count(),1);
    await host.locator('[data-period=month]').click();
    await chart.locator('[data-average-period=month]').waitFor();
    assert.deepEqual(calls.at(-1),{kind,period:'month'});
    assert.equal(await chart.locator('.la-history-section-label').textContent(),locale==='uz'?'Oylik o‘rtacha':'Monthly average');
    assert.equal(await chart.locator('.la-history-range').textContent(),locale==='uz'?'1 Dek – 31 Dek':'Dec 1 – Dec 31');
    if(objective){
     const toggle=chart.locator('.la-types-toggle'),size=calls.length;
     assert.equal(await chart.locator('.la-types-list strong').first().textContent(),kind==='reading'?'100%':'90%');
     if(kind==='reading'){
      await chart.locator('.la-types-more').click();
      assert.equal(await chart.locator('.la-types-list li:visible').count(),6);
      assert.equal(await chart.locator('.la-types-list strong').last().textContent(),'0%');
     }
     assert.ok(await chart.evaluate(el=>[el,...el.querySelectorAll('.la-types-list li,.la-types-caption,.la-types-toggle')]
      .every(x=>x.scrollWidth<=x.clientWidth+1)));
     if(process.env.HISTORY_SHOTS)await chart.screenshot({path:path.join(process.env.HISTORY_SHOTS,'types-'+kind+'-'+width+'.png')});
     await toggle.click();
     assert.equal(calls.length,size);
    }
    assert.equal(await chart.locator('.la-history-chart-item time').getAttribute('datetime'),'2026-12-11');
    assert.equal(await chart.locator('.la-history-single').count(),1);
    assert.equal(await chart.locator('.la-history-kpi').count(),2);
    assert.ok(await chart.locator('.la-history-chart-value').evaluate(el=>{
     const text=el.getBoundingClientRect(),parent=el.closest('.la-history-chart').getBoundingClientRect();
     return text.height<=parent.height+1&&text.top>=parent.top-1&&text.bottom<=parent.bottom+1&&text.right<=parent.right+1&&el.scrollWidth<=el.clientWidth+1;
    }),kind+' must fit single score on one line');
    if(process.env.HISTORY_SHOTS&&kind==='listening')await chart.screenshot({path:path.join(process.env.HISTORY_SHOTS,'single-'+width+'.png')});
    const monthly=summary(kind,'month').summary;
    assert.equal(await chart.locator('.la-history-dial strong').textContent(),rating);
    assert.equal(await chart.locator('.la-history-chart-value').textContent(),Math.round(100*monthly.earned/monthly.possible)+'%');
    console.log('module history',kind,width,theme,rating,'passed');
   }
  }finally{await context.close();}
 }
}finally{await browser.close();}
