import {test} from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';
import {reviewNavigationBridge} from '../modules/listening/review-navigation-v21.js';
import {reviewLexicalBridge} from '../modules/listening/review-lexical-v17.js';
import {sharedBridge} from '../modules/listening/media/shared-v11.js';
async function documentFor(html){const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true});await new Promise(resolve=>dom.window.addEventListener('load',resolve,{once:true}));return dom;}
for(const kind of ['part','question','rapid'])test('Review '+kind+' navigation uses the existing authorized document',async()=>{
 const d=await documentFor('<body><section id="hub"></section><section class="activity active" id="activity-review"><button data-rpart="1">1</button><button data-rpart="2">2</button><button data-rpart="3">3</button><button data-rpart="4">4</button><button data-review-question="2">Q2</button></section>');
 const w=d.window,messages=[];
 let paints=0,jumps=0;
 w.reviewPart=1;w.scrollTo=()=>{};w.openActivity=()=>{};w.postMessage=message=>messages.push(message);
 for(const tab of w.document.querySelectorAll('[data-rpart]')){
  tab.onclick=()=>{paints++;w.reviewPart=Number(tab.dataset.rpart);};
 }
 const jump=w.document.querySelector('[data-review-question]');
 jump.onclick=()=>jumps++;
 w.eval(reviewNavigationBridge('owned'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 try{
  if(kind==='question')jump.click();
  else for(const part of kind==='rapid'?[2,3,4]:[2])w.document.querySelector('[data-rpart="'+part+'"]').click();
  await new Promise(resolve=>w.requestAnimationFrame(resolve));
  assert.equal(paints,kind==='rapid'?3:kind==='part'?1:0);
  assert.equal(jumps,kind==='question'?1:0);
  assert.equal(Boolean(w.document.body.inert),false);
  assert.equal(messages.some(message=>message.channel==='learners-area-review-intent'),false);
  assert.deepEqual(JSON.parse(JSON.stringify(messages.at(-1).navigation)),
   {activity:'review',part:kind==='rapid'?4:kind==='part'?2:1,question:kind==='question'?2:null});
 }finally{w.close();}
});
test('V23 disposed lexical bridge removes handlers and cannot emit a late lookup or close',async()=>{const d=await documentFor('<body><section class="activity active" id="activity-review"><div id="reviewHost">A word</div></section>');const w=d.window,messages=[];w.postMessage=x=>messages.push(x);w.eval(reviewLexicalBridge('owned'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));assert(w.document.querySelector('[data-review-lookup]'));w.dispatchEvent(new w.Event('pagehide'));const before=messages.length;w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));w.document.dispatchEvent(new w.MouseEvent('pointerdown',{bubbles:true}));w.dispatchEvent(new w.MessageEvent('message',{source:w.parent,data:{channel:'learners-area-review-lexical-close',token:'owned'}}));assert.equal(messages.length,before);assert.equal(w.document.querySelector('[data-review-lookup]'),null);d.window.close();});
test('V23 disposed media bridge rejects pending and future play without late event or transport',async()=>{const d=await documentFor('<body><audio id="sharedAudio"></audio>');const w=d.window,messages=[];w.postMessage=x=>messages.push(x);w.eval(sharedBridge('owned',[{id:'0',path:'audio.mp3'}]));const a=w.document.querySelector('audio');let played=0;a.addEventListener('play',()=>played++);const pending=a.play().catch(e=>e.name);w.dispatchEvent(new w.Event('pagehide'));assert.equal(await pending,'AbortError');const before=messages.length;w.dispatchEvent(new w.MessageEvent('message',{source:w.parent,data:{channel:'learners-area-media-state',token:'owned',event:'play',snapshot:{mediaId:'0',paused:false}}}));assert.equal(played,0);assert(a.paused);assert.equal(await a.play().catch(e=>e.name),'AbortError');assert.equal(messages.length,before);d.window.close();});
test('Jumping to a Review question keeps the same trainer playing',async()=>{const d=await documentFor('<body><section id="hub"></section><section class="activity active" id="activity-review"><audio id="sharedAudio"></audio><button data-review-question="2">Q2</button></section>');const w=d.window;let pauses=0,clips=0;w.document.querySelector('audio').pause=()=>pauses++;w.stopActiveClip=()=>clips++;w.stopAllAudio=()=>{throw Error('Would destroy same-part trainer');};w.openActivity=()=>{};w.reviewPart=1;w.postMessage=()=>{};w.eval(reviewNavigationBridge('owned'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));w.document.querySelector('button').click();assert.equal(pauses,0);assert.equal(clips,0);assert.equal(Boolean(w.document.body.inert),false);d.window.close();});
