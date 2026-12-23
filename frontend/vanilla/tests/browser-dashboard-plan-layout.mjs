import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {fixtureSession,publicPolicy,viewFixture} from './fixtures.mjs';
const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin='http://learners-area-fixture.local';
const kinds=['grammar','reading','listening','writing','speaking','vocabulary'];
const titles=['Grammar — Writing foundation: correct five fragments or run-ons, then write your own examples','Reading — Passage 3: Review errors and read evidence carefully','Listening — Listening Test 12','Writing foundation: Sentence boundaries — correct five fragments or run-ons, then write your own examples','Speaking — 040. Neighbours: record every question in the topic, transcribe and fix key errors','Vocabulary — revise the topic pack and complete ten verified recalls'];
const sequence={state:'active',totalDays:30,currentDay:1,completedDays:0,today:'2026-11-01',days:Array.from({length:30},(_,i)=>({day:i+1,date:'2026-11-'+String(i+1).padStart(2,'0'),status:i?'locked':'active',minutes:120,tasks:kinds.map((kind,slot)=>({kind,slot,title:titles[slot],minutes:20,status:i?'locked':'ready',href:i?null:'/app/'+kind}))}))};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
try{
 for(const [width,theme] of [[1440,'night'],[1100,'day'],[390,'night']]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
  try{
   await context.addCookies([{name:'la_locale',value:'en',url:origin},{name:'la_theme',value:theme,url:origin}]);
   await context.route('**/*',async route=>{
    const u=new URL(route.request().url()),p=u.pathname;
    if(u.origin!==origin)return route.abort();
    if(p==='/api/frontend/public')return route.fulfill({json:publicPolicy});
    if(p==='/api/frontend/session')return route.fulfill({json:fixtureSession()});
    if(p==='/api/frontend/view'){const key=u.searchParams.get('route');return route.fulfill({json:{version:1,route:key,region:u.searchParams.get('region')??undefined,data:viewFixture(key.split('?')[0])}});}
    if(p==='/api/study-plan/monthly/sequence')return route.fulfill({json:sequence});
    if(p==='/api/auth/state')return route.fulfill({json:{ok:true,role:'student',accountStatus:'active',expiresAt:Math.floor(Date.now()/1000)+3600}});
    if(p==='/api/notifications')return route.fulfill({json:{notifications:[],unread:0}});
    if(p.startsWith('/api/'))return route.fulfill({status:503,json:{error:'fixture_not_configured'}});
    const file=path.resolve(root,p==='/'||p==='/app'||p.startsWith('/app/')?'index.html':p.slice(1));
    if(!file.startsWith(root+path.sep)||!await fs.stat(file).then(st=>st.isFile(),()=>false))return route.fulfill({status:404});
    return route.fulfill({path:file});
   });
   const page=await context.newPage();
   await page.goto(origin+'/app',{waitUntil:'domcontentloaded'});
   await page.locator('[data-daily-evidence] li').last().waitFor();
   await page.waitForFunction(()=>document.querySelector('link[data-study-sequence-css]')?.sheet);
   const geometry=await page.locator('[data-daily-evidence]').evaluate(node=>{
     const ul=node.querySelector('ul');
     const rows=[...ul.querySelectorAll('li')].map(li=>{
       const entry=li.firstElementChild, text=entry.querySelector('span'), time=entry.querySelector('small');
       return {width:text.getBoundingClientRect().width,height:text.getBoundingClientRect().height,font:parseFloat(getComputedStyle(text).fontSize),textOverflow:text.scrollWidth>text.clientWidth+1,timeFits:time.getBoundingClientRect().right<=entry.getBoundingClientRect().right+1,top:li.getBoundingClientRect().top,left:li.getBoundingClientRect().left};
     });
     return {columns:getComputedStyle(ul).gridTemplateColumns,rows,overflow:document.documentElement.scrollWidth>innerWidth+1};
   });
   console.log(width,theme,JSON.stringify(geometry));
   if(process.env.DASHBOARD_SHOTS){
    await page.screenshot({path:process.env.DASHBOARD_SHOTS+'/dashboard-plan-'+width+'.png'});
    await page.locator('[data-dashboard-daily-card]').scrollIntoViewIfNeeded();
    await page.screenshot({path:process.env.DASHBOARD_SHOTS+'/daily-card-'+width+'.png'});
   }
   assert.equal(geometry.rows.length,6);
   assert.equal(await page.locator('[data-dashboard-daily-card] [data-daily-evidence]').count(),1);
   assert.equal(await page.locator('.sequence-dashboard-card [data-daily-evidence]').count(),0,'Long tasks no longer inflate the compact top row');
   const skills=page.locator('[data-dashboard-skills] a[data-skill]');
   assert.equal(await skills.count(),6);
   assert.equal(await page.locator('.la-dashboard-hero-actions a[href="/app/assignments#study-plan-30"]').count(),1);
   assert.equal(await page.locator('.la-dashboard-hero-actions a[href="/app/riwi"]').count(),1);
   assert.equal(await skills.filter({hasText:'Grammar'}).getAttribute('href'),'/app/grammar');
   assert.equal(await skills.filter({hasText:'Vocabulary'}).getAttribute('href'),'/app/vocabulary');
   assert.equal(new Set(geometry.rows.map(row=>row.left)).size,1,'The dashboard list must not squeeze long titles into two narrow columns');
   assert(geometry.rows.every(row=>row.width>=110&&row.height/row.font<=9&&!row.textOverflow&&row.timeFits),'Each full task name and duration must remain legible without horizontal clipping or excessive wrapping');
   assert.equal(geometry.overflow,false);
  }finally{await context.close();}
 }
}finally{await browser.close();}
