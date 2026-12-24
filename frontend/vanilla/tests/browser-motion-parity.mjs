import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {fixtureSession,publicPolicy,testId,viewFixture} from './fixtures.mjs';

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin='http://learners-area-fixture.local';
const catalog='/app/listening/tests';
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
  await context.addCookies([{name:'la_locale',value:'en',url:origin},{name:'la_theme',value:theme,url:origin}]);
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.origin!==origin)return route.abort();
   if(p==='/api/frontend/public')return route.fulfill({json:publicPolicy});
   if(p==='/api/frontend/session')return route.fulfill({json:fixtureSession()});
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
  page.setDefaultTimeout(12000);
  const css=(selector,properties)=>page.locator(selector).first().evaluate((element,props)=>{
   const style=getComputedStyle(element);
   return Object.fromEntries(props.map(prop=>[prop,style.getPropertyValue(prop)]));
  },properties);
  await page.goto(origin+'/app');
  assert.equal(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),preference==='reduce');
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  const selector='.la-dashboard-companion img';
  await page.locator(selector).evaluate(img=>img.decode());
  await page.locator('#root[data-riwi-entry-pending]').waitFor({state:'detached'}).catch(()=>{});
  const companion=await css('.la-dashboard-companion',['display','visibility']);
  assert.equal(await page.locator(selector).getAttribute('src'),'/images/riwi/idle.webp');
  const current=await page.locator(selector).evaluate(img=>img.currentSrc);
  if(preference==='reduce')assert(current.endsWith('/idle.webp'));
  else assert.match(current,/\/idle-motion\.(avif|webp)$/);
  const dock=page.locator('[data-module-dock]');
  const dockListening=dock.locator('[data-dock-module="listening"]');
  await dockListening.scrollIntoViewIfNeeded();
  if(width!==390){
   await dockListening.hover();
   await dock.locator('.module-dock__label').waitFor({state:'visible'});
  }
  // Browser decode also catches WebP serving and case-sensitive path regressions.
  assert.deepEqual(await page.evaluate(async()=>{
   const image=new Image();
   image.src='/images/dock/prism/leaderboard.webp';
   await image.decode();
   return [image.naturalWidth,image.naturalHeight];
  }),[192,192]);
  const dockStyle=await css('[data-dock-module="listening"] .module-dock__icon',['transition-duration','display']);
  const scrollable=await dock.locator('nav').evaluate(node=>node.scrollWidth>node.clientWidth);
  if(width===390)assert(scrollable);
  if(width===390)await dockListening.tap();else await dockListening.click();
  await page.waitForURL(origin+catalog);
  await page.locator('[data-listening-test-count]').waitFor();
  await dock.locator('[data-dock-module="listening"][aria-current="page"]').waitFor();
  await page.keyboard.press('f');
  await dock.waitFor({state:'hidden'});
  assert.equal(await page.locator('html').getAttribute('data-study-focus'),'on');
  await page.keyboard.press('f');
  await dock.waitFor({state:'visible'});
  assert.equal(await page.locator('html').getAttribute('data-study-focus'),'off');
  await page.goto(origin+'/app/assignments');
  const day=page.locator('[data-sequence-day="1"]');
  await page.waitForFunction(()=>document.querySelector('link[data-study-sequence-css]')?.sheet);
  await day.waitFor();
  const calendar=await css('[data-sequence-day="1"]',['transition-duration','transition-property','display','visibility']);
  assert(calendar['transition-duration'].split(',').some(duration=>parseFloat(duration)>0));
  await day.click();
  assert.equal(await day.getAttribute('aria-pressed'),'true');
  await page.goto(origin+testUrl);
  const back=page.locator('[data-listening-parent-back]');
  await back.waitFor();
  await page.locator('[data-listening-sequence-locked]').waitFor();
  await dock.waitFor({state:'hidden'});
  await page.keyboard.press('f');
  await dock.waitFor({state:'hidden'});
  const examBack=await back.getAttribute('href');
  assert.equal(examBack,'/app/listening/tests');
  await back.click();
  await page.waitForURL(origin+examBack);
  // Exercise the new course through a saved plan link in each theme and viewport.
  await page.goto(origin+'/app/grammar/practice?book=wr-078&track=writing&from=plan');
  const writing=page.locator('[data-grammar-skill-exercise="wr-078"]').locator('.shell');
  await writing.waitFor();
  await page.waitForFunction(()=>{
   const root=document.querySelector('[data-grammar-skill-exercise="wr-078"]')?.shadowRoot;
   return !!root?.querySelector('link[href="/modules/grammar/writing-course/course.css"]')?.sheet;
  });
  assert.equal(await writing.evaluate(node=>getComputedStyle(node).colorScheme),theme==='day'?'light':'dark');
  assert.equal(await writing.locator('.grammar-book-code').textContent(),'L06');
  const stageTabs=writing.locator('.steps button');
  assert.equal(await stageTabs.count(),4);
  for(const stage of await stageTabs.all())assert(await stage.isEnabled());
  const style=async locator=>locator.evaluate(n=>{
   const s=getComputedStyle(n);return {background:s.backgroundColor,border:s.borderTopColor,width:s.borderTopWidth,radius:s.borderTopLeftRadius};
  });
  const inactive=await style(stageTabs.nth(1));
  const active=await style(stageTabs.nth(0));
  const rule=await style(writing.locator('.stage'));
  assert.equal(inactive.width,'1px');
  assert.equal(active.width,'1px');
  assert.notEqual(active.border,inactive.border);
  assert.notEqual(inactive.background,'rgba(0, 0, 0, 0)');
  assert.notEqual(rule.background,'rgba(0, 0, 0, 0)');
  assert.equal(rule.radius,'18px');
  await stageTabs.nth(1).click();
  assert.equal(await stageTabs.nth(1).getAttribute('aria-current'),'step');
  assert.equal(await stageTabs.nth(0).getAttribute('aria-current'),null);
  assert.equal(await writing.locator('.exercise-card:visible').count(),4);
  const practice=await style(writing.locator('.structured-row').first());
  assert.equal(practice.width,'1px');
  assert.equal(practice.radius,'10px');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  return {companion,dockStyle,calendar,examBack,scrollable,writing:{inactive,active,rule,practice}};
 }finally{await context.close();}
}

try{
 for(const theme of ['day','night'])for(const width of [1440,390]){
  console.log(`Comparing ${theme} at ${width}px`);
  const normal=await compareState(theme,width,'no-preference');
  const reduced=await compareState(theme,width,'reduce');
  assert.deepEqual(reduced,normal,`${theme} ${width}px`);
  console.log(JSON.stringify({theme,width,...normal}));
 }
}finally{await browser.close();}

// Tutor reference chrome and dashboard geometry are part of the same browser
// gate. Run after the motion browser closes, to avoid contending for the GPU.
await import('./browser-tutor-controls.mjs');
await import('./browser-dashboard-plan-layout.mjs');
// Resolve the authenticated video through native ended on both viewport sizes.
// The separate RIWI chat-only gate does not exercise entrance decoding.
const priorEntryMode=process.env.RIWI_ENTRY_ONLY;
process.env.RIWI_ENTRY_ONLY='1';
try{await import('./browser-riwi-journey.mjs');}
finally{if(priorEntryMode===undefined)delete process.env.RIWI_ENTRY_ONLY;else process.env.RIWI_ENTRY_ONLY=priorEntryMode;}
