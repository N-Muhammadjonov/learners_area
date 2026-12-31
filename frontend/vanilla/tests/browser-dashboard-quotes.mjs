import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {fixtureSession,publicPolicy,testId,viewFixture} from './fixtures.mjs';

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin='http://learners-area-fixture.local';
const testUrl='/app/listening/tests/'+testId;
const kinds=['grammar','reading','listening','writing','speaking','vocabulary'];
const sequence={state:'active',totalDays:30,currentDay:1,completedDays:0,today:'2026-11-01',
 days:Array.from({length:30},(_,i)=>({
  day:i+1,date:'2026-11-'+String(i+1).padStart(2,'0'),status:i?'locked':'active',minutes:120,
  tasks:kinds.map((kind,slot)=>({kind,slot,title:'Fixture '+kind,minutes:20,
   status:i?'locked':'ready',href:i?null:'/app/'+kind})),
 }))};

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
async function compareState(theme,width,preference){
 const context=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,reducedMotion:preference,
  serviceWorkers:'block'});
 try{
  await context.addCookies([{name:'la_locale',value:'uz',url:origin},{name:'la_theme',value:theme,url:origin}]);
  // Observe short-lived phases from initial mount, rather than relying on the
  // automation process to catch the author's brief typing window in real time.
  await context.addInitScript(()=>{
   const seen=window.__quoteObservation={phases:[],wordLengths:[],authorLengths:[]};
   new MutationObserver(()=>{
    const card=document.querySelector('[data-daily-quote]');if(!card)return;
    const phase=card.dataset.reveal;if(phase&&!seen.phases.includes(phase))seen.phases.push(phase);
    for(const [selector,visited] of [['blockquote .daily-written',seen.wordLengths],['figcaption .daily-written',seen.authorLengths]]){
     const length=card.querySelector(selector)?.textContent.length;if(length!=null&&!visited.includes(length))visited.push(length);
    }
   }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-reveal'],characterData:true});
  });
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.origin!==origin)return route.abort();
   if(p==='/api/study-time/today')return route.fulfill({json:{studentId:fixtureSession().session.user.id,seconds:2100}});
   if(p==='/api/frontend/public')return route.fulfill({json:publicPolicy});
   if(p==='/api/frontend/session'){const data=fixtureSession();data.session.user.name='Nurmuhammad';return route.fulfill({json:data});}
   if(p==='/api/frontend/view'){
    const key=url.searchParams.get('route');
    const data=key===testUrl?{kind:'locked'}:viewFixture(key.split('?')[0]);
    return route.fulfill({json:{version:1,route:key,region:url.searchParams.get('region')??undefined,data}});
   }
   if(p==='/api/study-plan/monthly/sequence')return route.fulfill({json:sequence});
   if(p==='/api/auth/state')return route.fulfill({json:{ok:true,role:'student',accountStatus:'active',expiresAt:Math.floor(Date.now()/1000)+3600}});
   if(p==='/api/notifications')return route.fulfill({json:{notifications:[],unread:0}});
   if(p.startsWith('/api/'))return route.fulfill({status:503,json:{error:'fixture_not_configured'}});
   const name=p==='/'||p==='/app'||p.startsWith('/app/')?'index.html':p.slice(1);
   const file=path.resolve(root,name);
   if(!file.startsWith(root+path.sep)||!await fs.stat(file).then(stat=>stat.isFile(),()=>false))return route.fulfill({status:404});
   return route.fulfill({path:file});
  });
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror',error=>console.error(error.message));
  await page.goto(origin+'/app');
  const hero=page.locator('.la-dashboard-hero'),quote=hero.locator('[data-daily-quote]');
  await quote.waitFor({state:'attached'});
  await page.locator('.sequence-dials').waitFor();
  assert.equal(await hero.locator('.la-eyebrow').count(),0);
  assert.equal(await hero.locator('h1').textContent(),'Xush kelibsiz, Nurmuhammad');
  assert.equal(await hero.locator('.la-dashboard-hero-actions a').count(),2);
  const img=hero.locator('.la-dashboard-companion img');
  // Infinite animated images may keep decode() pending in headless Chromium.
  // Verify a loaded real image and the selected source instead of timing out on
  // the decoder promise, then compare rendered frames below.
  await page.waitForFunction(()=>{const node=document.querySelector('.la-dashboard-companion img');return node?.complete&&node.naturalWidth>0;});
  const initial=await quote.textContent();
  if(preference==='no-preference'){
   await page.waitForFunction(()=>window.__quoteObservation?.wordLengths.some(n=>n>0));
   assert.match(await img.evaluate(i=>i.currentSrc),/idle-motion\.(avif|webp)/);
  }
  await page.waitForSelector('[data-reveal=done]',{timeout:45000});
  assert.equal(await quote.textContent(),initial);
  if(preference==='no-preference'){
   const observation=await page.evaluate(()=>window.__quoteObservation);
   assert.deepEqual(observation.phases,['words','author','done']);
   assert.ok(observation.wordLengths.filter(n=>n>0).length>1&&observation.authorLengths.filter(n=>n>0).length>1,JSON.stringify(observation));
   await page.locator('#root[data-riwi-entry-pending]').waitFor({state:'detached'});
   const first=await img.screenshot();
   await page.waitForTimeout(560);
   const second=await img.screenshot();
   assert.notDeepEqual(first,second,'RIWI must display changing animation frames, not a still');
  }else assert.match(await img.evaluate(i=>i.currentSrc),/\/idle\.webp$/);
  await page.reload();
  await quote.waitFor({state:'attached'});
  assert.equal(await quote.getAttribute('data-reveal'),'done');
  assert.equal(await quote.textContent(),initial);
  await page.locator('.sequence-dials').waitFor();
  await page.locator('#root[data-riwi-entry-pending]').waitFor({state:'detached'});
  await page.evaluate(()=>document.fonts.ready);
  for(const size of (width===390?[320,360,390,430,650,651,768]:[921,1024,1280,1440,1728])){
   await page.setViewportSize({width:size,height:900});
   const result=await page.evaluate(async()=>{
    const {quotes,quoteCard,quoteFor}=await import('/modules/dashboard-quotes.js');
    const hero=document.querySelector('.la-dashboard-hero');
    const actions=hero.querySelector('.la-dashboard-hero-actions');
    const mascot=hero.querySelector('.la-dashboard-companion');
    const failures=[];
    const box=n=>n.getBoundingClientRect();
    const inside=(r,p)=>r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1;
    for(const lang of ['en','uz','ru'])for(let i=0;i<quotes.length;i++){
     const pair=quoteFor('layout',Date.UTC(2026,0,1+i),lang).entry;
     const {card,reveal,length}=quoteCard(pair,lang);
     hero.querySelector('[data-daily-quote]').replaceWith(card);
     const rect=box(card);
     if(!inside(rect,box(hero))||rect.top<box(actions).bottom-1||
        document.body.scrollWidth>innerWidth+1||card.scrollWidth>card.clientWidth+1||
        actions.scrollWidth>actions.clientWidth+1||
        [...card.querySelectorAll('blockquote,figcaption')].some(el=>{
          const range=document.createRange();range.selectNodeContents(el);
          return !inside(range.getBoundingClientRect(),rect);
        }))failures.push([lang,i,'overflow']);
     reveal(Math.floor(length*.5));
     if(Math.abs(box(card).height-rect.height)>1)failures.push([lang,i,'height changed']);
     reveal(length);
    }
    hero.querySelector('[data-daily-quote]').replaceWith(quoteCard(quotes[31]).card);
    return {failures,count:quotes.length*3,mascot:box(mascot).width};
   });
   console.log(theme,size,result.mascot,result.count,'quotes',result.failures.length,JSON.stringify(result.failures.slice(0,3)));
   if(process.env.QUOTE_SHOTS)await hero.screenshot({path:path.join(process.env.QUOTE_SHOTS,'quote'+size+'.png')});
   assert.equal(result.count,180);
   assert.deepEqual(result.failures,[]);
  }
  if(preference==='no-preference'){
   // The existing real-router regression failed after hovering in a narrow
   // desktop viewport; test the actual scaled button, not just resting bounds.
   for(const size of [320,390,430,650]){
    await page.setViewportSize({width:size,height:900});
    for(const action of await hero.locator('.la-dashboard-hero-actions a').all()){
     await action.hover();await page.waitForTimeout(280);
     const fit=await action.evaluate(a=>{const row=a.parentElement;return row.scrollWidth<=row.clientWidth+1&&a.scrollWidth<=a.clientWidth+2;});
     assert.equal(fit,true,'dashboard action overflow at '+size);
    }
    console.log('dashboard hovered actions',size,'fit');
   }
  }
 }finally{await context.close();}
}
try{
 await compareState('night',1440,'no-preference');
 await compareState('day',390,'reduce');
}finally{await browser.close();}
