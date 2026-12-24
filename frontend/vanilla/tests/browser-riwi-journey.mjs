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
async function compareState(theme,width,preference,guest=false,height=900){
 const context=await browser.newContext({viewport:{width,height},isMobile:width===390,hasTouch:width===390,reducedMotion:preference,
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
   window.entryFrames=[];window.riwiVideoEnds=[];
   document.addEventListener('ended',event=>{const el=event.target;if(el?.matches?.('[data-riwi-scene=welcome] video'))window.riwiVideoEnds.push({duration:el.duration,time:el.currentTime,width:el.videoWidth});},true);
   function observe(){
    const root=document.querySelector('#root'),intro=document.querySelector('[data-riwi-scene=welcome]');
    const shell=root?.querySelector('[data-dock-shell],[data-section-entry-frame]');
    if(root&&(intro||shell)&&window.entryFrames.length<300){
     window.entryFrames.push({intro:!!intro,shell:!!shell,video:intro?.dataset.video==='playing',
      hidden:getComputedStyle(root).opacity==='0',inert:root.hasAttribute('inert'),
      videoWidth:intro?.querySelector('.riwi-throw.is-playing')?.getBoundingClientRect().width??0,
      videoHeight:intro?.querySelector('.riwi-throw.is-playing')?.getBoundingClientRect().height??0,
      viewportWidth:innerWidth,viewportHeight:innerHeight,
      fit:intro?.querySelector('.riwi-throw.is-playing')?getComputedStyle(intro.querySelector('.riwi-throw.is-playing')).objectFit:'',
      overlayBg:intro?getComputedStyle(intro).backgroundImage:'',
      backdropSize:intro?getComputedStyle(intro).backgroundSize:'',
      mediaBg:intro?.querySelector('video')?getComputedStyle(intro.querySelector('video')).backgroundColor:'',
      nativeWidth:intro?.querySelector('video')?.videoWidth??0,nativeHeight:intro?.querySelector('video')?.videoHeight??0,
      readyState:intro?.querySelector('video')?.readyState??0,state:intro?.dataset.video??''});
    }
    requestAnimationFrame(observe);
   }
   requestAnimationFrame(observe);
  });
  const motionFiles=new Set();
  page.on('request',req=>{
   const path=new URL(req.url()).pathname;
   if(path.includes('/images/riwi/idle-motion.'))motionFiles.add(path);
  });
  const errors=[];let modelRequests=0;
  page.on('request',request=>{if(new URL(request.url()).pathname==='/images/riwi/mascot-idle.glb')modelRequests++;});
  page.on('pageerror',e=>errors.push(e.message));
  async function verifyMascot(surface){
   const mascot=surface.locator('.riwi-welcome .riwi-character[data-riwi-motion="articulated"] img');
   await mascot.waitFor({timeout:30000});
   await mascot.evaluate(async img=>{await img.decode();});
   assert.equal(await surface.locator('[data-riwi-model-panel],[data-riwi-model-open]').count(),0,'Chat has no unnecessary model/turntable UI');
   assert.equal(modelRequests,0,'No interactive model or GPU payload is needed');
   const image=await mascot.evaluate(img=>({src:img.currentSrc,width:img.naturalWidth,height:img.naturalHeight}));
   assert.equal(await surface.locator('.riwi-welcome h2').textContent(),'Salom! Men RIWIman 🙂');
   assert.match(image.src,/\/images\/riwi\/idle-motion\.(avif|webp)$/);
   assert.equal(motionFiles.size,1,'Only one motion format should be requested');
   if(image.src.endsWith('.avif'))assert.deepEqual([image.width,image.height],[1080,1080]);
   assert(image.width>=600&&image.height>=600,'High-density render must have at least 4× the old 300² pixel count');
   const frames=[];
   for(let i=0;i<5;i++){
    frames.push(await mascot.screenshot({animations:'allow'}));await page.waitForTimeout(180);
   }
   assert(new Set(frames.map(f=>f.toString('base64'))).size>=2,'Visible pixels must change across the independent poses');
   if(process.env.RIWI_SHOTS)await fs.writeFile(process.env.RIWI_SHOTS+'/mascot'+width+'.png',frames[0]);
   console.log(width,'RIWI articulated animation',image.width,image.height,'no turntable or mesh download');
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
    await verifyMascot(workspace);
    assert.deepEqual(errors,[]);
    return;
  }
  await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForURL(origin+'/app');
  // The observer remembers a real decoded frame even if a slow test runner
  // resumes polling after the short video has finished. Never accept poster
  // fallback as proof of successful playback in supported Chromium.
  await page.waitForFunction(()=>window.entryFrames.some(f=>f.video&&f.readyState>=2&&f.nativeHeight>=1080),undefined,{timeout:20000}).catch(async e=>{
   console.log('Entry frame evidence:',await page.evaluate(()=>window.entryFrames.filter(f=>f.intro).slice(-10)));throw e;
  });
  if(process.env.RIWI_SHOTS&&await page.locator('[data-riwi-scene=welcome][data-video=playing]').count()){
   await page.screenshot({path:process.env.RIWI_SHOTS+'/welcome'+width+'.png'});
  }
  await page.locator('[data-riwi-scene]').waitFor({state:'detached'});
  await page.locator('[data-daily-evidence]').waitFor();
  const frames=await page.evaluate(()=>window.entryFrames);
  const introFrames=frames.filter(f=>f.intro);
  assert(introFrames.length>0,'Real entry animation was sampled');
  const first=frames.findIndex(f=>f.intro);
  assert(frames.slice(0,first).every(f=>!f.shell||f.hidden),'No loading shell may be painted before entrance');
  assert(introFrames.every(f=>f.hidden&&f.inert),'No private shell frame may flash through the entrance');
  const playing= introFrames.filter(f=>f.video&&f.readyState>=2);
  assert(playing.length>0,'Decoded video frames are required');
  assert(playing.every(f=>{
   const landscape=f.nativeWidth===1920&&f.nativeHeight===1080;
   const portrait=f.nativeWidth===880&&f.nativeHeight===1360;
   const fittedHeight=landscape?Math.min(f.viewportHeight,f.viewportWidth*17/11):f.viewportHeight;
   const fit=landscape&&f.viewportWidth*9<=f.viewportHeight*16?'cover':'contain';
   return (landscape||portrait)&&Math.abs(f.videoWidth-f.viewportWidth)<=1&&Math.abs(f.videoHeight-fittedHeight)<=1&&f.fit===fit;
  }),'Keep the entire 11:17 character area in the viewport');
  assert(playing.every(f=>f.overlayBg.includes('/images/riwi/winter.webp')&&f.backdropSize==='cover'&&f.mediaBg==='rgba(0, 0, 0, 0)'),
    'The full-viewport winter scene stays visible through the transparent player');
  assert(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/images/riwi/winter.webp')&&r.decodedBodySize>0)),
    'The winter landscape loaded successfully');
  const h264=await page.evaluate(()=>!!document.createElement('video').canPlayType('video/mp4; codecs="avc1.640032"'));
  if(h264&&width*17>height*11)assert(playing.some(f=>f.nativeWidth===1920&&f.nativeHeight===1080),'Use Full HD when supported');
  const ends=await page.evaluate(()=>window.riwiVideoEnds);
  assert(ends.some(f=>[880,1920].includes(f.width)&&f.duration>=1.45&&f.duration<=1.55&&f.time>=f.duration-.08),'Full real video naturally reaches its final frame before reveal');
  assert.equal(await page.locator('#root').evaluate(el=>getComputedStyle(el).visibility),'visible');
  const dashboardMascot=page.locator('.la-dashboard-companion img');
  assert.equal(await dashboardMascot.getAttribute('src'),'/images/riwi/idle.webp');
  const source=await dashboardMascot.evaluate(async img=>{await img.decode();return img.currentSrc;});
  assert.match(source,/\/images\/riwi\/idle-motion\.(avif|webp)$/);
  assert.equal(motionFiles.size,1);
  assert.equal(await page.locator('[data-shell-main]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await page.locator('[data-module-sidebar-link="reading"] image').getAttribute('href'),'/images/dock/prism/reading.webp');
  assert.equal(await page.locator('[data-dock-module="reading"] image').getAttribute('href'),'/images/dock/prism/reading.webp');
  assert.equal(await page.locator('[data-theme-switch]').evaluate(el=>getComputedStyle(el).borderRadius),'999px');
  console.log(width,'RIWI full entrance ended and workspace revealed',ends.at(-1));
  if(process.env.RIWI_ENTRY_ONLY==='1')return;
  if(process.env.RIWI_SHOTS)await page.screenshot({path:process.env.RIWI_SHOTS+'/home'+width+'.png'});
  await page.locator('[data-utilities-launcher]').first().click();
  await page.locator('[data-coach-fab]').first().click();
  const drawer=page.locator('dialog.riwi-drawer[open]');
  await drawer.waitFor({timeout:20000}).catch(async err=>{console.log(page.url(),errors,await page.locator('body').innerText().then(s=>s.slice(-200)));throw err;});
  await drawer.locator('.riwi-welcome .riwi-character').waitFor();
  await drawer.locator('.riwi-limit').waitFor();
  await verifyMascot(drawer);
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
 const viewports=[['night',1440,900],['day',390,844]];
 if(process.env.RIWI_ENTRY_ONLY==='1'&&!process.env.RIWI_VIEWPORT)viewports.push(['day',1920,1080],['day',1280,720],['night',680,440]);
 for(const [theme,width,height] of viewports){
  if(process.env.RIWI_VIEWPORT&&Number(process.env.RIWI_VIEWPORT)!==width)continue;
  if(process.env.RIWI_GUEST_ONLY!=='1')await compareState(theme,width,'no-preference',false,height);
  if(process.env.RIWI_MODEL_ONLY!=='1'&&process.env.RIWI_ENTRY_ONLY!=='1')await compareState(theme,width,'no-preference',true,height);
 }
}finally{await browser.close();}
