/** Chromium fixtures exercise active renderers. Every request is intercepted at this synthetic origin. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {mp3} from './synthetic-media-v11.mjs';

const source=path.resolve(process.env.PART3_SOURCE??new URL('../',import.meta.url).pathname);
const origin='https://part3-fixture.local';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE??'/usr/bin/chromium',args:['--no-sandbox',...(process.env.PART3_GPU==='1'?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:[])]});
const empty='<meta name="viewport" content="width=device-width"><meta name="la-build" content="aaaaaaaaaaaaaaaaaaaa"><link rel="stylesheet" href="/css/global.css"><link rel="stylesheet" href="/css/campus.css"><main id="root"></main>';
async function fixture(run,{width=1024,height=760,theme='day',reducedMotion='no-preference',routes,serviceWorkers='block'}={}){
 const c=await browser.newContext({viewport:{width,height},reducedMotion,serviceWorkers});
 const page=await c.newPage();
 page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await c.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(await routes?.(route,url))return;
  if(url.pathname==='/'||url.pathname.startsWith('/fixture'))return route.fulfill({contentType:'text/html',body:'<!doctype html><html data-theme="'+theme+'"><head>'+empty});
  if(url.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{error:'fixture_unconfigured'}});
  const file=path.resolve(source,'.'+url.pathname);
  if(!file.startsWith(source+path.sep)||!await fs.stat(file).then(s=>s.isFile(),()=>false))return route.fulfill({status:404});
  return route.fulfill({path:file});
 });
 try{await page.goto(origin);await run(page,c);assert.deepEqual(errors,[]);}
 finally{await c.close();}
}
const outcomes=[];
async function check(label,run,options){
 if(process.env.PART3_FILTER&&!label.includes(process.env.PART3_FILTER))return;
 try{await fixture(run,options);outcomes.push(true);console.log('PASS',label);}
 catch(error){outcomes.push(false);console.error('FAIL',label,error);}
}

try {
 for(const [width,height] of [[320,700],[390,844],[768,1024],[1024,768],[1366,900]]){
  for(const theme of ['day','night']){
   await check('hidden controls '+width+' '+theme,async page=>{
    await page.evaluate(()=>{
     const host=document.querySelector('#root');
     host.innerHTML='<a class="btn-primary flex" href="/" hidden>Export next</a><button class="btn-secondary flex" hidden>Download ZIP</button><button class="btn-primary" hidden>Lead reason</button><form class="flex" hidden><button>Send chat</button></form><button>Visible</button><div hidden="until-found">Findable</div>';
    });
    assert.deepEqual(await page.locator('[hidden]:not([hidden=until-found])').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).display)),['none','none','none','none']);
    assert.equal(await page.getByRole('button',{name:'Download ZIP'}).count(),0);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Visible');
    assert.notEqual(await page.locator('[hidden=until-found]').evaluate(n=>getComputedStyle(n).display),'none');
    await page.evaluate(()=>document.querySelector('form').hidden=false);
    await page.getByRole('button',{name:'Send chat'}).waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   },{width,height,theme});
  }
 }
 await check('EN and UZ quiz names, shared ID isolation, accessible error',async page=>{
  await page.evaluate(async()=>{
   const {lessonQuiz}=await import('/modules/listening/lesson-quiz.js');
   const {default:en}=await import('/js/i18n/en.js');
   const {default:uz}=await import('/js/i18n/uz.js');
   const signal=new AbortController().signal;
   for(const [dict,prompt] of [[en,'Write a short answer'],[uz,'Javob yozing']]){
    document.querySelector('#root').append(lessonQuiz({signal,dict},{blockId:'same-block',prompt,options:null}));
   }
  });
  const en=page.getByRole('textbox',{name:'Write a short answer'});
  const uz=page.getByRole('textbox',{name:'Javob yozing'});
  assert(await en.isVisible());assert(await uz.isVisible());
  assert.notEqual(await en.getAttribute('aria-labelledby'),await uz.getAttribute('aria-labelledby'));
  await en.fill('Synthetic response');
  await page.locator('[data-lesson-quiz-submit]').first().click();
  await page.getByRole('alert').waitFor();
  assert.equal(await en.getAttribute('aria-invalid'),'true');
  assert(await en.getAttribute('aria-describedby'));
 });
 await check('Grammar bank and order work with Tab, Enter and Space',async page=>{
  await page.evaluate(async()=>{
   const {renderInteractiveBook}=await import('/modules/grammar/book-runtime.js');
   document.querySelector('#root').innerHTML='<nav id="nav"></nav><main id="units"></main>';
   const fixtures=[
    {kind:'bank',bank:['am'],items:[{q:'I ___ here.',a:['am']}]},
    {kind:'order',items:[{words:['I','am'],a:['I am']}]},
    {kind:'write',min:1,model:'a'},
    {kind:'write',min:1,model:'b'},
   ];
   const stages=fixtures.map((f,i)=>({n:i+1,name:'Stage '+i,sub:'Fixture',ex:[{...f,letter:'A',instr:'Answer.'}]}));
   renderInteractiveBook(document,[{id:'u-1',code:'B1',title:'Fixture grammar',lessons:1,stages,
    rule:{title:'Fixture',table:[['Rule'],['Test']],points:[],examples:[]}}],new AbortController().signal,'fixture-book','B1');
  });
  const chip=page.getByRole('button',{name:'am',exact:true}).first();
  assert(await chip.isVisible());
  await chip.focus();await page.keyboard.press('Enter');
  const blank=page.getByRole('button',{name:/Gap 1, bo‘sh joy 1 · am/});
  assert(await blank.isVisible());
  await blank.focus();await page.keyboard.press('Space');await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.getByText('To‘g‘ri',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:/Stage 1/}).focus();await page.keyboard.press('Space');
  const first=page.getByRole('button',{name:'I',exact:true});
  await first.focus();await page.keyboard.press('Enter');
  await page.getByRole('button',{name:'am',exact:true}).focus();await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  if(await page.getByRole('button',{name:'Tekshirish',exact:true}).isEnabled())await page.getByRole('button',{name:'Tekshirish',exact:true}).press('Space');
  await page.locator('[data-grammar-exercise="1:0"] .fb.ok').waitFor();
 });
 await check('login motion follows the OS and the Pause control',async page=>{
  await page.evaluate(async()=>{
   const {authShell}=await import('/js/components/auth-shell.js');
   const {default:dict}=await import('/js/i18n/en.js');
   document.querySelector('#root').append(authShell({signal:new AbortController().signal,dict,locale:'en'}, {title:'Fixture sign in'}));
  });
  const pause=page.getByRole('button',{name:'Pause icon animation'});
  const chip=page.locator('.la-login-skills .la-welcome-chip').first();
  await page.waitForFunction(()=>document.querySelector('[data-login-design]')?.sheet);
  assert.equal(await pause.getAttribute('aria-pressed'),'true');
  assert.equal(await chip.evaluate(n=>getComputedStyle(n).animationPlayState),'paused');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>document.querySelector('[data-login-motion]').getAttribute('aria-pressed')==='false');
  await pause.click();
  assert.equal(await chip.evaluate(n=>getComputedStyle(n).animationPlayState),'paused');
  await pause.press('Space');
  assert.equal(await chip.evaluate(n=>getComputedStyle(n).animationPlayState),'running');
 },{reducedMotion:'reduce',width:390});
 const cefrEndpoint='/api/study-plan/monthly/sequence/level';
 let releaseInitial;
 const heldInitial=new Promise(resolve=>{releaseInitial=resolve;});
 await check('profile late GET preserves a saved B2 selection',async page=>{
  await page.evaluate(async()=>{
   const {profileLevel}=await import('/modules/profile/level-select.js');
   document.querySelector('#root').append(profileLevel({session:{user:{role:'student'}},locale:'en',
    signal:new AbortController().signal,url:new URL(location.href)}));
  });
  await page.locator('[data-profile-level-select]').selectOption('B2');
  await page.getByRole('button',{name:'Save level'}).click();
  await page.getByText('Level saved.',{exact:false}).waitFor();
  const received=page.waitForResponse(response=>new URL(response.url()).pathname===cefrEndpoint);
  releaseInitial();await received;
  assert.equal(await page.locator('[data-profile-level-select]').inputValue(),'B2');
 },{routes:async(route,url)=>{
  if(url.pathname===cefrEndpoint){await heldInitial;await route.fulfill({json:{currentLevel:'A1'}});return true;}
  if(url.pathname===cefrEndpoint+'/manual'){assert.equal(route.request().postDataJSON().level,'B2');await route.fulfill({json:{state:'saved',level:'B2'}});return true;}
  return false;
 }});

 const questionSkills=['grammar','vocabulary','listening','reading','use'];
 const questionSet=questionSkills.flatMap(skill=>Array.from({length:['reading','use'].includes(skill)?4:3},(_,i)=>({
  id:skill+'-'+i,skill,q:skill+' synthetic question '+i,options:['One','Two','Three','Four'],passage:null,audio:null,
 })));
 let levelAttempt='first',levelExpired=false;
 const levelBoot=async page=>page.evaluate(async()=>{
  const {mount}=await import('/modules/study-plan/level-check.js');
  const {default:dict}=await import('/js/i18n/en.js');
  mount({root:document.querySelector('#root'),session:{user:{id:'fixture-owner',role:'owner'}},locale:'en',
   signal:new AbortController().signal,dict,url:new URL(location.href)});
 });
 await check('protected level check restores the same attempt and isolates a replaced attempt',async page=>{
  await levelBoot(page);
  await page.getByRole('radio',{name:/Two/}).click();
  await page.locator('[data-level-next]').click();
  await page.getByRole('radio',{name:/Three/}).click();
  await page.reload();await levelBoot(page);
  await page.locator('[data-level-step="1"][aria-current=step]').waitFor();
  assert.equal(await page.getByRole('radio',{name:/Three/}).getAttribute('aria-checked'),'true');
  levelAttempt='replacement';
  await page.reload();await levelBoot(page);
  await page.locator('[data-level-step="0"][aria-current=step]').waitFor();
  assert.equal(await page.locator('[role=radio][aria-checked=true]').count(),0);
  levelExpired=true;
  await page.reload();await levelBoot(page);
  await page.getByRole('button',{name:'Start test'}).waitFor();
 },{routes:async(route,url)=>{
  if(url.pathname!==cefrEndpoint)return false;
  await route.fulfill({json:levelExpired?{state:'select',levels:['A1','A2','B1','B2','C1','C2']}:
   {state:'quiz',attemptId:levelAttempt,level:'B1',expiresAt:'2099-01-01T00:00:00Z',questions:questionSet}});
  return true;
 }});

 const mockId='00000000-0000-4000-8000-000000000041';
 const draftPath='/api/mocks/attempts/'+mockId;
 const mockSnapshot=()=>({ok:true,serverNow:new Date().toISOString(),attempt:{id:mockId,title:'Fixture mock',track:'academic',
  sections:[{skill:'writing',position:1,status:'in_progress',deadlineAt:new Date(Date.now()+600000).toISOString()}],
  writingTasks:[{taskType:'task1',prompt:'Describe the synthetic diagram.'},{taskType:'task2',prompt:'Write a synthetic argument.'}],speakingParts:[]}});
 let canSaveMock=false,savedMock=null,draftRequests=0;
 const mockBoot=async page=>page.evaluate(async id=>{
  const {renderExamRunnerScreen}=await import('/modules/mocks/runner.js');
  const {default:dict}=await import('/js/i18n/en.js');
  const root=document.querySelector('#root');
  const controller=new AbortController();
  await renderExamRunnerScreen({signal:controller.signal,locale:'en',dict,
   session:{user:{id:'fixture-student',role:'student'}},url:new URL(location.href),
   navigate(){controller.abort();root.textContent='Catalogue';}},root,id);
 },mockId);
 await check('Mock Back stays on 503, recovers a writing draft on refresh, and retries the same answer',async page=>{
  await mockBoot(page);
  const editor=page.locator('[data-mock-writing-editor=task1]');
  await editor.fill('This synthetic answer should survive the failed request.');
  await page.locator('[data-mock-back-catalogue]').click();
  await page.locator('[data-mock-leave-notice] [role=alert]').waitFor();
  assert(await editor.isEditable());
  assert(draftRequests>=1);
  page.on('dialog',dialog=>void dialog.accept());
  await page.reload();await mockBoot(page);
  assert.equal(await editor.inputValue(),'This synthetic answer should survive the failed request.');
  canSaveMock=true;
  await page.locator('[data-mock-back-catalogue]').click();
  await page.getByText('Catalogue',{exact:true}).waitFor();
  assert.equal(savedMock.content,'This synthetic answer should survive the failed request.');
  assert.equal(savedMock.taskType,'task1');
 },{routes:async(route,url)=>{
  if(url.pathname===draftPath){await route.fulfill({json:mockSnapshot()});return true;}
  if(url.pathname===draftPath+'/sections/writing/draft'){
   draftRequests++;
   if(canSaveMock){savedMock=route.request().postDataJSON();await route.fulfill({json:{ok:true,revision:savedMock.revision}});}
   else await route.fulfill({status:503,json:{error:'temporarily_unavailable'}});
   return true;
  }
  return false;
 }});

 const playback=[];
 await check('Mock Listening resumes an audio stall from the last time without remounting',async page=>{
  await page.clock.install();
  await page.evaluate(()=>{
   Object.defineProperties(HTMLMediaElement.prototype,{
    paused:{get(){return !this.fixturePlaying;}},
    readyState:{get(){return 4;}},
    seekable:{get(){return {length:1,start:()=>0,end:()=>60};}},
    currentTime:{get(){return this.fixtureTime??0;},set(value){this.fixtureTime=value;}},
   });
   HTMLMediaElement.prototype.play=function(){
    this.fixturePlaying=true;
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
   };
   HTMLMediaElement.prototype.pause=function(){this.fixturePlaying=false;};
   HTMLMediaElement.prototype.load=function(){this.fixturePlaying=false;this.fixtureTime=0;};
  });
  await mockBoot(page);
  const player=page.locator('[data-mock-audio-player]');
  await page.locator('[data-mock-listening-status="playing"]').waitFor();
  await player.evaluate(node=>{
   window.fixtureAudio=node;
   node.currentTime=12.5;
   node.dispatchEvent(new Event('waiting'));
  });
  await page.locator('[data-mock-listening-status="buffering"]').waitFor();
  await page.clock.runFor(8600);
  await page.locator('[data-mock-listening-status="playing"]').waitFor();
  assert.deepEqual(playback.map(item=>[item.action,item.positionMs]),[
   ['start',0],['interrupt',12500],['resume',12500],
  ]);
  assert.equal(await player.evaluate(node=>node===window.fixtureAudio&&node.currentTime===12.5),true);
 },{routes:async(route,url)=>{
  if(url.pathname===draftPath){
   const snapshot=mockSnapshot(),section=snapshot.attempt.sections[0];
   Object.assign(section,{skill:'listening',material:{audioUrl:'/fixture-audio.mp3',
    questions:Array.from({length:40},(_,index)=>({id:'fixture-'+index,questionNo:index+1,
     sectionNo:Math.floor(index/10)+1,type:'short_answer',questionText:'Synthetic answer '+(index+1)}))}});
   await route.fulfill({json:snapshot});return true;
  }
  if(url.pathname===draftPath+'/listening/playback'){
   const body=route.request().postDataJSON();playback.push(body);
   await route.fulfill({json:{playback:{status:body.action==='interrupt'?'interrupted':'playing',positionMs:body.positionMs}}});return true;
  }
  if(url.pathname==='/fixture-audio.mp3'){await route.fulfill({body:mp3(),contentType:'audio/mpeg'});return true;}
  return false;
 }});

 const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6XcAAAAASUVORK5CYII=';
 function giftFixture(id,key,imageData){
  return {id,key,imageData,titleEn:key,titleUz:key,descriptionEn:'Fixture artwork',descriptionUz:'Fixture',category:'badge',stock:3,coins:5};
 }
 const goodGift=giftFixture('00000000-0000-4000-8000-000000000041','Valid artwork',pixel);
 let order=null;
 const purchaseIds=[];
 await check('gift catalogue renders valid artwork and reconciles a purchase with a missing ACK',async page=>{
  await page.evaluate(async()=>{
   const {showCoinFeature}=await import('/modules/study-plan/coin-market.js');
   const {default:dict}=await import('/js/i18n/en.js');
   await showCoinFeature({locale:'en',dict,session:{user:{id:'fixture-student',role:'student'}},
    signal:new AbortController().signal,state:{}},'gifts',document.querySelector('#root'));
  });
  const good=page.locator('[data-gift="Valid artwork"]'),bad=page.locator('[data-gift="Bad artwork"]');
  await good.getByRole('img').waitFor();
  await good.getByRole('img').evaluate(image=>image.decode());
  assert.equal(await bad.getByRole('img').count(),0);
  await good.getByRole('button',{name:'Buy gift'}).click();
  await page.getByRole('button',{name:'Yes',exact:true}).click();
  await page.getByText('Receipt: fixture-receipt',{exact:false}).waitFor();
  assert.equal(purchaseIds.length,1);
  await good.getByRole('button',{name:'Owned'}).waitFor();
 },{routes:async(route,url)=>{
  if(url.pathname==='/api/coins/gifts')await route.fulfill({json:{gifts:[goodGift,giftFixture('bad','Bad artwork','data:image/svg+xml;base64,eA==')]}});
  else if(url.pathname==='/api/coins/purchases')await route.fulfill({json:{purchases:order?[order]:[]}});
  else if(url.pathname==='/api/coins/wallet')await route.fulfill({json:{balance:order?3:8}});
  else if(url.pathname.endsWith('/purchase')){
   purchaseIds.push(route.request().postDataJSON().requestId);
   order={id:'fixture-receipt',status:'pending',giftId:goodGift.id};
   await route.abort('failed');
  }else return false;
  return true;
 }});
 await check('public level check keeps the same question and option order after refresh',async page=>{
  const boot=()=>page.evaluate(async()=>{
   const {mountLanding}=await import('/modules/landing-page.js');
   await mountLanding({root:document.querySelector('#root'),signal:new AbortController().signal,navigate(){}});
  });
  await boot();
  await page.locator('#app [data-a=start]').click();
  await page.locator('#app [data-a=pick]').first().click();
  await page.locator('#app [data-a=next]').click();
  const before=await page.locator('#app').innerText();
  const options=await page.locator('#app [data-a=pick]').allTextContents();
  await page.reload();await boot();
  assert.deepEqual(await page.locator('#app [data-a=pick]').allTextContents(),options);
  assert.equal((await page.locator('#app').innerText()).split('\n')[0],before.split('\n')[0]);
  await page.locator('#app [data-a=prev]').click();
  assert.equal(await page.locator('#app [data-a=pick][aria-pressed=true]').count(),1);
 });

 let assignmentAccount='fixture-student',assignmentRevision=null;
 const assignmentId='00000000-0000-4000-8000-000000000064';
 const assignmentFixture={id:assignmentId,title:'Synthetic assignment',description:null,instructions:null,status:'in_progress',dueAt:null,
  content:{module:'writing',contentType:'task2',sourceRef:'fixture',versionId:'00000000-0000-4000-8000-000000000065',versionNo:1,versionStatus:'published'}};
 const assignmentsBoot=page=>page.evaluate(async account=>{
  const {mount}=await import('/modules/assignments/index.js');
  const {default:dict}=await import('/js/i18n/en.js');
  mount({root:document.querySelector('#root'),session:{user:{id:account,role:'student'}},
   signal:new AbortController().signal,locale:'en',dict,url:new URL(location.href),navigate(){}});
 },assignmentAccount);
 await check('Assignment restores long text only for the original account and revision',async page=>{
  await assignmentsBoot(page);
  await page.locator('[data-assignment-local-status][hidden]').waitFor({state:'attached'});
  const editor=page.locator('[data-assignment-response]');
  const answer='A'.repeat(20000);
  await editor.fill(answer);
  await page.locator('[data-assignment-local-status]:not([hidden])').waitFor();
  await page.reload();await assignmentsBoot(page);
  await page.waitForFunction(()=>document.querySelector('[data-assignment-response]')?.value.length===20000);
  assert.equal(await editor.inputValue(),answer);
  assignmentAccount='another-account';
  await page.reload();await assignmentsBoot(page);
  assert.equal(await editor.inputValue(),'');
  assignmentAccount='fixture-student';
  assignmentRevision='00000000-0000-4000-8000-000000000067';
  await page.reload();await assignmentsBoot(page);
  await page.getByText('Review your earlier draft',{exact:true}).waitFor();
  assert.equal(await editor.inputValue(),'Newer answer on the server.');
 },{routes:async(route,url)=>{
  const query=url.searchParams;
  if(url.pathname==='/api/assignments')await route.fulfill({json:{ok:true,assignments:[assignmentFixture]}});
  else if(url.pathname==='/api/frontend/view'&&query.get('region')==='assignmentDetails'){
   await route.fulfill({json:{version:1,route:'/app/assignments',region:'assignmentDetails',
    data:{assignmentDetails:[{assignmentId,responseId:assignmentRevision,
     response:assignmentRevision?'Newer answer on the server.':null,evaluation:null,materials:[]}]}}});
  }else return false;
  return true;
 }});

 await check('Grammar Retry closes pending permission and active capture',async page=>{
  await page.evaluate(async()=>{
   const {renderInteractiveBook}=await import('/modules/grammar/book-runtime.js');
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:()=>new Promise(resolve=>{
    window.resolveMic=()=>resolve({getTracks:()=>[{stop(){window.fixtureStops++;}}]});
   })});
   window.fixtureStops=0;window.fixtureRecorders=0;
   window.MediaRecorder=class {
    constructor(){window.fixtureRecorders++;this.state='inactive';}
    start(){this.state='recording';}
    stop(){this.state='inactive';this.onstop?.();}
   };
   localStorage.setItem('fixture-book',JSON.stringify({'u-1':{0:{0:1}}}));
   document.querySelector('#root').innerHTML='<nav id="nav"></nav><main id="units"></main>';
   const speak={kind:'speak',letter:'A',instr:'Speak.',items:[{q:'Speak now',a:['Sample']}]};
   const write={kind:'write',letter:'B',instr:'Write.',min:1,model:'Sample'};
   const stages=[speak,write,write,write].map((exercise,i)=>({n:i+1,name:'Stage '+i,sub:'Fixture',ex:[exercise]}));
   renderInteractiveBook(document,[{id:'u-1',code:'B1',title:'Fixture',lessons:1,stages,
    rule:{title:'Fixture',table:[['Rule'],['Test']],points:[],examples:[]}}],new AbortController().signal,'fixture-book','B1');
  });
  const retry=page.locator('[data-grammar-exercise-retry="0:0"]');
  await page.getByRole('button',{name:'● Yozish',exact:true}).click();
  await retry.click();
  await page.evaluate(()=>window.resolveMic());
  await page.waitForFunction(()=>window.fixtureStops===1);
  assert.equal(await page.evaluate(()=>window.fixtureRecorders),0);
  const record=page.getByRole('button',{name:'● Yozish',exact:true});
  await record.click();await page.evaluate(()=>window.resolveMic());
  await page.getByRole('button',{name:'■ To‘xtatish',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.fixtureRecorders),1);
 });
 const videoBytes=Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAALMEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggK27AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAk4gAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIa75FMXil606cgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QHc1lA4JCwgRC6gRCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WIa75FMXil605nyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAxLjI1MDAwMDAwMAAfQ7Z1QQ3ngQCjuYEAAIBwAgCdASoQABAAAEcIhYWIhYSIAgICdaoCDL3OAP7/jeT//bQP/20D/9tA/+2gf43m81qxAKOVgQB9ALEBAAEQEAAYABhYL/QACAAAo5WBAPoAsQEAARAQABgAGFgv9AAIAACjlYEBdwCxAQABEBAAGAAYWC/0AAgAAKOVgQH0ALEBAAEQEAAYABhYL/QACAAAo5WBAnEAsQEAARAQABgAGFgv9AAIAACjlYEC7gCxAQABEBAAGAAYWC/0AAgAAKOVgQNrALEBAAEQEBRgAGFgv9AAIAAAo5WBA+gAsQEAARAQABgAGFgv9AAIAACjlYEEZQCxAQABEBAAGAAYWC/0AAgAABxTu2uRu4+zgQC3iveBAfGCAaPwgQM=','base64');
 let endProgress=0;
 await check('a real direct video ended event sends exactly one terminal checkpoint',async page=>{
  await page.evaluate(async()=>{
   const {createVideoStudio}=await import('/modules/video/studio.js');
   const {default:dict}=await import('/js/i18n/en.js');
   const studio=createVideoStudio({dict,locale:'en',signal:new AbortController().signal},{mode:'standalone',video:{
    videoLesson:{id:'fixture-video',provider:'direct',title:'Synthetic clip',durationSeconds:null},
    directMedia:{src:'/clip.webm'},questions:[],progress:null,vocabulary:{items:[]}
   }});
   document.querySelector('#root').append(studio.node);
  });
  await page.locator('[data-direct-player] button').first().click();
  await page.locator('[data-video-state=completed]').waitFor();
  assert.equal(endProgress,1);
 },{routes:async(route,url)=>{
  if(url.pathname==='/clip.webm')await route.fulfill({body:videoBytes,contentType:'video/webm'});
  else if(url.pathname==='/api/video-lessons/fixture-video/progress'){
   const body=route.request().postDataJSON();
   assert.equal(body.ended,true);assert(body.watchedSeconds>0);
   endProgress++;
   await route.fulfill({json:{state:'completed',watchedSeconds:1,durationSeconds:null}});
  }else return false;
  return true;
 }});

 const sampleRate=8000,frames=sampleRate*4,wav=Buffer.alloc(44+frames*2);
 wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
 wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sampleRate,24);wav.writeUInt32LE(sampleRate*2,28);
 wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*2,40);
 const listeningMaterial={audioUrl:'/fixture-audio.wav',questions:[{id:'q1',questionText:'A synthetic Listening question'}]};
 const readingMaterial={passages:[{id:'p1',bodyText:'A synthetic Reading passage.'}],
  questions:[{id:'q1',questionText:'A synthetic Reading question'}]};
 const parts=Array.from({length:4},(_,index)=>({url:'/fixture-mock-part-'+(index+1)+'.wav',duration:4}));
 for(const resume of [false,true]){
  const playback=[],served=new Set();
  const startMs=resume?9000:0;
  await check('Mock split recording '+(resume?'resumes inside Part 3':'plays all four Parts without restarting the exam'),async page=>{
   await mockBoot(page);
   const audio=page.locator('[data-mock-audio-player]');
   try{await page.locator('[data-mock-listening-status="playing"]').waitFor({timeout:9000});}
   catch(error){
    const state=await audio.evaluate(node=>({time:node.currentTime,duration:node.duration,
     readyState:node.readyState,seekable:Array.from({length:node.seekable.length},(_,i)=>[node.seekable.start(i),node.seekable.end(i)])}));
    throw new Error('Mock did not start: '+JSON.stringify(state),{cause:error});
   }
   const position=await audio.evaluate(node=>[node.currentSrc.split('/').at(-1),node.currentTime]);
   assert.equal(position[0],resume?'fixture-mock-part-3.wav':'fixture-mock-part-1.wav');
   if(resume)assert.ok(position[1]>=.95&&position[1]<3,'Unexpected resumed position: '+position[1]);
   await page.locator('[data-mock-listening-status="completed"]').waitFor({timeout:24000});
   assert.deepEqual([...served],parts.slice(resume?2:0).map(track=>track.url));
   assert.deepEqual(playback.filter(item=>item.action!=='heartbeat').map(item=>[item.action,item.positionMs]),
    [[resume?'resume':'start',startMs],['complete',16000]]);
  },{routes:async(route,url)=>{
   if(url.pathname===draftPath){
    const snapshot=mockSnapshot(),section=snapshot.attempt.sections[0];
    Object.assign(section,{skill:'listening',playback:{status:resume?'interrupted':'not_started',positionMs:startMs},
     material:{audioUrl:parts[0].url,recordingParts:parts,questions:Array.from({length:40},(_,index)=>({
      id:'fixture-'+index,questionNo:index+1,sectionNo:Math.floor(index/10)+1,
      type:'short_answer',questionText:'Synthetic answer '+(index+1),
     }))}});
    await route.fulfill({json:snapshot});return true;
   }
   if(parts.some(track=>track.url===url.pathname)){
    served.add(url.pathname);
    const match=route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
    const start=Number(match?.[1]??0),end=Math.min(wav.length-1,match?.[2]?Number(match[2]):Infinity);
    await route.fulfill({status:match?206:200,body:wav.subarray(start,end+1),contentType:'audio/wav',
     headers:{'Accept-Ranges':'bytes',...(match?{'Content-Range':`bytes ${start}-${end}/${wav.length}`}:{})}});
    return true;
   }
   if(url.pathname===draftPath+'/listening/playback'){
    const action=route.request().postDataJSON();playback.push(action);
    await route.fulfill({json:{playback:{status:action.action==='complete'?'completed':'playing',positionMs:action.positionMs}}});
    return true;
   }
   return false;
  }});
 }
 for(const mode of ['range','full','invalid']){
  const actions=[],reads=[];
  await check('Mock single recording reload: '+mode,async page=>{
   await mockBoot(page);
   const audio=page.locator('[data-mock-audio-player]');
   if(mode==='invalid'){
    await page.getByRole('button',{name:'Retry audio',exact:true}).waitFor();
    assert.equal(await audio.evaluate(a=>a.paused),true);
    assert.deepEqual(actions.map(p=>p.action),['resume','interrupt']);
    assert.equal(actions.at(-1).positionMs,1500);
    assert.equal(reads.filter(r=>r==='fetch').length,1);
    return;
   }
   await page.locator('[data-mock-listening-status="playing"]').waitFor();
   const pos=await audio.evaluate(a=>[a.currentTime,a.currentSrc.startsWith('blob:'),a.paused]);
   assert(pos[0]>=1.45&&pos[0]<3,'Unexpected position: '+pos[0]);
   assert.deepEqual(pos.slice(1),[mode==='full',false]);
   assert.equal(reads.filter(r=>r==='fetch').length,mode==='full'?1:0);
   assert.equal(actions[0].action,'resume');
   assert.equal(actions[0].positionMs,1500);
  },{routes:async(route,url)=>{
   if(url.pathname===draftPath){
    const snapshot=mockSnapshot(),section=snapshot.attempt.sections[0];
    Object.assign(section,{skill:'listening',playback:{status:'interrupted',positionMs:1500},
     material:{...listeningMaterial,questions:Array.from({length:40},(_,i)=>({
      id:'item-'+(i+1),questionNo:i+1,sectionNo:Math.floor(i/10)+1,
      type:'short_answer',questionText:'Practice question '+(i+1),
     }))}});
    await route.fulfill({json:snapshot});return true;
   }
   if(url.pathname==='/fixture-audio.wav'){
    const type=route.request().resourceType();
    reads.push(type);
    if(mode==='invalid'&&type==='fetch'){
     await route.fulfill({status:200,body:'not audio',contentType:'text/html'});return true;
    }
    const ranged=mode==='range';
    await route.fulfill({status:ranged?206:200,body:wav,contentType:'audio/wav',
     headers:ranged?{'Accept-Ranges':'bytes','Content-Range':'bytes 0-'+(wav.length-1)+'/'+wav.length}:{}});
    return true;
   }
   if(url.pathname===draftPath+'/listening/playback'){
    const action=route.request().postDataJSON();actions.push(action);
    await route.fulfill({json:{playback:{status:action.action==='interrupt'?'interrupted':'playing',positionMs:action.positionMs}}});return true;
   }
   return false;
  }});
 }
 for(const blocked of [false,true]){
 await check('Mock section transition releases a playing Listening audio element'+(blocked?' after user activation':''),async page=>{
  if(blocked)await page.evaluate(()=>{
   const play=HTMLMediaElement.prototype.play;
   HTMLMediaElement.prototype.play=function(...args){
    if(!this.hasAttribute('data-mock-audio-player'))return play.apply(this,args);
    HTMLMediaElement.prototype.play=play;
    return Promise.reject(new DOMException('Autoplay blocked','NotAllowedError'));
   };
  });
  await mockBoot(page);
  const audio=page.locator('[data-mock-audio-player]');
  const handle=await audio.elementHandle();
  if(blocked){
   await page.locator('[data-mock-listening-status="waiting_for_gesture"]').waitFor();
   await page.getByRole('button',{name:'Enable audio',exact:true}).click();
  }else{
   await page.locator('[data-mock-listening-status="playing"]').waitFor();
   assert(await page.locator('[data-mock-listening-play]').isHidden());
  }
  await page.waitForFunction(()=>document.querySelector('[data-mock-audio-player]')?.paused===false);
  await page.locator('[data-mock-submit-section=listening]').click();
  await page.locator('[data-mock-submit-section=reading]').waitFor();
  assert.deepEqual(await handle.evaluate(node=>[node.paused,node.hasAttribute('src'),node.isConnected]),[true,false,false]);
 },{routes:async(route,url)=>{
  if(url.pathname===draftPath){
   const snapshot=mockSnapshot(),deadlineAt=new Date(Date.now()+600000).toISOString();
   snapshot.attempt.sections=[
    {skill:'listening',position:1,status:'in_progress',deadlineAt,material:listeningMaterial,questionCount:1},
    {skill:'reading',position:2,status:'in_progress',deadlineAt,material:readingMaterial,questionCount:1}
   ];
   await route.fulfill({json:snapshot});
  }else if(url.pathname==='/fixture-audio.wav')await route.fulfill({body:wav,contentType:'audio/wav'});
  else if(url.pathname===draftPath+'/listening/playback')await route.fulfill({json:{playback:{status:'playing',positionMs:0}}});
  else if(url.pathname===draftPath+'/sections/listening/submit')await route.fulfill({json:{status:'completed',allSectionsSubmitted:false}});
  else return false;
  return true;
 }});
 }
 await check('Grammar catalogue reaches page 3 with 49 lessons',async page=>{
  const boot=()=>page.evaluate(async()=>{
   const {mount}=await import('/modules/grammar/lessons.js');
   const {default:dict}=await import('/js/i18n/en.js');
   mount({root:document.querySelector('#root'),url:new URL(location.href),locale:'en',dict,
    signal:new AbortController().signal,navigate(){},session:{user:{id:'fixture',role:'student'}}});
  });
  const rows=page.locator('[data-grammar-lesson]');
  for(const [number,count] of [[1,24],[2,24],[3,1]]){
   await page.goto(origin+'/fixture-grammar?page='+number);await boot();
   await rows.first().waitFor();
   assert.equal(await rows.count(),count);
   assert.equal(await page.locator('a[rel=prev]').count(),number===1?0:1);
   assert.equal(await page.locator('a[rel=next]').count(),number===3?0:1);
   if(number<3)assert.equal(await page.locator('a[rel=next]').getAttribute('href'),'/fixture-grammar?page='+(number+1));
  }
  await page.goBack();await boot();await rows.first().waitFor();assert.equal(await rows.count(),24);
 },{routes:async(route,url)=>{
  if(url.pathname!=='/api/frontend/view')return false;
  const query=url.searchParams.get('route');
  const number=Number(new URL(query,origin).searchParams.get('page'))||1;
  const start=(number-1)*24;
  const rows=Array.from({length:Math.max(0,Math.min(24,49-start))},(_,i)=>({
   id:'00000000-0000-4000-8000-'+String(start+i+1).padStart(12,'0'),title:'Synthetic Grammar '+(start+i+1),
   summary:null,estimatedMinutes:null,hasTeacherNotes:false,hasMedia:false,
  }));
  await route.fulfill({json:{version:1,route:query,data:{library:{rows,hasMore:start+24<49}}}});return true;
 }});

 let sendOriginalRanking;
 const originalRanking=new Promise(resolve=>{sendOriginalRanking=resolve;});
 await check('Guardian leaderboard keeps the selected child when the previous response is late',async page=>{
  await page.evaluate(async()=>{
   const {mount}=await import('/modules/guardian/leaderboard.js');
   const {default:dict}=await import('/js/i18n/en.js');
   await mount({root:document.querySelector('#root'),url:new URL(location.href),locale:'en',dict,signal:new AbortController().signal});
  });
  const next=page.getByRole('button',{name:'Child B'});
  await next.click();
  await page.getByText('B alias',{exact:false}).waitFor();
  const old=page.waitForResponse(response=>response.url().includes('/one/leaderboard'));
  sendOriginalRanking();await old;
  assert.equal(await next.getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('button',{name:'Child A'}).getAttribute('aria-pressed'),'false');
  assert.equal(new URL(page.url()).searchParams.get('child'),'two');
  assert.equal(await page.getByText('A alias',{exact:false}).count(),0);
 },{routes:async(route,url)=>{
  if(url.pathname==='/api/guardian/children'){
   await route.fulfill({json:{children:[{studentId:'one',name:'Child A'},{studentId:'two',name:'Child B'}]}});return true;
  }
  if(url.pathname.endsWith('/leaderboard')){
   const first=url.pathname.includes('/one/');
   if(first)await originalRanking;
   await route.fulfill({json:{standings:[{alias:first?'A alias':'B alias',mine:true,rank:1,stars:10}],position:1}});
   return true;
  }
  return false;
 }});

 await check('Authored iframe accepts dismiss from its own window and retains its operation allowlist',async page=>{
  await page.evaluate(async()=>{
   const {AUTHORED_SANDBOX,validRuntimeMessage}=await import('/js/generated/authored-sandbox.js');
   const frame=document.createElement('iframe');
   frame.setAttribute('sandbox',AUTHORED_SANDBOX);
   window.frameOperations=[];
   window.addEventListener('message',event=>{
    if(validRuntimeMessage(event,frame.contentWindow,'fixture'))window.frameOperations.push(event.data.op);
   });
   frame.srcdoc='<script>for(const op of ["dismiss-word","unknown-operation"])parent.postMessage({channel:"learners-area-authored-v1",token:"fixture",op},"*")<\/script>';
   document.querySelector('#root').append(frame);
  });
  await page.waitForFunction(()=>window.frameOperations.includes('dismiss-word'));
  assert.deepEqual(await page.evaluate(()=>window.frameOperations),['dismiss-word']);
 },{serviceWorkers:'allow'});

 await check('Report operations radios have English and Uzbek names',async page=>{
  await page.evaluate(async()=>{
   const {render}=await import('/js/generated/reports.js');
   const {default:en}=await import('/js/i18n/en.js');
   const {default:uz}=await import('/js/i18n/uz.js');
   for(const [locale,dict,role] of [['en',en,'admin'],['uz',uz,'owner']]){
    document.querySelector('#root').append(render({dict,locale,role,query:'',students:[],scopes:['operations'],errorText:null}));
   }
  });
  assert(await page.getByRole('radio',{name:'Centre operations only'}).isVisible());
  assert(await page.getByRole('radio',{name:'Faqat markaz operatsiyalari'}).isVisible());
 });
 let previewNum=0;
 const sendBodies=[];
 await check('Guardian unknown send reuses its key and preview_changed requires a fresh preview',async page=>{
  await page.evaluate(async()=>{
   const {mount}=await import('/modules/guardian/guardians.js');
   const {default:dict}=await import('/js/i18n/en.js');
   await mount({root:document.querySelector('#root'),url:new URL(location.href),locale:'en',dict,
    signal:new AbortController().signal,session:{user:{role:'owner'}}});
  });
  await page.getByRole('checkbox',{name:'Select Synthetic learner'}).check();
  await page.getByRole('textbox',{name:'Message text'}).fill('Synthetic fixture message.');
  await page.getByRole('button',{name:'Preview',exact:true}).click();
  const send=page.getByRole('button',{name:/I confirm/});
  await send.click();
  await page.locator('[data-route-usable=management-guardians] [role=alert]').first().waitFor();
  await send.click();
  await page.getByText('Preview the message again.',{exact:false}).waitFor();
  assert.equal(await send.count(),0);
  await page.getByRole('button',{name:'Preview',exact:true}).click();await send.click();
  await page.getByText('1 message(s) queued.',{exact:true}).waitFor();
  assert.equal(sendBodies.length,3);
  assert.equal(sendBodies[0].idempotencyKey,sendBodies[1].idempotencyKey);
  assert.notEqual(sendBodies[1].idempotencyKey,sendBodies[2].idempotencyKey);
  assert.deepEqual(sendBodies.map(b=>b.previewToken),['preview-1','preview-1','preview-2']);
 },{routes:async(route,url)=>{
  const p=url.pathname;
  if(p==='/api/staff/guardian-message-templates')await route.fulfill({json:{templates:[]}});
  else if(p==='/api/staff/guardians')await route.fulfill({json:{page:1,pageSize:25,total:1,
   items:[{linkId:'fixture-link',studentName:'Synthetic learner',status:'linked',relationship:'guardian',guardianName:'Synthetic guardian',channelJoined:true}]}});
  else if(p.endsWith('/guardian-messages/preview')){
   previewNum++;await route.fulfill({json:{count:1,skipped:[],sample:[{studentName:'Synthetic learner',text:'Synthetic fixture message.'}],previewToken:'preview-'+previewNum}});
  }else if(p.endsWith('/guardian-messages/send')){
   sendBodies.push(route.request().postDataJSON());
   if(sendBodies.length===1)await route.abort('failed');
   else if(sendBodies.length===2)await route.fulfill({status:409,json:{error:'preview_changed'}});
   else await route.fulfill({json:{queued:1}});
  }else return false;
  return true;
 }});

 for(const area of ['reading','listening','grammar']){
  const desk='/app/'+area+'/lessons/author';
  const unitId='00000000-0000-4000-8000-000000000061';
  const lessonId='00000000-0000-4000-8000-000000000062';
  const versionId='00000000-0000-4000-8000-000000000063';
  let title='Synthetic draft',allowSave;
  const heldSave=new Promise(resolve=>{allowSave=resolve;});
  const model=()=>({id:lessonId,title,slug:'fixture-lesson',sourceRef:'fixture-lesson',learningArea:area,
   unitId,summary:'',teacherNotes:'',estimatedMinutes:10,blocks:[],live:false,
   draft:{versionId,versionNo:1,publicationState:'draft'},published:null});
  await check(area+' authoring holds the whole desk while Save is awaiting ACK',async page=>{
   await page.evaluate(async url=>{
    const {mount}=await import('/modules/listening/lesson-authoring.js');
    const {default:dict}=await import('/js/i18n/en.js');
    mount({root:document.querySelector('#root'),url:new URL(url,location.href),locale:'en',dict,
     signal:new AbortController().signal,session:{user:{role:'owner'}},navigate(){}});
   },desk);
   await page.locator('[data-lesson-authoring-item]').click();
   const field=page.locator('[data-lesson-authoring-title]');
   await field.fill('Synthetic saved revision');
   await page.locator('[data-lesson-authoring-save]').click();
   await page.locator('[data-lesson-authoring-desk][inert]').waitFor({state:'attached'});
   await page.evaluate(()=>{
    const first=document.querySelector('[data-lesson-authoring-new]');
    window.confirm=()=>true;first.click();
   });
   assert.equal(await field.inputValue(),'Synthetic saved revision');
   allowSave();
   await page.locator('[data-lesson-authoring-desk]:not([inert])').waitFor();
   assert.equal(await field.inputValue(),'Synthetic saved revision');
  },{routes:async(route,url)=>{
   if(url.pathname==='/api/frontend/view')await route.fulfill({json:{version:1,route:desk,data:{
    authorized:true,canPublish:true,lessons:[model()],units:[{id:unitId,label:'Fixture unit',course:'Fixture course'}]
   }}});
   else if(url.pathname.endsWith('/edit'))await route.fulfill({json:{lesson:model()}});
   else if(url.pathname==='/api/admin/content/drafts'){
    await heldSave;title=route.request().postDataJSON().title;
    await route.fulfill({json:{targetId:lessonId}});
   }else return false;
   return true;
  }});
 }
 const classId='00000000-0000-4000-8000-000000000015';
 await check('Teacher Live edit controls have stable names on reopen',async page=>{
  await page.evaluate(async id=>{
   const {detailMount}=await import('/modules/staff-final30/teacher-live.js');
   const {default:dict}=await import('/js/i18n/en.js');
   await detailMount({root:document.querySelector('#root'),url:new URL('/app/teacher/live-classes/'+id,location.href),
    locale:'en',dict,signal:new AbortController().signal,state:{},session:{user:{id:'teacher',role:'teacher'}},navigate(){}});
  },classId);
  const toggle=page.locator('[data-toggle-edit-class]');
  for(let i=0;i<2;i++){
   await toggle.click();
   const form=page.locator('[data-edit-class-form]');
   await form.waitFor();
   const controls=form.getByRole('textbox');
   assert.equal(await controls.count(),3);
   for(const marker of ['title','description','youtube']){
    const input=form.locator('[data-edit-'+marker+']');
    const id=await input.getAttribute('id');
    assert.equal(id,'live-edit-'+marker+'-'+classId);
    const label=await form.locator('label[for="'+id+'"]').textContent();
    assert(await form.getByRole('textbox',{name:label.trim(),exact:true}).isVisible());
   }
   await toggle.click();
   await form.waitFor({state:'detached'});
  }
 },{routes:async(route,url)=>{
  if(url.pathname!=='/api/frontend/staff/teacher-live-class')return false;
  await route.fulfill({json:{version:1,kind:'teacher-live-class',data:{
   liveClass:{id:classId,title:'Synthetic Live',description:'Synthetic description',status:'scheduled',scheduledAt:'2099-01-01T00:00:00Z',
    durationMinutes:45,hasMeetingUrl:false,hasRecordingUrl:false},joinState:'too_early',opensAt:'2099-01-01T00:00:00Z',roster:[],
  }}});
  return true;
 }});
 let resolveActivation;
 const activationReply=new Promise(resolve=>{resolveActivation=resolve;});
 await check('Activation locks Skip and the answer while its verdict is pending',async page=>{
  await page.evaluate(async()=>{
   const {mountTab}=await import('/modules/writing/activation.js');
   const {default:dict}=await import('/js/i18n/en.js');
   mountTab({signal:new AbortController().signal,dict,locale:'en',url:new URL('/app/writing?tab=activation',location.href)},document.querySelector('#root'));
  });
  await page.locator('[data-activation-start]').click();
  const input=page.locator('[data-activation-answer]');
  await input.fill('The synthetic first entry stays selected.');
  await page.locator('[data-activation-check]').click();
  assert(await input.isDisabled());
  assert(await page.getByRole('button',{name:'Skip',exact:true}).isDisabled());
  resolveActivation();
  await page.locator('[data-activation-result=accepted]').waitFor();
  assert.match(await page.locator('[data-activation-item]').innerText(),/first vocabulary entry/);
 },{routes:async(route,url)=>{
  if(url.pathname==='/api/frontend/view')await route.fulfill({json:{version:1,route:'/app/writing?tab=activation',data:{aiReady:true,vocabularyCount:2}}});
  else if(url.pathname==='/api/writing/activation/items')await route.fulfill({json:{items:[{entryId:'first',term:'first vocabulary entry'},{entryId:'second',term:'second vocabulary entry'}]}});
  else if(url.pathname==='/api/writing/activation/check'){
   assert.equal(route.request().postDataJSON().entryId,'first');
   await activationReply;
   await route.fulfill({json:{verdict:'accepted',stats:{attempts:1,accepted:1,needsRevision:0,items:2,usageRecorded:1}}});
  }else return false;
  return true;
 }});

 let releaseQuiz;
 const quizReply=new Promise(resolve=>{releaseQuiz=resolve;});
 await check('Grammar binds the quiz selection and clears stale practice and production verdicts',async page=>{
  await page.evaluate(async()=>{
   const {GrammarQuiz}=await import('/modules/grammar/quiz.js');
   const {PracticeActivities}=await import('/modules/grammar/practice.js');
   const {default:dict}=await import('/js/i18n/en.js');
   const exercises=[{id:'question-one',order:1,options:['Option A','Option B'],promptText:'Fixture quiz',
    translatePromptUz:'Fixture translation',activationPrompt:'Fixture activation',targetStructures:[]}];
   const context={signal:new AbortController().signal,dict};
   document.querySelector('#root').append(GrammarQuiz({context,dict,topicId:'fixture-topic',exercises}),
    PracticeActivities({context,dict,exercises}));
  });
  await page.getByRole('radio',{name:'Option A',exact:true}).check();
  await page.locator('[data-grammar-quiz] > button').click();
  assert(await page.getByRole('radio',{name:'Option B',exact:true}).isDisabled());
  releaseQuiz();
  await page.getByText('Fixture explanation',{exact:false}).first().waitFor();
  for(const [input,button,verdict] of [
   ['[data-translate-input]','[data-translate-check]','[data-translate-verdict]:not([hidden])'],
   ['[data-activate-input]','[data-activate-check]','[data-activate-verdict]:not([hidden])'],
   ['[data-production-answer] textarea','[data-production-answer] button','[data-production-answer] [data-checked-by]:not([hidden])']
  ]){
   await page.locator(input).fill('A synthetic answer.');
   await page.locator(button).click();await page.locator(verdict).waitFor();
   await page.locator(input).fill('This is a changed answer.');
   assert.equal(await page.locator(verdict).count(),0);
  }
 },{routes:async(route,url)=>{
  if(url.pathname==='/api/grammar/topics/fixture-topic/submit'){
   const body=route.request().postDataJSON();
   assert.equal(body.answers[0].selectedOption,'Option A');await quizReply;
   await route.fulfill({json:{results:[{exerciseId:'question-one',isCorrect:true,correctOption:'Option A',explanation:'Fixture explanation'}]}});
  }else if(url.pathname.endsWith('/practice')||url.pathname.endsWith('/produce')){
   await route.fulfill({json:{verdict:'correct',checkedBy:'Fixture evaluator',sampleAnswer:'A synthetic answer.',explanation:'Fixture result.'}});
  }else return false;
  return true;
 }});

 let deliverMoreQuestions;
 const moreQuestionReply=new Promise(resolve=>{deliverMoreQuestions=resolve;});
 await check('Speaking More appends a late response without ending recording',async page=>{
  await page.evaluate(async()=>{
   const {mount}=await import('/modules/speaking/practice.js');
   const {default:dict}=await import('/js/i18n/en.js');
   window.fixtureStops=0;
   const track={stop(){window.fixtureStops++;}};
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>({getTracks:()=>[track]})});
   window.MediaRecorder=class extends EventTarget {
    static isTypeSupported(){return true;}
    constructor(){super();this.state='inactive';}
    start(){this.state='recording';}
    stop(){this.state='inactive';this.dispatchEvent(new Event('stop'));}
   };
   const controller=new AbortController();window.stopFixture=()=>controller.abort();
   mount({root:document.querySelector('#root'),url:new URL('/app/speaking/practice?part=part1&topic=fixture',location.href),
    locale:'en',dict,signal:controller.signal,navigate(){}});
  });
  await page.locator('[data-practice-more-questions]').click();
  await page.locator('[data-local-recorder] button').first().click();
  await page.locator('[data-record-count]').waitFor();
  deliverMoreQuestions();
  await page.getByRole('button',{name:/Synthetic second prompt/}).waitFor();
  assert(await page.locator('[data-record-count]').isVisible());
  assert.equal(await page.evaluate(()=>window.fixtureStops),0);
  assert(await page.locator('[data-practice-more-questions]').isDisabled());
  await page.evaluate(()=>window.stopFixture());
  assert.equal(await page.evaluate(()=>window.fixtureStops),1);
 },{routes:async(route,url)=>{
  if(url.pathname==='/api/speaking/practice/questions'){
   if(url.searchParams.has('cursor')){
    await moreQuestionReply;
    await route.fulfill({json:{prompts:[{id:'prompt-two',part:'part1',promptText:'Synthetic second prompt'}],nextCursor:'more',matching:3}});
   }else await route.fulfill({json:{prompts:[{id:'prompt-one',part:'part1',promptText:'Synthetic first prompt'}],nextCursor:'more',matching:3}});
  }else if(url.pathname==='/api/live-partner')await route.fulfill({json:{ok:true}});
  else return false;
  return true;
 }});
 const paymentA='00000000-0000-4000-8000-000000000071',paymentB='00000000-0000-4000-8000-000000000072';
 let answerPaymentA,firstPaymentRead;
 const pendingPaymentA=new Promise(resolve=>{answerPaymentA=resolve;});
 const paymentAStarted=new Promise(resolve=>{firstPaymentRead=resolve;});
 const paymentPosition={advanceMinor:0,balanceDueMinor:100000,chargedMinor:100000,creditedMinor:0,allocatedMinor:0,refundedMinor:0};
 const paymentProvider={id:'payme',label:'Fixture provider',available:true,minimumMinor:1000,maximumMinor:1000000,environment:'sandbox'};
 const paymentSummary={position:paymentPosition,history:[],providers:[paymentProvider],pagination:{offset:0,total:0},
  beneficiaryName:'Synthetic learner',asOf:'2026-12-01'};
 const paymentRow=(intentId,status)=>({intentId,status,provider:'payme',beneficiaryName:'Synthetic learner',amountMinor:10000,merchantCheckoutUrl:null});
 let bReads=0;
 await check('Payment ignores a late intent A response and a stale pending status for paid B',async page=>{
  await page.evaluate(async oldIntent=>{
   const {mount}=await import('/modules/payments/page.js');
   const {default:dict}=await import('/js/i18n/en.js');
   await mount({root:document.querySelector('#root'),url:new URL('/app/payments?intent='+oldIntent,location.href),
    locale:'en',dict,signal:new AbortController().signal,session:{user:{id:'student',role:'student'}}});
  },paymentA);
  await paymentAStarted;
  await page.locator('#payment-amount').fill('10000');
  await page.locator('[data-payment-form] button[type=submit]').click();
  await page.getByRole('button',{name:'Continue to provider',exact:true}).click();
  const state=page.locator('[data-payment-status]');
  await state.getByText('Payment confirmed',{exact:true}).waitFor();
  answerPaymentA();
  const staleRead=page.waitForResponse(response=>response.url().endsWith(paymentB));
  await state.getByRole('button',{name:'Refresh status',exact:true}).click();
  await staleRead;
  assert.equal(await state.locator('h2').innerText(),'Payment confirmed');
  assert.equal(bReads,2);
 },{routes:async(route,url)=>{
  const p=url.pathname;
  if(p==='/api/finance/me/payments')await route.fulfill({json:paymentSummary});
  else if(p==='/api/finance/me/intents')await route.fulfill({json:paymentRow(paymentB,'pending')});
  else if(p.endsWith(paymentA)){
   firstPaymentRead();
   await pendingPaymentA;
   await route.fulfill({json:paymentRow(paymentA,'pending')}).catch(()=>{});
  }else if(p.endsWith(paymentB)){
   bReads++;await route.fulfill({json:paymentRow(paymentB,bReads===1?'paid':'pending')});
  }else return false;
  return true;
 }});

 await check('Payment clears the old child and aborts its intent request on a child switch',async page=>{
  const childA='fixture-child-a',childB='fixture-child-b';
  let releaseIntent;
  const pending=new Promise(resolve=>{releaseIntent=resolve;});
  await page.context().route('**/api/guardian/**',async route=>{
   const pathname=new URL(route.request().url()).pathname;
   if(pathname==='/api/guardian/children'){
    return route.fulfill({json:{children:[{studentId:childA,name:'First child'},{studentId:childB,name:'Second child'}]}});
   }
   if(pathname.endsWith(paymentA)){
    await pending;
    return route.fulfill({json:{...paymentRow(paymentA,'paid'),beneficiaryName:'First child'}}).catch(()=>{});
   }
   return route.fulfill({json:{...paymentSummary,beneficiaryName:pathname.includes(childA)?'First child':'Second child'}});
  });
  await page.evaluate(async oldIntent=>{
   const nativeFetch=window.fetch.bind(window);
   window.fetch=(url,options)=>{
    if(String(url).endsWith(oldIntent)){
     window.paymentChildStarted=true;
     options.signal.addEventListener('abort',()=>{window.paymentChildAborted=true;},{once:true});
    }
    return nativeFetch(url,options);
   };
   const {mount}=await import('/modules/payments/page.js');
   const {default:dict}=await import('/js/i18n/en.js');
   await mount({root:document.querySelector('#root'),url:new URL('/app/payments?intent='+oldIntent,location.href),
    locale:'en',dict,signal:new AbortController().signal,session:{user:{id:'guardian',role:'guardian'}}});
  },paymentA);
  try{
   const picker=page.locator('#payment-child');
   await page.waitForFunction(()=>window.paymentChildStarted===true);
   await picker.selectOption(childB);
   await page.waitForFunction(()=>window.paymentChildAborted===true);
   releaseIntent();
   await page.locator('[data-payment-form]').waitFor();
   assert.equal(await picker.inputValue(),childB);
   assert(await page.locator('[data-payment-status]').isHidden());
   await page.locator('#payment-amount').fill('10000');
   await page.locator('[data-payment-form] button[type=submit]').click();
   await page.getByText(/Second child ·/).waitFor();
  }finally{releaseIntent();}
 });

 if(process.env.PART3_GPU==='1')await check('Campus auto mode renders on demand and resumes with an OS preference change',async page=>{
  await page.evaluate(async()=>{
   const {LearnersAreaCampusScene}=await import('/campus/v2/src/campus-scene.js');
   const root=document.querySelector('#root');
   root.style.cssText='width:300px;height:300px;position:relative';
   const request=window.requestAnimationFrame.bind(window);
   window.sceneFrames=0;
   window.requestAnimationFrame=callback=>request(timestamp=>{window.sceneFrames++;callback(timestamp);});
   window.sceneFixture=new LearnersAreaCampusScene(root,{motion:'auto'});
  });
  await page.waitForFunction(()=>window.sceneFrames>0);
  assert(await page.evaluate(()=>window.sceneFixture.reducedMotion));
  const frames=await page.evaluate(()=>window.sceneFrames);
  await page.waitForTimeout(600);
  assert(await page.evaluate(frames=>window.sceneFrames-frames<=2,frames));
  await page.evaluate(()=>{document.querySelector('#root').style.width='320px';});
  await page.waitForFunction(()=>window.sceneFixture.width===320);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!window.sceneFixture.reducedMotion);
  const running=await page.evaluate(()=>window.sceneFrames);
  await page.waitForFunction(running=>window.sceneFrames>running+2,running);
  await page.evaluate(()=>window.sceneFixture.destroy());
  const frozen=await page.evaluate(()=>window.sceneFrames);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>window.sceneFrames),frozen);
 },{width:390,height:844,reducedMotion:'reduce'});
 const uploadWav=Buffer.alloc(1024*1024+44);
 uploadWav.write('RIFF',0);uploadWav.writeUInt32LE(uploadWav.length-8,4);uploadWav.write('WAVEfmt ',8);
 uploadWav.writeUInt32LE(16,16);uploadWav.writeUInt16LE(1,20);uploadWav.writeUInt16LE(1,22);
 uploadWav.writeUInt32LE(16000,24);uploadWav.writeUInt32LE(32000,28);uploadWav.writeUInt16LE(2,32);
 uploadWav.writeUInt16LE(16,34);uploadWav.write('data',36);uploadWav.writeUInt32LE(uploadWav.length-44,40);
 for(const [surface,purpose] of [['learner Speaking','speaking_recording'],['lesson authoring','material_block'],['staff material','material_primary']]){
  const desk='/app/listening/lessons/author';
  const unitId='00000000-0000-4000-8000-000000000081';
  const attemptId='00000000-0000-4000-8000-000000000082';
  const objectKey='fixture/'+purpose+'/audio';
  const calls={intent:0,bytes:0,finalize:0,attach:0,submit:0};
  let uploadId;
  await check('Upload retries lost finalization ACK in '+surface,async page=>{
   await page.evaluate(async({purpose,desk})=>{
    const {default:dict}=await import('/js/i18n/en.js');
    const context={root:document.querySelector('#root'),locale:'en',dict,signal:new AbortController().signal,
     session:{user:{role:'owner'}},navigate(){}};
    if(purpose==='material_block'){
     const {mount}=await import('/modules/listening/lesson-authoring.js');
     mount({...context,url:new URL(desk,location.href)});
    }else if(purpose==='material_primary'){
     const {primaryField}=await import('/modules/staff-final30/speaking.js');
     const field=primaryField(context,{value:{mode:'empty'},onChange(){}});
     context.root.append(field.node);window.readUploadState=()=>field.value;
    }else{
     const {questionRecorder}=await import('/modules/speaking/ai.js');
     Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>({getTracks:()=>[{stop(){}}]})});
     window.MediaRecorder=class extends EventTarget{
      static isTypeSupported(){return true;}
      constructor(){super();this.state='inactive';this.mimeType='audio/webm';}
      start(){this.state='recording';}
      stop(){
       this.state='inactive';
       const sample=new Uint8Array(1024*1024);sample.set([0x1a,0x45,0xdf,0xa3]);
       const data=new Event('dataavailable');data.data=new Blob([sample],{type:this.mimeType});
       this.dispatchEvent(data);this.dispatchEvent(new Event('stop'));
      }
     };
     context.root.append(questionRecorder(context,{prompt:{id:'fixture-prompt',part:'part1',promptText:'Fixture Speaking'},index:1}).node);
    }
   },{purpose,desk});
   const file={name:'fixture.wav',mimeType:'audio/wav',buffer:uploadWav};
   if(purpose==='material_block'){
    await page.locator('[data-lesson-authoring-new]').click();
    await page.locator('[data-lesson-authoring-add=audio]').click();
    const chooser=page.waitForEvent('filechooser');
    await page.locator('[data-lesson-authoring-upload]').click();
    await (await chooser).setFiles(file);
    await page.locator('[data-lesson-upload-retry]').click();
    await page.locator('[data-lesson-authoring-object]').waitFor();
   }else if(purpose==='material_primary'){
    await page.locator('[data-primary-file]').setInputFiles(file);
    await page.locator('[data-primary-retry]').click();
    await page.locator('[data-primary-state=complete]').waitFor();
    assert.equal(await page.evaluate(()=>Boolean(window.readUploadState().file)),false);
   }else{
    await page.locator('[data-speak-start]').click();
    await page.locator('[data-speak-stop]').click();
    await page.locator('[data-speak-submit]').click();
    await page.locator('[data-question-recorder] [role=alert]').filter({hasText:/\S/}).waitFor();
    await page.locator('[data-speak-submit]').click();
    await page.locator('[data-speak-done]').waitFor();
   }
   assert.deepEqual(calls,{intent:1,bytes:1,finalize:2,attach:purpose==='speaking_recording'?1:0,submit:purpose==='speaking_recording'?1:0});
  },{routes:async(route,url)=>{
   const p=url.pathname;
   if(p==='/api/uploads/intent'){
    const body=route.request().postDataJSON();
    assert.equal(body.purpose,purpose);assert(body.size>=1024*1024);uploadId=body.requestId;calls.intent++;
    await route.fulfill({json:{uploadId,mode:'proxy',objectKey}});
   }else if(p==='/api/uploads'){
    assert(route.request().postDataBuffer().length>=1024*1024);calls.bytes++;
    await route.fulfill({json:{ok:true,uploadId,objectKey}});
   }else if(p==='/api/uploads/finalize'){
    assert.equal(route.request().postDataJSON().uploadId,uploadId);calls.finalize++;
    if(calls.finalize===1)await route.abort('failed');
    else await route.fulfill({json:{ok:true,uploadId,objectKey}});
   }else if(p==='/api/frontend/view')await route.fulfill({json:{version:1,route:desk,data:{authorized:true,canPublish:true,lessons:[],units:[{id:unitId,label:'Fixture unit',course:'Fixture course'}]}}});
   else if(p==='/api/speaking/attempts')await route.fulfill({json:{attempt:{id:attemptId}}});
   else if(p==='/api/live-partner')await route.fulfill({json:{ok:true}});
   else if(p.endsWith(attemptId+'/submit')){calls.submit++;await route.fulfill({json:{ok:true}});}
   else if(p.endsWith(attemptId)){calls.attach++;await route.fulfill({json:{ok:true}});}
   else return false;
   return true;
  }});
 }

 await check('old-tab failure preserves an editable draft and offers a manual update',async page=>{
  await page.evaluate(async()=>{
   const {createRouter}=await import('/js/router.js');
   const root=document.querySelector('#root');
   const router=createRouter({root,
    routes:[{pattern:'/',load:async()=>({mount({root}){const editor=document.createElement('textarea');editor.setAttribute('aria-label','Local draft');root.append(editor);}})},
     {pattern:'/fixture-next',load:()=>import('/unavailable-chunk.js')}],
    onError:()=>{root.textContent='Generic error';}
   });
   await router.start();window.fixtureRouter=router;
  });
  const draft=page.getByRole('textbox',{name:'Local draft'});
  await draft.fill('Synthetic unsaved draft');
  await page.evaluate(()=>window.fixtureRouter.navigate('/fixture-next'));
  await page.getByRole('button',{name:'Open updated page'}).waitFor();
  assert.equal(await draft.inputValue(),'Synthetic unsaved draft');
  assert.equal(new URL(page.url()).pathname,'/');
  assert(await draft.isEditable());
 },{routes:async(route,url)=>{
  if(url.pathname==='/js/main.js'&&route.request().method()==='HEAD'){
   await route.fulfill({status:200,headers:{'X-Learners-Asset-Version':'bbbbbbbbbbbbbbbbbbbb'}});return true;
  }
  return false;
 }});
}finally{await browser.close();}
if(outcomes.some(x=>!x))process.exitCode=1;
console.log('Chromium cases:',outcomes.length,'passed:',outcomes.filter(Boolean).length);
