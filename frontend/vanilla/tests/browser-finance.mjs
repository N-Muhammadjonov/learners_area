import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium,webkit} from 'playwright-core';
import {dismissDailyReward} from './browser-daily-reward.mjs';

const origin=process.env.ACADEMY_UX_ORIGIN;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const {token}=JSON.parse(readFileSync(0,'utf8'));
const engine=process.env.FINANCE_WEBKIT?'webkit':'chromium';
const dir=resolve(process.env.ACADEMY_UX_OUTPUT,'finance-'+engine);
mkdirSync(dir,{recursive:true});
const browser=engine==='webkit'?await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE}):
 await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
const errors=[];
try{
 for(const [width,theme] of [[390,'night'],[1440,'day']]){
  const context=await browser.newContext({viewport:{width,height:width===390?844:920},serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await context.addCookies([['la_session',token],['la_locale','uz'],['la_theme',theme]].map(([name,value])=>({name,value,url:origin})));
  const page=await context.newPage();page.setDefaultTimeout(8000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/staff/finance'))errors.push(r.status()+' '+r.url());});
  const fin=page.locator('[data-academy-finance]'),dialog=fin.locator('dialog[open]');
  const tabs=fin.locator('.fn-tabs button'),snap=async label=>{
   await page.screenshot({path:resolve(dir,width+'-'+label+'.png')});
   const overflow=await fin.evaluate(root=>[...root.querySelectorAll('input,select,button,.fn-row,.fn-metric,dialog,textarea')].filter(n=>{
    const r=n.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1);
   }).map(n=>n.className));
   assert.deepEqual(overflow,[],label);
   if(await dialog.count()){
    const fits=await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&
     [...node.querySelectorAll('.fn-check')].every(n=>n.getBoundingClientRect().height<90));
    assert.ok(fits,'Dialog contents fit for '+label);
   }
  };
  try{
   await page.goto(origin+'/app/management');await dismissDailyReward(page);
   const hub=page.locator('[data-management-hub]');
   await hub.locator('.fn-bars').waitFor();
   for(const selector of ['[data-module-dock]','[data-module-sidebar]','[data-module-nav-hamburger]']){
    assert.equal(await page.locator(selector).isVisible(),false,selector+' should stay in learning');
   }
   await page.screenshot({path:resolve(dir,width+'-management.png')});
   const rim=hub.locator('[data-prism]').first();
   const animation=el=>el.evaluate(n=>getComputedStyle(n,'::before').animationName);
   await page.emulateMedia({reducedMotion:'no-preference'});
   assert.equal(await animation(rim),'la-action-refraction');
   await page.emulateMedia({reducedMotion:'reduce'});
   assert.equal(await animation(rim),'none');
   await page.emulateMedia({reducedMotion:'no-preference'});
   if(width===1440){
    const backToStudy=page.locator('.mw-menu .mw-return');
    await backToStudy.click();
    await page.locator('[data-module-dock]:visible').waitFor();
    await page.locator('[data-dock-module=management]').click();
    await hub.locator('.fn-bars').waitFor();
    assert.equal(await page.locator('[data-module-dock]').isVisible(),false);
    const compact=page.locator('[data-sidebar-toggle=management]');
    await compact.click();
    await page.waitForFunction(()=>document.querySelector('.mw-rail').offsetWidth<80);
    const financeLink=page.locator('.mw-menu a[href="/app/management/finance"]');
    await financeLink.hover();
    await page.locator('.la-sidebar-tip').filter({hasText:'Moliya'}).waitFor();
    await page.screenshot({path:resolve(dir,width+'-compact.png')});
    await page.keyboard.press('f');
    await page.waitForFunction(()=>document.querySelector('.mw-rail').offsetWidth>220);
    assert.equal(await compact.getAttribute('aria-expanded'),'true');
    assert.equal(await page.locator('.la-sidebar-tip').count(),0);
    // Isolate one unavailable response, then retry against the actual staff API.
    await page.route('**/api/staff/academy/today?*',r=>r.fulfill({status:503,json:{error:'temporarily_unavailable'}}),{times:1});
    const refresh=hub.locator('.mw-refresh');
    await refresh.click();
    await hub.locator('.mw-refresh[data-task-state=error]').waitFor();
    assert.equal(await refresh.isDisabled(),false);
    await page.screenshot({path:resolve(dir,width+'-failure.png')});
    await refresh.click();
    await hub.locator('.mw-refresh[data-task-state=ready]').waitFor();
    await hub.locator('.fn-bars').waitFor();
    await page.screenshot({path:resolve(dir,width+'-updated.png')});
   }
   if(width===390)await page.locator('.mw-trigger').click();
   const menu=page.locator('nav.mw-menu');
   await menu.locator('input').fill('xara');await menu.locator('a[href*=expenses]').waitFor();
   await menu.locator('input').fill('moliya');
   await menu.locator('a[href="/app/management/finance"]').waitFor();
   await menu.locator('input').fill('');
   await menu.locator('summary').filter({hasText:'Odamlar'}).click();
   await menu.locator('a[href="/app/admin/people"]').waitFor();
   await page.screenshot({path:resolve(dir,width+'-menu.png')});
   const initialMenu=await menu.elementHandle();
   const groups='/app/management/groups';
   await menu.locator('a[href="'+groups+'"]').click();
   await menu.locator('[aria-current=page][href="'+groups+'"]').waitFor({state:'attached'});
   assert.equal(await page.locator('[data-module-dock]:visible,[data-module-sidebar]:visible').count(),0);
   if(width===390)await page.locator('.mw-trigger').click();
   assert(await initialMenu.evaluate(n=>n===document.querySelector('.mw-menu')),'Menu stays mounted on Groups');
   await menu.locator('a[href="/app/management/finance"]').click();
   await dismissDailyReward(page);
   const debtor=fin.locator('.fn-debts article').filter({hasText:'Madina'});
   await debtor.waitFor();await snap('debtors');
   assert(await initialMenu.evaluate(n=>n===document.querySelector('.mw-menu')),'Menu stays mounted on Finance');
   assert.equal(await menu.locator('[aria-current=page]').getAttribute('href'),'/app/management/finance');
   assert.equal(await animation(fin.locator('.fn-heading [data-prism]')),'la-action-refraction');
   assert.equal(await animation(tabs.first()),'none');
   // Check the final paint after the shell and module styles have both loaded.
   const stops=button=>button.evaluate(n=>[...getComputedStyle(n).backgroundImage.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)]
    .map(([,r,g,b])=>[Number(r),Number(g),Number(b)]));
   const graphite=async button=>{
    const colors=await stops(button);
    assert(colors.length>=2&&colors.every(([r,g,b])=>Math.max(r,g,b)<80&&Math.abs(r-b)<15),'Neutral graphite button');
   };
   const emerald=async button=>{
    assert.deepEqual(await stops(button),[[8,119,97],[4,84,66]],'Emerald action gradient');
    assert.equal(await button.evaluate(n=>getComputedStyle(n).color),'rgb(255, 255, 255)');
   };
   await graphite(tabs.first());
   await graphite(fin.locator('.fn-heading [data-prism]'));
   await emerald(debtor.locator('.fn-actions button').last());
   const period=fin.locator('.fn-period summary');
   await period.click();await snap('period');
   assert.ok(await fin.locator('.fn-period input[type=date]').evaluateAll(inputs=>
    inputs.length===2&&inputs.every(n=>n.clientWidth>=125&&n.getBoundingClientRect().height>=44)));
   await period.click();
   if(width===390){
    for(const extraWidth of [320,768]){
     await page.setViewportSize({width:extraWidth,height:920});await snap('width-'+extraWidth);
    }
    await page.setViewportSize({width,height:844});
   }
   await fin.locator('.fn-heading .fn-actions button').last().click();
   const lookup=dialog.locator('[data-academy-student-search]');
   await lookup.locator('input').fill('Jamshid');await lookup.locator('[type=submit]').click();
   await lookup.locator('option').filter({hasText:'Jamshid'}).waitFor({state:'attached'});
   await lookup.locator('button').last().click();await dialog.locator('[data-academy-payment-form]').waitFor();
   await snap('lookup');await page.keyboard.press('Escape');
   await fin.locator('.fn-filter select').selectOption({label:'IELTS-805'});
   await fin.locator('.fn-debts article').filter({hasText:'Jamshid'}).waitFor();
   assert.equal(await fin.locator('.fn-debts article').count(),1);
   await fin.locator('.fn-filter select').selectOption('');await debtor.waitFor();
   await debtor.locator('.fn-actions button').first().click();
   await dialog.locator('textarea').waitFor();
   assert.match(await dialog.locator('textarea').inputValue(),/800 000/);
   await snap('draft');
   assert.ok(await dialog.locator('textarea').evaluate(n=>n.clientHeight>=140));
   await page.keyboard.press('Escape');
   await debtor.locator('.fn-actions button').last().click();
   const payment=dialog.locator('[data-academy-payment-form]');
   assert.equal(await payment.locator('input[type=number]').inputValue(),'800000');
   await emerald(payment.locator('button[type=submit]'));
   await snap('pay');await page.keyboard.press('Escape');
   await tabs.nth(1).click();await fin.locator('.fn-payments article').first().waitFor();await snap('payments');
   await tabs.nth(2).click();await fin.locator('.fn-charges article').first().waitFor();await snap('charges');
   await tabs.nth(3).click();await fin.locator('.fn-expense-tools').waitFor();await snap('expenses');
   await fin.locator('.fn-expense-tools>.fn-primary').click();await snap('expense-form');
   if(width===390){await page.keyboard.press('Escape');continue;}
   await dialog.locator('select').first().selectOption('rent');
   await dialog.locator('input[type=number]').fill('35000');
   await dialog.locator('input[type=text]').fill('Xona ijarasi');
   await dialog.locator('input[type=checkbox]').check();
   await dialog.locator('[type=submit]').click();
   await fin.locator('.fn-costs').getByText('Xona ijarasi').waitFor();await snap('expense-saved');
   await fin.locator('.fn-heading .fn-actions button').nth(1).click();
   await dialog.locator('input[type=search]').fill('Madina');
   const students=dialog.locator('select').first();
   await students.locator('option').filter({hasText:'Madina'}).waitFor({state:'attached'});
   await students.selectOption({label:'Madina Karimova'});
   await page.waitForFunction(()=>document.querySelector('dialog[open] input[type=number]')?.value==='240000');
   await snap('single');await dialog.locator('input[type=checkbox]').check();await dialog.locator('[type=submit]').click();
   await fin.locator('.fn-charges').getByText('Qoralama').first().waitFor();
   await fin.locator('.fn-heading .fn-actions button').first().click();await snap('bulk');
   await dialog.locator('input[type=checkbox]').check();await dialog.locator('[type=submit]').click();
   await fin.locator('.fn-notice').filter({hasText:'Yaratildi 1'}).waitFor();
   await tabs.first().click();await debtor.locator('.fn-actions button').last().click();
   await payment.locator('[type=number]').fill('120000');await payment.locator('[type=checkbox]').check();
   let release;
   const gate=new Promise(resolve=>{release=resolve;});
   await page.route('**/api/staff/finance/payments',async r=>{await gate;await r.continue();},{times:1});
   await payment.locator('[type=submit]').click();
   try{
    const busy=payment.locator('[type=submit][data-task-state=busy]');
    await busy.waitFor();
    assert(await busy.isDisabled());
    assert.equal(await busy.getAttribute('aria-busy'),'true');
    assert.equal(await animation(busy),'la-task-fill');
    await page.waitForFunction(()=>document.querySelector('[data-task-state=busy]')?.getAnimations({subtree:true})
     .some(a=>a.animationName==='la-task-fill'&&a.currentTime>520));
    await snap('recording');
   }finally{release();}
   await debtor.getByText('680 000 so‘m',{exact:true}).waitFor();
   const receipt=fin.locator('.fn-confirmed');
   assert.match(await fin.locator('.fn-notice').innerText(),/Madina Karimova.*120 000 so‘m/);
   assert.equal(await receipt.evaluate(el=>el.open),false);
   await snap('paid');
   await receipt.locator(':scope > summary').click();
   await receipt.locator('[data-prepaid-contracts]').waitFor();
   await fin.locator('.fn-account>.fn-button').click();
   await fin.locator('.fn-panel').first().locator('summary').click();
   await fin.locator('.fn-bars').scrollIntoViewIfNeeded();await snap('bars');
   await fin.locator('.fn-trend .fn-chips button').last().click();
   await fin.locator('.fn-bars svg').waitFor();await snap('lines');
   for(const [view,index,selector] of [['expenses',3,'.fn-costs'],['charges',2,'.fn-charges'],['debts',0,'.fn-debts']]){
    await page.goto(origin+'/app/management/finance?view='+view);await dismissDailyReward(page);
    await fin.locator(selector).waitFor();
    assert.equal(await tabs.nth(index).getAttribute('aria-pressed'),'true');
   }
  }catch(error){
   await page.screenshot({path:resolve(dir,width+'-error.png')});
   console.log((await fin.innerText().catch(()=>'' )).slice(0,950),errors);throw error;
  }finally{await context.close();}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
