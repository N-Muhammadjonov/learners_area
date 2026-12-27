// Exercise the real router, DOM and style cascade with isolated API responses.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {fixtureSession,viewFixture} from './fixtures.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),origin='http://127.0.0.1:4173';
const policy={version:1,public:{auth:{passwordEnabled:false,telegramOnly:true,telegramConfigured:true,telegramIntentEnabled:true,botUsername:'fixture_bot',googleConfigured:false}}};
const daily={date:'2026-12-27',cycle:7,claimed:false,nextCoins:1,todayCoins:0,streak:0};
const out=process.env.ACTION_SHOTS;
if(out)await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
try{
 for(const [width,theme,locale,reduce,touch=false] of [
  [1440,'night','en',false],[390,'night','uz',false],[360,'day','en',true],[1280,'day','uz',false],
  [320,'night','uz',false,true],[430,'night','en',false,true],[768,'day','uz',false,true]
 ]){
  const context=await browser.newContext({hasTouch:touch,isMobile:touch,viewport:{width,height:width===320?568:width>=800?970:800},reducedMotion:reduce?'reduce':'no-preference',serviceWorkers:'block'});
  let claims=0,intents=0;
  const press=locator=>touch?locator.tap():locator.click();
  const errors=[];
  await context.addCookies([{name:'la_locale',value:locale,url:origin},{name:'la_theme',value:theme,url:origin}]);
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=u.pathname,send=json=>route.fulfill({json});
   if(u.origin!==origin)return route.abort();
   if(p==='/api/frontend/public')return send(policy);
   if(p==='/api/frontend/session')return send(fixtureSession());
   if(p==='/api/frontend/view'){const key=u.searchParams.get('route');return send({version:1,route:key,region:u.searchParams.get('region')??undefined,data:viewFixture(key.split('?')[0])});}
   if(p==='/api/study-plan/monthly/sequence')return send({state:'level_required'});
   if(p==='/api/workspace/season')return send({season:theme==='night'?'winter':'off'});
   if(p==='/api/coins/daily')return send(daily);
   if(p==='/api/coins/wallet')return send({balance:12});
   if(p==='/api/coins/daily/claim'){
    assert.equal(route.request().method(),'POST');claims++;
    return send({...daily,claimed:true,todayCoins:1,streak:1,nextCoins:0,wallet:{balance:13}});
   }
   if(p==='/api/auth/telegram/intent')intents++;
   if(p==='/api/auth/state')return send({ok:true,role:'student',accountStatus:'active',expiresAt:Math.floor(Date.now()/1000)+3600});
   if(p==='/api/notifications')return send({notifications:[],unread:0});
   if(p.startsWith('/api/'))return route.fulfill({status:503,json:{error:'fixture_not_configured'}});
   const file=path.resolve(root,/^\/(app|login|register)$/.test(p)?'index.html':p.slice(1));
   if(!file.startsWith(root)||!await fs.stat(file).then(st=>st.isFile(),()=>false))return route.fulfill({status:404});
   return route.fulfill({path:file});
  });
  const page=await context.newPage();page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  const snap=async name=>{
    if(out)await page.screenshot({path:path.join(out,width+'-'+name+'.png'),fullPage:!touch});
  };
  const check=async (sel,shine)=>{
   const b=page.locator(sel);await b.waitFor();
   const metrics=await b.evaluate(el=>{
    const s=getComputedStyle(el,'::before'),box=el.getBoundingClientRect();
    return {shine:s.animationName,content:el.textContent,fit:box.left>=0&&box.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+2};
   });
   assert.ok(metrics.content.trim()&&metrics.fit,sel+' '+JSON.stringify(metrics));
   assert.equal(metrics.shine,shine&&!reduce?'la-action-refraction':'none',sel);
   if(touch)await b.focus();else await b.hover();
   await b.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.transitionProperty==='transform').map(a=>a.finished.catch(()=>{})))});
   const shift=await b.locator('.la-action-track').evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).m42);
   assert.equal(shift<0,!reduce&&!touch,sel);
  };
  await page.goto(origin+'/register');
  await page.waitForFunction(()=>document.querySelector('link[data-login-design]')?.sheet);
  await check('.auth-telegram-pill',true);await snap('register');
  assert.equal(await page.locator('[data-login-motion],.la-login-motion').count(),0);
  assert.equal(await page.locator('.la-login-skills').getAttribute('data-paused'),String(reduce));
  if(touch){
   const request=page.locator('.auth-telegram-pill'),name=page.locator('input[name=telegramFullName]');
   await press(request);
   assert.equal(await name.evaluate(e=>e.validity.valueMissing),true);
   await name.fill('QA Test');await press(request);
   assert.equal(await page.locator('#telegram-gender-error').count(),1);
   assert.equal(await request.locator('.la-action-label').count(),1);
   assert.equal(intents,0);
  }
  await press(page.locator('.auth-switch-pill'));await page.waitForURL('**/login');
  await check('.auth-telegram-pill',true);
  assert.equal(await page.locator('[data-login-motion],.la-login-motion').count(),0);
  assert.equal(await page.locator('.auth-switch-pill').getAttribute('href'),'/register');
  await snap('login');
  await page.goto(origin+'/app');await page.locator('.daily-reward-claim').waitFor();
  await snap('reward');await check('.daily-reward-claim',true);
  await check('.daily-reward-actions a:first-child',false);
  assert.equal(await page.locator('.daily-reward-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.equal(await page.locator('.daily-reward-actions a:last-child').getAttribute('href'),'/app/study-plan/rewards?view=gifts');
  await press(page.locator('.daily-reward-claim'));await page.locator('.daily-reward-dialog').waitFor({state:'detached'});
  assert.equal(claims,1);
  await check('.la-dashboard-hero-actions .btn-primary',true);
  await check('.la-dashboard-hero-actions .btn-secondary',false);
  await snap('home');
  assert.equal(await page.locator('.la-dashboard-hero-actions').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth<=innerWidth+1),true);
  if(theme==='night'){
   assert.equal(await page.locator('.la-dashboard-hero-actions a').first().evaluate(el=>getComputedStyle(el,'::after').position),'absolute');
  }
  assert.deepEqual(errors,[]);console.log('passed',width,theme,locale,{reduce,touch});
  await context.close();
 }
}finally{await browser.close()}
