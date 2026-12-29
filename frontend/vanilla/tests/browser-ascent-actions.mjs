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
   const file=path.resolve(root,/^\/(app|login|register|landing)$/.test(p)?'index.html':p.slice(1));
   if(!file.startsWith(root)||!await fs.stat(file).then(st=>st.isFile(),()=>false))return route.fulfill({status:404});
   return route.fulfill({path:file});
  });
  const page=await context.newPage();page.setDefaultTimeout(20000);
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
   await b.evaluate(async el=>{await new Promise(r=>requestAnimationFrame(r));await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.transitionProperty==='transform').map(a=>a.finished.catch(()=>{})))});
   const metricsAfter=await b.locator('.la-action-track').evaluate(el=>{
    const window=el.parentElement.getBoundingClientRect();
    const second=el.lastElementChild.getBoundingClientRect();
    return {travel:new DOMMatrix(getComputedStyle(el).transform).m42,
      height:el.offsetHeight,offset:Math.abs(second.top-window.top),
      text:getComputedStyle(el.lastElementChild,'::after').content};
   });
   if(!reduce&&!touch){
    assert.ok(Math.abs(metricsAfter.travel+metricsAfter.height)<1,sel+' '+JSON.stringify(metricsAfter));
    assert.ok(metricsAfter.offset<1&&metricsAfter.text!=='none',sel+' '+JSON.stringify(metricsAfter));
   }else assert.equal(metricsAfter.travel,0,sel);
  };
  if(!touch||width===320){
   await page.addInitScript(({locale,theme})=>{
    localStorage.setItem('la:lang:v12',locale);
    localStorage.setItem('la:light',theme);
   },{locale,theme});
   await page.goto(origin+'/landing',{waitUntil:'domcontentloaded'});
   await page.locator('#bar .signup .la-roll-track').waitFor();
   await page.evaluate(()=>document.fonts.ready);
   for(const route of ['login','register']){
    const link=page.locator('#bar [data-account='+route+']');
    const info=await link.evaluate(a=>{
     const icon=a.querySelector('svg').getBoundingClientRect(),box=a.getBoundingClientRect();
     const text=a.querySelector('.la-roll-label').getBoundingClientRect();
     return {href:a.pathname,fill:getComputedStyle(a).backgroundImage,icon:icon.width,
       fit:box.left>=0&&box.right<=innerWidth+1&&text.left>=box.left&&text.right<=icon.left+1&&icon.right<=box.right};
    });
    assert.equal(info.href,'/'+route);
    const label=route==='register'?(locale==='uz'?'Hisob yaratish':'Create account'):(locale==='uz'?'Kirish':'Sign in');
    assert.equal((await link.textContent()).trim(),label);
    assert.ok(info.fit&&info.icon>=13,JSON.stringify({width,route,info}));
    assert.match(info.fill,route==='login'?/213, 223, 239/:/125, 249, 238/);
    if(touch)continue;
    await link.hover();
    await page.waitForTimeout(480);
    const travel=await link.locator('.la-roll-track').evaluate(n=>new DOMMatrix(getComputedStyle(n).transform).m42);
    assert.equal(travel < -6,!reduce,JSON.stringify({width,route,travel}));
   }
   if(width===1280){
    for(const selector of ['#bar .lang','#bar .skySwitch']){
     const target=page.locator(selector);
     const box=await target.boundingBox();
     await target.hover();await page.waitForTimeout(320);
     const raised=await target.boundingBox();
     assert.ok(Math.abs(raised.y-box.y)<.5&&Math.abs(raised.width-box.width)<.5,selector);
    }
    await page.locator('#bar nav a[href="#plan"]').click();
    // The sticky plan can accept a click partway through smooth scrolling.
    // Let the scroll settle before testing the expanded row's hover geometry.
    await page.waitForFunction(()=>{
     const plan=document.querySelector('.how');
     if(!plan||plan.inert||getComputedStyle(plan).opacity!=='1')return false;
     const y=window.scrollY;
     return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>
      resolve(window.scrollY===y&&!plan.inert&&getComputedStyle(plan).visibility==='visible'))));
    });
    const row=page.locator('#stepList button').nth(1);
    await row.click();
    await page.waitForTimeout(450);
    await row.hover();
    await page.waitForTimeout(280);
    const geometry=await row.evaluate(el=>{
     const r=el.getBoundingClientRect(),list=el.closest('#stepList').getBoundingClientRect();
     return {expanded:el.getAttribute('aria-expanded'),left:r.left-list.left,right:list.right-r.right};
    });
    assert.equal(geometry.expanded,'true');
    assert.ok(geometry.left>=-0.5&&geometry.right>=-0.5,JSON.stringify(geometry));
    const rim=async el=>{
     await Promise.all(el.getAnimations().filter(a=>a.transitionProperty==='box-shadow').map(a=>a.finished));
     return getComputedStyle(el).boxShadow;
    };
    assert.match(await row.evaluate(rim),/4px 0px/);
    await snap('open-step');
    await page.locator('#bar nav a[href="#faq"]').click();
    const answer=page.locator('.folds summary').first();
    await answer.click();
    await page.mouse.move(2,2);
    assert.match(await answer.evaluate(rim),/4px 0px/);
    await page.locator('#bar .lang').click();
    assert.equal(await page.locator('#loc [data-la-flag]').count(),3);
    await page.getByRole('button',{name:'Русский'}).click();
    await page.locator('#bar .lang [data-la-flag=ru]').waitFor();
    await page.locator('html[lang=ru] #bar .signup').waitFor();
    assert.equal(await page.locator('#bar .signup').textContent(),'Создать аккаунт');
    assert.match(await page.locator('.folds summary').first().textContent(),/без аккаунта/);
    await page.locator('#bar .lang').click();
    await page.getByRole('button',{name:'O‘zbekcha'}).click();
   }
   await page.mouse.move(1,1);
  }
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
  await check('.auth-switch-pill',false);
  assert.equal(await page.locator('.auth-switch-pill [data-symbol=login]').count(),1);
  await press(page.locator('.auth-switch-pill'));await page.waitForURL('**/login');
  await check('.auth-telegram-pill',true);
  assert.equal(await page.locator('[data-login-motion],.la-login-motion').count(),0);
  assert.equal(await page.locator('.auth-switch-pill').getAttribute('href'),'/register');
  await check('.auth-switch-pill',false);
  assert.equal(await page.locator('.auth-switch-pill [data-symbol=register]').count(),1);
  await snap('login');
  await page.goto(origin+'/app');await page.locator('.daily-reward-claim').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'daily-reward-title');
  assert.equal(await page.locator('.daily-reward-claim:focus').count(),0);
  await snap('reward');await check('.daily-reward-claim',true);
  await check('.daily-reward-actions a:first-child',false);
  assert.equal(await page.locator('.daily-reward-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.equal(await page.locator('.daily-reward-actions a:last-child').getAttribute('href'),'/app/study-plan/rewards?view=gifts');
  await press(page.locator('.daily-reward-claim'));await page.locator('.daily-reward-dialog').waitFor({state:'detached'});
  assert.equal(claims,1);
  await check('.la-dashboard-hero-actions .btn-primary',true);
  await check('.la-dashboard-hero-actions .btn-secondary',false);
  const ai=page.locator('.la-dashboard-hero-actions [href="/app/riwi"]');
  assert.match(await ai.evaluate(el=>getComputedStyle(el).backgroundImage),/conic-gradient/);
  await snap('home');
  assert.equal(await page.locator('.la-dashboard-hero-actions').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth<=innerWidth+1),true);
  if(theme==='night'){
   assert.equal(await page.locator('.la-dashboard-hero-actions a').first().evaluate(el=>getComputedStyle(el,'::after').position),'absolute');
  }
  const trigger=page.locator('[data-locale-trigger]');
  await press(trigger);
  const options=page.locator('.locale-choices');
  await options.waitFor();
  assert.equal(await options.locator('[data-la-flag]').count(),3);
  const menuBox=await options.evaluate(el=>{
   const box=el.getBoundingClientRect(),row=el.firstElementChild.getBoundingClientRect();
   return {left:box.left,right:innerWidth-box.right,row:row.width,visible:el.contains(document.elementFromPoint(row.x+12,row.y+15))};
  });
  assert.ok(menuBox.left>=0&&menuBox.right>=0&&menuBox.row>140&&menuBox.visible,JSON.stringify({width,menuBox}));
  await page.keyboard.press('Escape');
  await options.waitFor({state:'hidden'});
  if(width===1440){
   const card=page.locator('[data-dashboard-skills] [data-skill=writing]');
   await card.hover();
   await card.evaluate(async el=>{await Promise.all(el.getAnimations().filter(a=>a.transitionProperty==='box-shadow').map(a=>a.finished))});
   assert.match(await card.evaluate(el=>getComputedStyle(el).boxShadow),/182, 238, 106/);
   await page.locator('[data-profile-menu-trigger]').click();
   const entries=page.locator('[data-profile-menu] [role=menuitem]');
   await entries.first().waitFor();
   assert.ok(await entries.count()>=3);
   assert.ok(await entries.evaluateAll(items=>items.every(el=>el.querySelector('svg')&&parseFloat(getComputedStyle(el).borderRadius)>=20)));
   await page.keyboard.press('Escape');
   await trigger.click();
   await page.locator('[data-locale-switcher] button[lang=ru]').click();
   await page.getByText('Открыть план',{exact:true}).first().waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),'ru');
  }
  assert.deepEqual(errors,[]);console.log('passed',width,theme,locale,{reduce,touch});
  await context.close();
 }
}finally{await browser.close()}
