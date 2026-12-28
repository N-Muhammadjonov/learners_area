import test from 'node:test';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {pricingSection,upgradeItem} from '../modules/shared/pricing.js';
import {inviteActions} from '../modules/study-plan/coin-market.js';

const paid = {
 name:'Premium',features:[{uz:'Shaxsiy tahlil',en:'Personal review'}],
 monthly:{uzs:10000,href:'/fixture/month'},yearly:{uzs:90000,href:'/fixture/year'}
};

test('free release has no entry points. Configured offers switch both price and destination',t=>{
 const dom = new JSDOM('<!doctype html><body></body>');
 globalThis.document = dom.window.document;
 globalThis.Node = dom.window.Node;
 t.after(()=>{dom.window.close();delete globalThis.document;delete globalThis.Node});
 assert.equal(pricingSection('uz'),null);
 assert.equal(upgradeItem({locale:'uz'}),null);
 assert.equal(pricingSection('uz',{plans:[{...paid,monthly:{uzs:10,href:'//example.org'}}]}),null);
 const view = pricingSection('uz',{plans:[paid,{...paid,name:'Pro'}]});
 assert.equal(view.querySelectorAll('article').length,3);
 const action = () => view.querySelector('[data-action-tone=premium]');
 assert.equal(action().getAttribute('href'),'/fixture/month');
 view.querySelector('[data-period=yearly]').click();
 assert.equal(action().getAttribute('href'),'/fixture/year');
 assert.match(view.textContent,/−25%/);
 assert.equal(view.querySelector('[aria-pressed=true]').dataset.period,'yearly');
 view.querySelector('[data-period=monthly]').click();
 assert.doesNotMatch(view.textContent,/−25%/);
});

test('referral copy, Telegram sharing and QR use one token, direct link remains available',t=>{
 const dom = new JSDOM('<!doctype html><body></body>');
 globalThis.document = dom.window.document;
 globalThis.Node = dom.window.Node;
 t.after(()=>{dom.window.close();delete globalThis.document;delete globalThis.Node});
 const code = 'B4_K-9'.repeat(4);
 const url = 'https://t.me/demo_bot?start=r_'+code;
 const shareUrl = 'https://learnersarea.uz/invite/'+code;
 const ctx = {locale:'uz',signal:new dom.window.AbortController().signal};
 const root = inviteActions(ctx,{url,shareUrl});
 assert.equal(root.querySelector('input').value,shareUrl);
 assert.equal(new URL(root.querySelector('a').href).searchParams.get('url'),shareUrl);
 assert.equal(root.querySelector('img').getAttribute('src'),'/invite/'+code+'/qr.png');
 assert.equal(root.querySelector('.invite-bot').href,url);
 root.querySelector('img').dispatchEvent(new dom.window.Event('error'));
 assert.equal(root.querySelector('figure').hidden,true);
 for(const missing of [undefined,shareUrl.replace(code,'A'.repeat(24))]){
   const old = inviteActions(ctx,{url,shareUrl:missing});
   assert.equal(old.querySelector('input').value,url);
   assert.equal(old.querySelector('img'),null);
 }
});

const executablePath = [process.env.CHROMIUM_EXECUTABLE,'/usr/bin/google-chrome','/usr/bin/chromium']
 .find(bin=>bin&&existsSync(bin)&&(!bin.endsWith('/chromium')||existsSync('/usr/lib/chromium/chromium')));
