/** Tutor-specific chrome: real workspace fixture, both themes and viewports.
 * Uploaded content and detached exam internals are not restyled. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {fixtureSession,publicPolicy,viewFixture} from './fixtures.mjs';
const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin='http://127.0.0.1:4173';
const out=process.env.TUTOR_UI_SCREENSHOTS||'/tmp/tutor-ui-controls';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true});
const listening={cards:[1,2,3].map(i=>({testId:'00000000-0000-4000-8000-00000000000'+i,title:'Listening Test '+i,parts:4,questions:40,minutes:29,completed:0,activityCount:8,started:false,locked:false,exam:null,answerProgress:null})),total:3};
const library={filter:{query:'',topic:'',type:'',status:'',page:1},facets:{topics:[{code:'science',count:1}],types:[{code:'matching_headings',count:1}]},library:{items:[],total:0,page:1,pageCount:1}};
async function fixture(theme,width){
 const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 await ctx.addCookies([{name:'la_locale',value:'en',url:origin},{name:'la_theme',value:theme,url:origin}]);
 await ctx.route('**/*',async route=>{
  const url=new URL(route.request().url()),p=url.pathname;
  const reply=json=>route.fulfill({json});
  if(url.origin!==origin)return route.abort();
  if(p==='/api/frontend/public')return reply(publicPolicy);
  if(p==='/api/frontend/session')return reply(fixtureSession('owner'));
  if(p==='/api/frontend/view'){
   const key=url.searchParams.get('route');const params=new URL(key,origin).searchParams;let data=key.startsWith('/app/listening/academic')?listening:key.startsWith('/app/reading/general')?{...library,filter:{...library.filter,status:params.get('status')||''}}:viewFixture(key.split('?')[0]);
   return reply({version:1,route:key,data});
  }
  if(p==='/api/writing/typing/prepare')return reply({token:'fixture',text:{id:'fixture',words:['One','two','three','four','five']}});
  if(p==='/api/writing/typing/start')return reply({runToken:'fixture'});
  if(p==='/api/writing/typing/pause')return reply({runToken:'fixture2',paused:true});
  if(p==='/api/auth/state')return reply({ok:true,role:'owner',accountStatus:'active',expiresAt:Math.floor(Date.now()/1000)+3600});
  if(p==='/api/notifications')return reply({notifications:[],unread:0});
  if(p.startsWith('/api/'))return route.fulfill({status:503,json:{error:'fixture_not_configured'}});
  const name=p==='/'||p==='/app'||p.startsWith('/app/')?'index.html':p.slice(1),file=path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||!await fs.stat(file).then(s=>s.isFile(),()=>false))return route.fulfill({status:404});
  return route.fulfill({path:file});
 });
 const page=await ctx.newPage();page.setDefaultTimeout(15000);
 return {ctx,page};
}
const style=loc=>loc.evaluate(n=>{let s=getComputedStyle(n),r=n.getBoundingClientRect();return {text:n.textContent.trim(),bg:s.backgroundImage,color:s.color,radius:s.borderRadius,overflow:s.overflow,font:s.fontSize,w:r.width,h:r.height,scrollWidth:n.scrollWidth,clientWidth:n.clientWidth,scrollHeight:n.scrollHeight,clientHeight:n.clientHeight,opacity:s.opacity};});
function solidGlass(result){assert.equal(result.radius,'999px');assert.match(result.bg,/gradient/);assert(result.h>=36);}
try{
 for(const theme of ['night','day'])for(const width of [1440,390]){
  if(process.env.TUTOR_UI_CASE && process.env.TUTOR_UI_CASE!==theme+'-'+width)continue;
  const {ctx,page}=await fixture(theme,width);
  try{
   await page.goto(origin+'/app/listening/tests');
   await page.locator('[data-listening-test-count]').waitFor();
   const sections=page.locator('[data-module-sections] [data-module-section]');
   const withinHeader=await sections.evaluateAll(items=>items.every(item=>{const r=item.getBoundingClientRect(),nav=item.parentElement.getBoundingClientRect();return r.left>=nav.left-1&&r.right<=nav.right+1&&r.top>=nav.top-1&&r.bottom<=nav.bottom+1}));
   assert.equal(await sections.count(),4);
   assert.equal(await sections.last().getAttribute('href'),'/app/listening/history');
   const inactive=await style(sections.first()),active=await style(sections.nth(1));
   const primary=await style(page.locator('[data-listening-academic-open]').first());
   const management=page.locator('[data-dock-module="management"] svg');
   await management.scrollIntoViewIfNeeded();
   const managementMarkup=await management.innerHTML();
   console.log(theme,width,'modules',inactive,active,'management raster ref',/<image/.test(managementMarkup));
   await page.screenshot({path:path.join(out,theme+'-'+width+'-listening.png')});
   await page.locator('[data-module-nav-switch=sidebar]').click();
   const sidebar=page.locator('[data-module-sidebar-link=management] svg');await sidebar.scrollIntoViewIfNeeded();
   assert.equal(await sidebar.locator('image').count(),0,'sidebar gear must be vector too');
   assert.equal(await sidebar.locator('polygon').count(),2);
   await page.screenshot({path:path.join(out,theme+'-'+width+'-sidebar.png')});
   await page.locator('[data-module-nav-switch=dock]').click();
   await page.goto(origin+'/app/reading/general');await page.locator('[data-reading-filters]').waitFor();
   const status=await style(page.locator('[data-reading-status="all"]')),other=await style(page.locator('[data-reading-status="passage1"]')),dropdown=await style(page.locator('[data-reading-filter="topic"] summary'));
   const search=await page.locator('[data-reading-search]').evaluate(n=>{const c=getComputedStyle(n);return {border:c.borderTopColor,width:c.borderTopWidth,bg:c.backgroundColor};});
   console.log(theme,width,'reading',status,other,dropdown);
   await page.screenshot({path:path.join(out,theme+'-'+width+'-reading.png')});
   await page.locator('[data-reading-status=passage1]').click();await page.waitForURL(origin+'/app/reading/general?status=passage1');await page.locator('[data-reading-status=passage1][aria-pressed=true]').waitFor();
   await page.locator('[data-reading-filter=topic] summary').click();await page.locator('[data-reading-filter=topic][open]').waitFor();
   await page.keyboard.press('Escape');await page.locator('[data-reading-filter=topic][open]').waitFor({state:'detached'});
   await page.goto(origin+'/app/writing?tab=typing');await page.locator('[data-typing-trainer][data-typing-phase="ready"]').waitFor();
   const pause=page.locator('[data-typing-full-pause]'),ready=await style(pause);
   const readyPresets=await style(page.locator('[data-typing-preset="30"]'));
   const expectedInk=theme==='day'?'rgb(17, 41, 75)':'rgb(255, 255, 255)';
   const inkHandle=await page.waitForFunction(expected=>{const n=document.querySelector('.typing-char-future');if(!n||!n.isConnected)return false;const ink=getComputedStyle(n).color;return ink===expected?ink:false;},expectedInk);
   const futureInk={color:await inkHandle.jsonValue()};
   const writingWithin=await page.locator('[data-writing-tab]').evaluateAll(items=>items.length>0&&items.every(item=>{const r=item.getBoundingClientRect(),nav=item.parentElement.getBoundingClientRect();return r.left>=nav.left-1&&r.right<=nav.right+1&&r.top>=nav.top-1&&r.bottom<=nav.bottom+1}));
   await page.locator('[data-typing-input]').pressSequentially('O');
   await pause.waitFor();const running=await style(pause);
   if(!await pause.evaluate(n=>n.classList.contains('is-paused'))){await pause.click();}
   await page.locator('[data-typing-full-pause].is-paused').waitFor();
   console.log(theme,width,'pause',ready,running,'typing text',futureInk.color);
   await page.screenshot({path:path.join(out,theme+'-'+width+'-typing.png')});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
   if(process.env.TUTOR_UI_INSPECT!=='1'){
    assert.equal(futureInk.color,expectedInk,'Typing exercise text must be visible in both themes');
    assert(!/<image/.test(managementMarkup),'management must use actual scalable vector icon');
    assert(withinHeader,'Each module section is completely inside its header');
    assert(writingWithin,'Writing section labels wrap without clipping');
    solidGlass(inactive);solidGlass(active);solidGlass(primary);assert.notEqual(inactive.bg,active.bg);
    for(const box of [inactive,active,status,other,dropdown]){assert(box.scrollWidth<=box.clientWidth+1);assert(box.scrollHeight<=box.clientHeight+1);}
    solidGlass(status);solidGlass(other);solidGlass(dropdown);assert.notEqual(status.bg,other.bg);
    assert.equal(search.width,'1px');assert.notEqual(search.border,'rgba(0, 0, 0, 0)');assert.notEqual(search.bg,'rgba(0, 0, 0, 0)');
    assert(ready.opacity>=.75,'ready pause is visibly disabled, not nearly invisible');assert.equal(running.opacity,'1');solidGlass(running);solidGlass(readyPresets);
    assert(await pause.isEnabled());assert(await pause.evaluate(n=>n.classList.contains('is-paused')));
   }
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
