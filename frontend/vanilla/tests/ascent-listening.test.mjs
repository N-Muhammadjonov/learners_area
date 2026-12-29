import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const executablePath=[process.env.CHROMIUM_EXECUTABLE,'/usr/bin/google-chrome','/usr/bin/chromium']
 .find(bin=>bin&&existsSync(bin)&&(!bin.endsWith('/chromium')||existsSync('/usr/lib/chromium/chromium')));
const root=fileURLToPath(new URL('../',import.meta.url));
const mime={'.js':'text/javascript','.css':'text/css','.mp3':'audio/mpeg','.woff2':'font/woff2'};
test('Ascent guest test plays, pauses, resumes and reviews without a script', {
 skip:!executablePath,timeout:60000
},async t=>{
 const {chromium}=await import('playwright-core');
 const browser=await chromium.launch({executablePath,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:800}});
 const errors=[];
 const service=fileURLToPath(new URL('../../../services/backend/',import.meta.url));
 function endpoint(data){
  const code='import json,sys; from app.study_plan_level import guest_placement; print(json.dumps(guest_placement(json.load(sys.stdin))))';
  return JSON.parse(execFileSync('python3',['-c',code],{cwd:service,input:JSON.stringify(data)}));
 }
 const bank=new Map(JSON.parse(await readFile(path.resolve(service,'app/data/plan_level_bank.json'))).questions.map(q=>[q.id,q]));
 page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',async route=>{
  const {pathname}=new URL(route.request().url());
  if(pathname==='/')return route.fulfill({contentType:'text/html',body:`<div id="root"></div>
   <script type="module">
    import {mountLanding} from '/modules/landing-page.js';
    await mountLanding({root:document.querySelector('#root'),signal:new AbortController().signal});
   </script>`});
  if(pathname.endsWith('/landing/attempt')){
   return route.fulfill({json:endpoint(route.request().postDataJSON())});
  }
  // The published media service is external to this browser fixture.
  const name=pathname.startsWith('/api/study-plan/monthly/sequence/level/landing/audio/')
    ?'modules/ascent/assets/audio/1.mp3':pathname.slice(1);
  const file=path.resolve(root,name);
  if(!file.startsWith(root)||!existsSync(file))return route.fulfill({status:404});
  return route.fulfill({contentType:mime[path.extname(name)],body:await readFile(file)});
 });
 const click=cmd=>page.locator('[data-cmd="'+cmd+'"]').first().evaluate(b=>b.click());
 const draft=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('la:arctic-preview:v1')));
 const exam=page.locator('dialog.test');
 await page.goto('http://localhost/');
 // Exercise the live, same-origin Ascent links. Prevent only navigation so this
 // browser retains the draft for the following assertions.
 async function followAccount(scope,route){
  const link=scope.locator('a[data-account="'+route+'"]').first();
  await link.waitFor({state:'attached'});
  return link.evaluate(a=>{
   a.addEventListener('click',event=>event.preventDefault(),{once:true});
   a.click();
   return {url:a.href,hint:JSON.parse(sessionStorage.getItem('la:level-check:v1'))};
  });
 }
 for(const route of ['login','register']){
  const before=await followAccount(page.locator('#bar'),route);
  assert.equal(before.url,'http://localhost/'+route);
  assert.equal(before.hint,null);
 }
 await click('test');
 await exam.locator('.choices').waitFor();
 const {order}=await draft();
 const form=endpoint({ids:order.map(([id])=>id)});
 let checked=false;
 for(const [n,[id,indices]] of order.entries()){
  const q=form.questions[n];
  assert.equal(await exam.locator('#dialogTitle').textContent(),q.q);
  if(q.passage)assert.equal(await exam.locator('blockquote').textContent(),q.passage);
  if(q.clip||q.audio){
   assert.equal(await exam.locator('details,.trans,#script').count(),0);
   assert.equal(await exam.locator('.wave i').count(),69);
   if(!checked){
    const play=exam.locator('[data-cmd=listen]');
    await play.click();
    await exam.locator('.wave .lit').first().waitFor({state:'attached'});
    await play.click();
    await exam.locator('.hearing').waitFor({state:'detached'});
    assert.equal((await draft()).plays[n],1);
    assert.equal(await play.getAttribute('aria-label'),'Tinglash');
    await page.setViewportSize({width:360,height:680});
    assert.ok(await exam.locator('.testBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await play.click();
    await exam.locator('.hearing').waitFor();
    assert.equal((await draft()).plays[n],1);
    await page.reload();
    await click('test');
    await exam.locator('.choices').waitFor();
    const resumed=await draft();
    assert.deepEqual(resumed.order,order);
    assert.equal(resumed.index,n);
    assert.equal(resumed.plays[n],1);
    checked=true;
   }
  }
  await click('select:'+indices.indexOf(bank.get(id).answer));
  await click('nextQ');
 }
 assert.ok(checked);
 assert.match(await exam.locator('.testTop strong').textContent(),/17 \/ 17/);
 for(const route of ['login','register']){
  const after=await followAccount(exam,route);
  assert.equal(after.url,'http://localhost/'+route);
  assert.equal(after.hint.source,'public-level-check');
  assert.equal(after.hint.raw_answers.length,17);
  assert.equal(after.hint.correct_answers,17);
 }
 await click('review');
 for(let n=0;n<17;n++){
  assert.equal(await exam.locator('#script,details').count(),0);
  await click('why');
  assert.ok((await exam.locator('#reason p').textContent()).length>0);
  await click('revNext');
 }
 await click('again');await click('restart');
 await exam.locator('.choices').waitFor();
 const ids=new Set(order.map(([id])=>id));
 assert.ok((await draft()).order.every(([id])=>!ids.has(id)));
 assert.deepEqual(errors,[]);
});
