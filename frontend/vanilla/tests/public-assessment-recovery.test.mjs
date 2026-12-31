
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import {initializeLanding} from '../modules/landing-runtime.js';
import {LANDING_MARKUP} from '../modules/landing-markup.js';
import {stagePublicLevelHint,publicStudyDefaults,consumePublicLevelHint,clearPublicLevelHint,PUBLIC_LEVEL_KEY} from '../js/public-level-hint.js';

const key='la:public-assessment:v1';
function fixture(t){
 const dom=new JSDOM('<body><main></main></body>',{url:'https://fixture.invalid/',pretendToBeVisual:true});
 const win=dom.window,root=win.document.querySelector('main'),calls=[],spoken=[],nav=[];
 let ac;
 const originals=new Map();
 function expose(name,value){
  originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
  Object.defineProperty(globalThis,name,{configurable:true,value});
 }
 for(const name of ['document','window','location','innerWidth','innerHeight','scrollY','sessionStorage','localStorage','Node','NodeFilter','MutationObserver','HTMLElement','Element'])expose(name,win[name]);
 expose('IntersectionObserver',class{observe(){}disconnect(){}});
 expose('requestAnimationFrame',()=>1);
 win.HTMLElement.prototype.scrollIntoView=()=>{};
 win.HTMLMediaElement.prototype.pause=win.HTMLMediaElement.prototype.load=()=>{};
 win.SpeechSynthesisUtterance=class{};
 win.speechSynthesis={cancel(){},speak(u){spoken.push(u);}};
 expose('Audio',class extends win.EventTarget{
  constructor(src){super();this.src=src;calls.push(this);}
  play(){return new Promise((ok,no)=>{this.ok=ok;this.no=no;});}
  removeAttribute(){} pause(){}
 });
 t.after(()=>{
  ac?.abort();win.close();
  for(const [name,desc] of originals)if(desc)Object.defineProperty(globalThis,name,desc);else delete globalThis[name];
 });
 function mount(){
  ac?.abort();ac=new win.AbortController();root.innerHTML=LANDING_MARKUP;
  initializeLanding(root,{signal:ac.signal,navigate:to=>nav.push(to)});
 }
 const read=()=>JSON.parse(win.sessionStorage.getItem(key));
 const button=a=>root.querySelector('[data-a="'+a+'"]');
 const click=a=>button(a).click();
 mount();click('start');
 assert.equal(win.document.activeElement.tagName,'H2');
 const draft=read(),ids=['B2-listening-1','A1-listening-1'];
 draft.order=[...ids.map((id,i)=>[id,i?[0,1,2,3]:[0,1,2]]),...draft.order.filter(([id])=>!ids.includes(id))].slice(0,17);
 win.sessionStorage.setItem(key,JSON.stringify(draft));
 mount();
 return {read,button,click,calls,spoken,mount,nav,win};
}

