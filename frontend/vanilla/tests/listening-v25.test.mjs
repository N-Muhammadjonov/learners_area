import {test} from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';import {reviewNavigationBridge} from '../modules/listening/review-navigation-v21.js';
async function source(){const dom=new JSDOM('<body><div id="activity-review" class="activity active"><button id="checkReviewPart">Check</button><button data-rpart="2">Part2</button></div></body>',{runScripts:'dangerously',pretendToBeVisual:true});const w=dom.window;await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));const messages=[];w.postMessage=d=>messages.push(d);w.eval('var reviewPart=1;window.openActivity=function(){};');w.eval(reviewNavigationBridge('owned'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));const grant=(token='owned',intent=1)=>w.dispatchEvent(new w.MessageEvent('message',{source:w,data:{channel:'learners-area-review-action-grant',token,intent}}));return {dom,w,messages,button:w.document.getElementById('checkReviewPart'),grant};}
test('Checking Review uses the source check once without hiding or pausing the document',async()=>{
 const {dom,w,messages,button}=await source();
 try{
  let course=0,actions=0;
  w.document.addEventListener('click',()=>course++,true);
  button.onclick=()=>actions++;
  button.click();
  assert.equal(course,1);assert.equal(actions,1);
  assert.equal(messages.some(d=>d.channel==='learners-area-review-action'),false);
  assert.equal(Boolean(w.document.body.inert),false);
  assert.equal(w.document.body.style.visibility,'');
 }finally{dom.window.close();}
});
test('An unsolicited action grant cannot execute a Review control',async()=>{
 const {dom,w,button,grant}=await source();
 try{
  let actions=0;button.onclick=()=>actions++;
  grant('foreign');grant();
  assert.equal(actions,0);assert.equal(w.document.body.style.visibility,'');
 }finally{dom.window.close();}
});
