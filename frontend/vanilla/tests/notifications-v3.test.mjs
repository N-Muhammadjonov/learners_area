/** Owned notification visibility/mutation queue regressions. Synthetic fixtures only. */
import {test,afterEach} from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';import {notificationRead} from '../modules/shared/notification-read.js';import {api} from '../js/api-client.js';
const originalRequest=api.request,originals=Object.fromEntries(['MutationObserver','IntersectionObserver','CustomEvent','BroadcastChannel'].map(k=>[k,globalThis[k]]));let dom,controller,observers=[],visibility;
function setup(){dom=new JSDOM('<main id="inbox"></main>',{url:'https://fixture.invalid/app/notifications',pretendToBeVisual:true});for(const k of ['window','document','Node','MutationObserver','CustomEvent'])globalThis[k]=dom.window[k];globalThis.BroadcastChannel=undefined;visibility='visible';Object.defineProperty(document,'visibilityState',{get:()=>visibility});observers=[];globalThis.IntersectionObserver=class{constructor(fn){this.fn=fn;this.nodes=new Set();observers.push(this);}observe(n){this.nodes.add(n);}unobserve(n){this.nodes.delete(n);}disconnect(){this.nodes.clear();this.disconnected=true;}};controller=new dom.window.AbortController();const inbox=document.querySelector('#inbox'),n=notificationRead({ids:['row-1','row-2'],label:'Mark read',errorLabel:'Fixed failure',signal:controller.signal});inbox.append(n);for(const id of ['row-1','row-2']){const row=document.createElement('article');row.dataset.notificationId=id;inbox.append(row);}return {inbox,n};}
const tick=()=>new Promise(r=>setTimeout(r,0)),wait=()=>new Promise(r=>setTimeout(r,350));afterEach(()=>{controller?.abort();dom?.window.close();api.request=originalRequest;for(const [k,v]of Object.entries(originals))globalThis[k]=v;});
function intersect(id,ratio=1){const o=observers.at(-1),node=document.querySelector(`[data-notification-id="${id}"]`);o.fn([{target:node,isIntersecting:ratio>0,intersectionRatio:ratio}]);}
test('less than half-visible and foreign staged rows are not automatically acknowledged',async()=>{const {n}=setup(),bodies=[];api.request=async(_,o)=>{bodies.push(o.body);return {unread:1};};await tick();const foreign=document.createElement('article');foreign.dataset.notificationId='foreign';document.body.append(foreign);assert(!observers[0].nodes.has(foreign));intersect('row-1',.25);await wait();assert.equal(bodies.length,0);intersect('row-1',.5);await wait();assert.deepEqual(bodies,[{ids:['row-1']}]);assert.equal(n.querySelector('[role=alert]').textContent,'');});
test('hidden document cannot auto-ack; becoming visible reobserves outstanding rows',async()=>{setup();const bodies=[];api.request=async(_,o)=>{bodies.push(o.body);return {unread:1};};await tick();visibility='hidden';intersect('row-1',1);await wait();assert.equal(bodies.length,0);visibility='visible';document.dispatchEvent(new window.Event('visibilitychange'));assert(observers.at(-1).nodes.has(document.querySelector('[data-notification-id="row-1"]')));intersect('row-1');await wait();assert.deepEqual(bodies,[{ids:['row-1']}]);});
test('manual all-read waits behind automatic acknowledgement; server counts publish in mutation order',async()=>{const {n}=setup(),bodies=[],counts=[];let resolveFirst;window.addEventListener('learners-area:notifications-changed',e=>counts.push(e.detail));api.request=async(_,o)=>{bodies.push(o.body);if(bodies.length===1)return new Promise(r=>resolveFirst=r);return {unread:0};};await tick();intersect('row-1');await wait();n.querySelector('button').click();n.querySelector('button').click();assert.equal(bodies.length,1);resolveFirst({unread:1});await tick();await tick();assert.deepEqual(bodies,[{ids:['row-1']},{all:true}]);assert.deepEqual(counts,[1,0]);assert.equal(n.querySelector('button').disabled,false);});
test('failed auto-ack remains honest, no optimistic count; deliberate mark-all retries once',async()=>{const {n}=setup();let calls=0,counts=[];window.addEventListener('learners-area:notifications-changed',e=>counts.push(e.detail));api.request=async()=>{if(++calls===1)throw Error('PRIVATE_STACK');return {unread:0};};await tick();intersect('row-1');await wait();assert.equal(n.querySelector('[role=alert]').textContent,'Fixed failure');assert.deepEqual(counts,[]);assert(!n.textContent.includes('PRIVATE_STACK'));n.querySelector('button').click();await tick();assert.equal(calls,2);assert.deepEqual(counts,[0]);assert.equal(n.querySelector('[role=alert]').textContent,'');});
test('abort disconnects observation and late mutation cannot publish to another identity',async()=>{setup();let resolve,published=0;window.addEventListener('learners-area:notifications-changed',()=>published++);api.request=()=>new Promise(r=>resolve=r);await tick();intersect('row-1');await wait();controller.abort();resolve({unread:0});await tick();assert.equal(published,0);assert(observers[0].disconnected);});
test('malformed unread count is not a successful badge update',async()=>{const {n}=setup();let published=0;window.addEventListener('learners-area:notifications-changed',()=>published++);api.request=async()=>({unread:-1});await tick();n.querySelector('button').click();await tick();assert.equal(published,0);assert.equal(n.querySelector('[role=alert]').textContent,'Fixed failure');assert(!n.querySelector('button').disabled);});

test('inbox excludes read history, keeps failed acknowledgements and clears after server confirmation',async()=>{
 const {mount}=await import('../modules/notifications/page.js');
 const {default:dict}=await import('../js/i18n/en.js');
 const {inbox}=setup();inbox.replaceChildren();
 const row={id:'new',title:'Report',href:'/app/support#report-123',createdAt:'2026-12-26T00:00:00Z'};
 let attempts=0;
 api.request=async(path,options)=>{
  if(options.method==='POST'){
   assert.deepEqual(options.body,{all:true});
   if(++attempts===1)throw Error('Offline');
   return {ok:true,unread:0};
  }
  assert.equal(path,'/api/notifications?unread=1');
  return {ok:true,unread:1,notifications:[row,{...row,id:'old',readAt:row.createdAt}]};
 };
 mount({root:inbox,dict,locale:'en',signal:controller.signal});await tick();
 const mark=inbox.querySelector('button');
 assert.equal(inbox.querySelectorAll('[data-notification-id]').length,1);
 assert.equal(inbox.querySelector('a').getAttribute('href'),row.href);
 mark.click();await tick();
 assert(inbox.querySelector('[data-notification-id]'));
 assert(!inbox.querySelector('[role=alert]').hidden);
 mark.click();await tick();
 assert.equal(attempts,2);
 assert(inbox.querySelector('[data-notifications-empty]'));
 assert(!inbox.querySelector('[data-notification-id],button'));
});
