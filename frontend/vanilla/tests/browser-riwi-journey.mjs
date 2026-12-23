import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright-core';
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

const browser=process.env.WEBKIT==='1'?await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE||undefined}):await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
async function compareState(theme,width,preference,guest=false){
 const context=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,reducedMotion:preference,
  serviceWorkers:'block'});
 try{
  sequence.days[0].tasks[2].status='ready';
  sequence.days[0].tasks[2].href='/app/listening';
  await context.addCookies([{name:'la_locale',value:'uz',url:origin},{name:'la_theme',value:theme,url:origin}]);
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.origin!==origin)return route.abort();
   if(p==='/api/frontend/public')return route.fulfill({json:publicPolicy});
   if(p==='/api/frontend/session')return guest?route.fulfill({status:401,json:{error:'logged_out'}}):route.fulfill({json:fixtureSession()});
   if(p==='/api/frontend/view'){
    const key=url.searchParams.get('route');
    const data=key===testUrl?{kind:'locked'}:viewFixture(key.split('?')[0]);
    return route.fulfill({json:{version:1,route:key,region:url.searchParams.get('region')??undefined,data}});
   }
   if(p==='/api/study-plan/monthly/sequence')return route.fulfill({json:sequence});
   if(p==='/api/auth/state'&&guest)return route.fulfill({status:401,json:{error:'logged_out'}});
   if(p==='/api/auth/state')return route.fulfill({json:{ok:true,role:'student',accountStatus:'active',expiresAt:Math.floor(Date.now()/1000)+3600}});
   if(p==='/api/notifications')return route.fulfill({json:{notifications:[],unread:0}});
   if(p.startsWith('/api/'))return route.fulfill({status:503,json:{error:'fixture_not_configured'}});
   const name=p==='/'||p==='/landing'||p==='/app'||p.startsWith('/app/')?'index.html':p.slice(1);
   const file=path.resolve(root,name);
   if(!file.startsWith(root+path.sep)||!await fs.stat(file).then(stat=>stat.isFile(),()=>false))return route.fulfill({status:404});
   return route.fulfill({path:file});
  });
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  await page.addInitScript(()=>{
   window.entryFrames=[];
   function observe(){
    const root=document.querySelector('#root'),intro=document.querySelector('[data-riwi-scene=welcome]');
    const shell=root?.querySelector('[data-dock-shell],[data-section-entry-frame]');
    if(root&&(intro||shell)&&window.entryFrames.length<300){
     window.entryFrames.push({intro:!!intro,shell:!!shell,video:intro?.dataset.video==='playing',
      hidden:getComputedStyle(root).opacity==='0',inert:root.hasAttribute('inert'),
      videoWidth:intro?.querySelector('.riwi-throw.is-playing')?.getBoundingClientRect().width??0});
    }
    requestAnimationFrame(observe);
   }
   requestAnimationFrame(observe);
  });
  const errors=[];let modelRequests=0;
  page.on('request',request=>{if(new URL(request.url()).pathname==='/images/riwi/mascot-idle.glb')modelRequests++;});
  page.on('pageerror',e=>errors.push(e.message));
  async function verifyModel(surface){
  assert.equal(modelRequests,0,'The actual mesh is lazy; the visible idle animation is rendered from the mesh beforehand');
  assert.equal(await surface.locator('[data-riwi-model-panel] canvas').count(),0);
  if(process.env.WEBKIT!=='1'){
   await surface.locator('[data-riwi-model-open]').click();
   const model=surface.locator('[data-riwi-model-ready="44678"]');
   // Local software rendering can be substantially slower than CI's browser.
   await model.waitFor({timeout:Number(process.env.RIWI_MODEL_TIMEOUT??20000)});
   assert.equal(modelRequests,1,'The visible turntable downloads one real mesh');
   const canvas=model.locator('canvas');await canvas.waitFor();
   const frames=[];
   for(const angle of [0,45,90,180,270]){
    const frame=await canvas.evaluate((c,a)=>{const slider=c.closest('[data-riwi-model-panel]').querySelector('input');slider.value=String(a);slider.dispatchEvent(new Event('input',{bubbles:true}));return c.toDataURL('image/png');},angle);
    assert(frame.startsWith('data:image/png;base64,')&&frame.length>5000,'Expected visible model pixels');
    assert(!frames.includes(frame),'Model angle must affect visible pixels');frames.push(frame);
    if(process.env.RIWI_SHOTS)await fs.writeFile(process.env.RIWI_SHOTS+'/model'+width+'-'+angle+'.png',Buffer.from(frame.split(',')[1],'base64'));
   }
   console.log(width,'RIWI 3D 5 angles verified',modelRequests,'model download');
   await surface.locator('[data-riwi-model-open]').click();
   assert.equal(await surface.locator('[data-riwi-model-panel] canvas').count(),0);
  }
  }
  // A fresh guest context models a visitor with no authenticated cookies or page history.
  if(guest){
  await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
  await page.locator('.hero a.hc').first().waitFor({state:'attached'});
  await page.waitForTimeout(400);
  assert.equal(await page.locator('[data-riwi-scene]').count(),0);
  assert.equal(await page.locator('[data-dock-shell]').count(),0,'Guest must not enter a private workspace');
  for(const sel of ['nav .nav-cta a.btn','.hero a.hc','.band-story-actions a.btn']){
    const size=await page.locator(sel).evaluateAll(links=>links.map(l=>[l.offsetWidth,l.offsetHeight,l.scrollWidth,getComputedStyle(l).color]));
    assert.equal(size.length,2);
    assert.deepEqual(size[0].slice(0,2),size[1].slice(0,2),sel);
    assert.ok(size.every(([w,h,sw])=>w>0&&h>=44&&sw<=w+1),sel);
    assert.notEqual(size[0][3],size[1][3]);
    console.log(width,sel,size[0].slice(0,2));
  }
  console.log('Guest',page.url(),'layout',await page.evaluate(()=>document.documentElement.scrollWidth),'errors',errors);
  await page.locator('.hero a.hc').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  if(process.env.RIWI_SHOTS)await page.screenshot({path:process.env.RIWI_SHOTS+'/public'+width+'.png'});
  assert.deepEqual(errors,[]);
   return;
  }
  if(process.env.RIWI_MODEL_ONLY==='1'){
    await page.goto(origin+'/app/riwi',{waitUntil:'domcontentloaded',timeout:30000});
    const workspace=page.locator('.riwi-workspace');
    await workspace.locator('[data-riwi-model-open]').waitFor({timeout:30000});
    await verifyModel(workspace);
    assert.deepEqual(errors,[]);
    return;
  }
  await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForURL(origin+'/app');
  await page.locator('[data-riwi-scene=welcome][data-video=playing] .riwi-throw.is-playing').waitFor({state:'attached'});
  await page.waitForTimeout(550);
  if(process.env.RIWI_SHOTS)await page.screenshot({path:process.env.RIWI_SHOTS+'/welcome'+width+'.png'});
  await page.locator('[data-riwi-scene]').waitFor({state:'detached'});
  await page.locator('[data-daily-evidence]').waitFor();
  const frames=await page.evaluate(()=>window.entryFrames);
  const introFrames=frames.filter(f=>f.intro);
  assert(introFrames.length>0,'Real entry animation was sampled');
  const first=frames.findIndex(f=>f.intro);
  assert(frames.slice(0,first).every(f=>!f.shell||f.hidden),'No loading shell may be painted before entrance');
  assert(introFrames.every(f=>f.hidden&&f.inert),'No private shell frame may flash through the entrance');
  assert(introFrames.some(f=>f.video&&f.videoWidth>=Math.min(width*.8,600)),'Entry is proportionate to viewport');
  assert.equal(await page.locator('#root').evaluate(el=>getComputedStyle(el).visibility),'visible');
  assert.equal(await page.locator('.la-dashboard-companion img').getAttribute('src'),'/images/riwi/idle.webp');
  assert.equal(await page.locator('[data-shell-main]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await page.locator('[data-module-sidebar-link="reading"] image').getAttribute('href'),'/images/dock/prism/reading.webp');
  assert.equal(await page.locator('[data-dock-module="reading"] image').getAttribute('href'),'/images/dock/prism/reading.webp');
  assert.equal(await page.locator('[data-theme-switch]').evaluate(el=>getComputedStyle(el).borderRadius),'999px');
  if(process.env.RIWI_SHOTS)await page.screenshot({path:process.env.RIWI_SHOTS+'/home'+width+'.png'});
  await page.locator('[data-utilities-launcher]').first().click();
  await page.locator('[data-coach-fab]').first().click();
  const drawer=page.locator('dialog.riwi-drawer[open]');
  await drawer.waitFor({timeout:4000}).catch(async err=>{console.log(page.url(),errors,await page.locator('body').innerText().then(s=>s.slice(-200)));throw err;});
  await drawer.locator('.riwi-welcome .riwi-character').waitFor();
  await drawer.locator('.riwi-limit').waitFor();
  await verifyModel(drawer);
  await page.waitForTimeout(460);
  if(process.env.RIWI_SHOTS)await page.screenshot({path:process.env.RIWI_SHOTS+'/chat'+width+'.png'});
  await drawer.locator('.riwi-close-drawer').click();
  assert.equal(await page.locator('dialog[open].riwi-drawer').count(),0);
  sequence.days[0].tasks[2].status='completed';
  sequence.days[0].tasks[2].href=null;
  await page.route('**/api/listening/attempts/fixture/submit',r=>r.fulfill({json:{ok:true}}));
  await page.evaluate(async()=>{
    const {api}=await import('/js/api-client.js');
    await api.request('/api/listening/attempts/fixture/submit',{method:'POST',body:{}});
  });
  await page.getByText('Congratulations!').waitFor();
  await page.locator('[data-daily-evidence] [data-evidence=completed]').waitFor();
  assert.equal(await page.locator('[data-daily-evidence] input').count(),0);
  if(process.env.RIWI_SHOTS)await page.screenshot({path:process.env.RIWI_SHOTS+'/congrats'+width+'.png'});
  await page.locator('[data-riwi-scene]').waitFor({state:'detached'});

 }finally{await context.close();}
}
try{
 for(const [theme,width] of [['night',1440],['day',390]]){
  if(process.env.RIWI_VIEWPORT&&Number(process.env.RIWI_VIEWPORT)!==width)continue;
  if(process.env.RIWI_GUEST_ONLY!=='1')await compareState(theme,width,'no-preference');
  if(process.env.RIWI_MODEL_ONLY!=='1')await compareState(theme,width,'no-preference',true);
 }
}finally{await browser.close();}