test('shared action colors, hover, compact screens and reduced motion in Chromium',
 {skip:!executablePath,timeout:45000},async t=>{
 const {chromium} = await import('playwright-core');
 const browser = await chromium.launch({executablePath,headless:true});
 t.after(()=>browser.close());
 const page = await browser.newPage({viewport:{width:390,height:844}});
 await page.setContent(`<html data-theme="night"><body><div id="root">
 <div data-ui-system data-dock-shell><main data-shell-main>
 <button class="btn-primary">Next</button>
 <button class="btn-secondary">Back</button>
 <button data-level-play class="btn-secondary">Listen</button>
 <button class="riwi-send">AI</button>
 <button disabled class="btn-primary">Busy</button>
 <button class="fn-button fn-primary">Save</button>
 <button class="fn-button" aria-pressed="true">Expenses</button>
 <button class="pc-chip" aria-pressed="true">Template</button>
 <button class="coin-market-tab coin-market-tab--active">Rewards</button>
 <aside data-module-sidebar class="module-sidebar"><nav class="module-sidebar__links">
  <a data-module-sidebar-link aria-current="page">Reading</a>
  <a data-module-sidebar-link href="#writing">Writing</a>
 </nav></aside>
 <button class="riwi-microphone is-recording" aria-pressed="true">Stop</button>
 <button class="btn-secondary" data-delete-recording>Delete</button>
 <div data-cd-exam><button class="btn-primary">Exam</button></div>
 <div class="choices"><button>Option</button></div>
 <div class="mw-space" style="display:block;width:270px"><nav class="mw-menu" style="height:300px">
 <div class="mw-menu-list">
 <a class="mw-entry" href="#home" aria-current="page">Overview</a>
 <a class="mw-entry" data-management-area href="#finance">Finance</a>
 <details class="mw-group"><summary>Admissions</summary></details>
 <a class="mw-entry" data-management-area href="#groups">Groups</a>
 <div style="height:400px"></div>
 <a class="mw-entry" href="#support">Support</a>
 </div></nav></div>
 <div data-module-layout>
  <details open><summary>Lesson summary</summary></details>
  <details data-reading-filter="topic"><summary>All topics</summary></details>
 </div>
 </main></div></div></body></html>`);
 for (const path of ['css/global.css','css/dock.css','css/riwi.css','modules/guardian/style.css','modules/study-plan/style.css','modules/staff-final30/finance.css','modules/staff-final30/management-workspace.css','modules/shared/design-system.css','css/tutor-liquid.css','modules/shared/actions.css'])
   await page.addStyleTag({content:readFileSync(new URL('../'+path,import.meta.url),'utf8')});
 const fill = selector => page.locator(selector).first().evaluate(n=>getComputedStyle(n).backgroundImage);
 assert.match(await fill('.btn-primary'),/125, 249, 238/);
 assert.match(await fill('.btn-secondary'),/213, 223, 239/);
 assert.match(await fill('[data-level-play]'),/232, 204, 255/);
 assert.match(await fill('.riwi-send'),/conic-gradient/);
 assert.doesNotMatch(await fill(':disabled'),/125, 249, 238/);
 for(const theme of ['day','night']){
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
  for(const sel of ['.fn-primary','.fn-button[aria-pressed]','.pc-chip','.coin-market-tab','[data-module-sidebar-link]'])
    assert.match(await fill(sel),/125, 249, 238/,sel);
  assert.match(await fill('.riwi-microphone'),/255, 153, 164/);
  assert.doesNotMatch(await fill('[data-delete-recording]'),/213, 223, 239/);
  assert.doesNotMatch(await fill('[data-cd-exam] button'),/125, 249, 238/);
  assert.equal(await fill('[href="#finance"]'),await fill('.mw-group>summary'));
  assert.match(await fill('[href="#finance"]'),/51, 53, 58/);
  const edge=await page.locator('[data-module-layout] details[open]>summary').evaluate(async n=>{
    // A theme change can still be interpolating from the original shadow.
    await Promise.all(n.getAnimations().filter(a=>a.transitionProperty==='box-shadow').map(a=>a.finished));
    return getComputedStyle(n).boxShadow;
  });
  assert.match(edge,/4px 0px/);
  assert.equal(await page.locator('[data-reading-filter]>summary').evaluate(n=>getComputedStyle(n).borderRadius),'999px');
 }
 const spacing=await page.locator('.module-sidebar__links').evaluate(async el=>{
   const a=el.firstElementChild,b=el.lastElementChild;
   await Promise.all(b.getAnimations().filter(a=>a.transitionProperty==='box-shadow').map(a=>a.finished));
   return {gap:b.getBoundingClientRect().top-a.getBoundingClientRect().bottom,
    border:getComputedStyle(b).boxShadow};
 });
 assert.ok(spacing.gap>=6,JSON.stringify(spacing));
 assert.match(spacing.border,/255, 154, 80/);
 // At 390px the study sidebar is a fixed drawer. Close it before
 // interacting with the Management menu underneath as the app does.
 await page.locator('[data-module-sidebar]').evaluate(el=>{el.hidden=true});
 const menu=page.locator('.mw-menu-list');
 const end=menu.locator('a').last();
 await end.hover();
 await end.evaluate(async n=>{await Promise.all(n.getAnimations().filter(a=>a.transitionProperty==='translate').map(a=>a.finished))});
 const box=await menu.evaluate(m=>{
   const b=m.lastElementChild,r=b.getBoundingClientRect(),p=m.getBoundingClientRect();
   return {scrolled:m.scrollTop>0,left:r.left-p.left,right:p.left+m.clientWidth-r.right,raise:getComputedStyle(b).translate};
 });
 assert.ok(box.scrolled&&box.left>=4&&box.right>=10,JSON.stringify(box));
 assert.match(box.raise,/-2px/);
 // The book and writing views render in independent shadow roots.
 for (const file of ['book-runtime.css','mastery-v62/runtime.css','writing-course/course.css','writing-v2-runtime.css','writing-v3-runtime.css']){
  const style=readFileSync(new URL('../modules/grammar/'+file,import.meta.url),'utf8');
  const fills=await page.evaluate(style=>{
    const host=document.createElement('div');
    document.querySelector('[data-ui-system]').append(host);
    const root=host.attachShadow({mode:'open'});
    root.innerHTML='<style>'+style+'</style><div class="grammar-book"><button class="btn primary">Check</button><button class="btn ghost">Record</button><button class="btn ghost aud-delete">Delete</button></div>';
    const buttons=root.querySelectorAll('button');
    const results=[...buttons].map(b=>getComputedStyle(b).backgroundImage);
    buttons[1].classList.add('live');
    results.push(getComputedStyle(buttons[1]).backgroundImage);
    host.remove();
    return results;
  },style);
  assert.match(fills[0],/125, 249, 238/,file);
  if(!file.startsWith('writing')){
    assert.match(fills[1],/232, 204, 255/,file);
    assert.doesNotMatch(fills[2],/125, 249, 238/,file);
    assert.match(fills[3],/255, 153, 164/,file);
  }
 }
 const next = page.locator('button').first();
 await next.hover();
 await page.waitForTimeout(380);
 assert.ok(Number(await next.evaluate(n=>getComputedStyle(n).scale))>1);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForTimeout(350);
 assert.ok(['1','none'].includes(await next.evaluate(n=>getComputedStyle(n).scale)));
});