test('late and duplicate media events stay with their own attempt, retry and cap survive reload',async t=>{
 const f=fixture(t);
 f.click('play');f.click('play');
 assert.equal(f.calls.length,1);assert.match(f.calls[0].src,/^\/api\//);
 f.click('skip');f.calls[0].no(new Error('delayed'));await Promise.resolve();
 assert.deepEqual(f.read().plays,{});
 f.click('play');f.spoken[0].onerror();assert.deepEqual(f.read().plays,{});
 f.click('play');f.spoken[1].onstart();assert.equal(f.read().plays[1],1);
 f.click('prev');
 for(let n=1;n<=3;n++){
  f.click('play');
  f.calls[n].dispatchEvent(new f.win.Event('playing'));
  f.calls[n].ok();await Promise.resolve();
  assert.equal(f.read().plays[0],n);
 }
 f.mount();f.click('play');assert.equal(f.calls.length,4);
 assert.deepEqual(f.read().plays,{'0':3,'1':1});
 const choice=f.button('pick');choice.click();
 assert.equal(document.activeElement,choice);
 assert.equal(choice.getAttribute('aria-pressed'),'true');
 f.click('next');assert.equal(document.activeElement.tagName,'H2');
});

test('quota failure leaves answers and choices available until save succeeds once',t=>{
 const f=fixture(t);
 for(let i=0;i<17;i++)f.click('skip');
 const minutes=document.querySelector('#mn');
 minutes.value='120';minutes.dispatchEvent(new f.win.Event('input',{bubbles:true}));
 const proto=f.win.Storage.prototype,set=proto.setItem;
 proto.setItem=function(k,v){if(k==='la:public-plan-intent:v1')throw Error('quota');set.call(this,k,v);};
 f.click('save');assert.deepEqual(f.nav,[]);assert.equal(f.read().minutes,'120');
 assert.equal(sessionStorage.getItem(PUBLIC_LEVEL_KEY),null);
 proto.setItem=set;f.mount();assert.equal(document.querySelector('#mn').value,'120');
 f.click('save');f.click('save');assert.deepEqual(f.nav,['/register']);
 assert.equal(f.read(),null);assert.equal(localStorage.getItem(PUBLIC_LEVEL_KEY),null);
});

test('goal transfer is tab scoped, time limited, account bound and requires submission',async t=>{
 fixture(t);
 const a={id:'a',role:'student'},b={id:'b',role:'student'},calls=[];
 const client={request:async(path,options)=>{calls.push(options.body);}};
 const data={version:1,source:'public-level-check',created_at:new Date().toISOString(),raw_answers:Array(17).fill({id:'A1-grammar-1',answer:1}),daily_minutes:30,goal_band:7.5,exam_date:'2099-05-04'};
 assert(stagePublicLevelHint(data));
 assert.deepEqual(publicStudyDefaults(a),{dailyStudyMinutes:30,targetBand:7.5,examDate:'2099-05-04'});
 await consumePublicLevelHint(client);
 assert.equal(calls.length,0);
 assert.equal(publicStudyDefaults(b),undefined);
 await consumePublicLevelHint(client,undefined,b.id);assert.equal(calls.length,0);
 assert(stagePublicLevelHint({...data,created_at:new Date(Date.now()-3600001).toISOString()}));
 assert.equal(publicStudyDefaults(a),undefined);
 assert(stagePublicLevelHint({...data,daily_minutes:120}));
 assert.equal(publicStudyDefaults(a).dailyStudyMinutes,120);
 await Promise.all([consumePublicLevelHint(client,undefined,a.id),consumePublicLevelHint(client,undefined,a.id)]);
 assert.equal(calls.length,1);assert.equal(calls[0].account_id,a.id);
 assert(stagePublicLevelHint(data));clearPublicLevelHint();assert.equal(publicStudyDefaults(a),undefined);
});

test('the confirmed onboarding form carries A1 and its raw answers together, without client scores',async t=>{
 const {setup,tick}=await import('./staff-final30/harness.mjs');
 const {studyForm}=await import('../modules/auth/study-form.js');
 const h=setup({path:'/onboarding',role:'student'});
 const prior=globalThis.sessionStorage;
 globalThis.sessionStorage=window.sessionStorage;
 try{
  const rows=Array.from({length:17},(_,i)=>({id:'item-'+i,answer:i%3}));
  assert(stagePublicLevelHint({version:1,source:'public-level-check',created_at:new Date().toISOString(),
   level:'A1',daily_minutes:30,raw_answers:rows,correct_answers:17}));
  h.stub({'/api/onboarding':{ok:true}});
  const form=studyForm(h.ctx);h.ctx.root.append(form);
  assert.equal(form.querySelector('#currentLevel').value,'A1');
  h.submit(form);await tick();
  assert.equal(h.calls.length,1);
  const {publicAssessment}=h.calls[0].body;
  assert.deepEqual(publicAssessment.raw_answers,rows);
  assert.equal(publicAssessment.account_id,h.ctx.session.user.id);
  assert(!('correct_answers' in publicAssessment));
  assert.equal(sessionStorage.getItem(PUBLIC_LEVEL_KEY),null);
 }finally{h.dispose();if(prior)globalThis.sessionStorage=prior;else delete globalThis.sessionStorage;}
});