test('landing, account switches, rewards and dashboard in the real router',
 {skip:!executablePath,timeout:180000},async()=>{
 await promisify(execFile)(process.execPath,[fileURLToPath(new URL('./browser-ascent-actions.mjs',import.meta.url))],
  {env:{...process.env,CHROMIUM_EXECUTABLE:executablePath},timeout:170000});
});

test('flashcard folders and the 14-word queue share both edges and scroll separately',
 {skip:!executablePath,timeout:45000},async t=>{
 const {chromium}=await import('playwright-core');
 const browser=await chromium.launch({executablePath,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.setContent('<html data-theme="night"><body><div id="root"><div data-dedicated-game="cards">'+
  '<div class="flashcard-layout grid" data-flashcard-layout>'+
  '<aside class="flashcard-batches" data-flashcard-batches><ol class="flashcard-batch-list">'+
  '<li><button class="flashcard-batch-button">Bank Accounts and Transfers</button></li>'.repeat(12)+'</ol></aside>'+
  '<aside class="flashcard-queue" tabindex="0" data-flashcard-queue><ol class="flashcard-queue-list">'+
  Array.from({length:14},(_,i)=>'<li class="flashcard-queue-item">Card '+(i+1)+' of 14<p>A local office of a bank.</p></li>').join('')+
  '</ol></aside><section class="flashcard-study-stage"></section></div></div></div></body></html>');
 for(const file of ['css/global.css','css/campus.css','modules/shared/actions.css'])
  await page.addStyleTag({content:readFileSync(new URL('../'+file,import.meta.url),'utf8')});
 for(const [width,height] of [[1100,560],[1366,768],[1440,960]]){
  await page.setViewportSize({width,height});
  const sizes=await page.locator('[data-flashcard-layout]').evaluate(el=>{
   const [folders,words]=el.children;
   words.scrollTop=words.scrollHeight;
   const a=folders.getBoundingClientRect(),b=words.getBoundingClientRect();
   const last=words.querySelector('li:last-child').getBoundingClientRect();
   return {top:a.top-b.top,bottom:a.bottom-b.bottom,inView:b.bottom<=innerHeight,
     reached:words.scrollTop>0&&last.bottom<=b.bottom&&last.top>=b.top,folders:folders.scrollTop};
  });
  assert.deepEqual(sizes,{top:0,bottom:0,inView:true,reached:true,folders:0});
 }
 await page.setViewportSize({width:390,height:760});
 assert.equal(await page.locator('[data-flashcard-batches]').evaluate(el=>getComputedStyle(el).maxHeight),'none');
});
