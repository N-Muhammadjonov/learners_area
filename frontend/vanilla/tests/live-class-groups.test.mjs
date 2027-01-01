import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {api} from '../js/api-client.js';
import {groupLanguage} from '../modules/live-classes/group-language.js';
import {mountGroups} from '../modules/live-classes/groups.js';

test('group tools follow all three interface languages',()=>{
 const labels=['Guruhlar','Groups','Группы'];
 ['uz','en','ru'].forEach((uiLocale,i)=>{
  const words=groupLanguage({uiLocale,locale:'en'});
  assert.equal(words.groups,labels[i]);
  assert.ok(Object.values(words).every(s=>typeof s==='string'&&s.length>0));
 });
});

test('groups keep untrusted text inert, reply once and clean up on navigation',async t=>{
 const dom=new JSDOM('<main></main>',{url:'https://learnersarea.uz/app/live-classes?groups=1'});
 const ac=new AbortController(),prior=api.request,old={};
 for (const prop of ['window','document','location','Node']){
  old[prop]=globalThis[prop];globalThis[prop]=dom.window[prop];
 }
 t.after(()=>{
  ac.abort();dom.window.close();api.request=prior;
  for(const prop of Object.keys(old))if(old[prop]===undefined)delete globalThis[prop];else globalThis[prop]=old[prop];
 });
 const root=document.querySelector('main'),calls=[];
 const g={id:'a',title:'Reading',role:'member',topics:[],members:[],media:true,rev:'1',
  messages:[{name:'Coach',id:'2',user:'teacher',body:'<script>stop()</script> https://example.org/a',
   sent:'2027-01-01T00:01:02Z',reactions:{}}]};
 api.request=async(path,{body})=>{
  if(body){calls.push(body);return {ok:true};}
  return path==='/api/live-groups'?{me:'b',groups:[g],classes:[]}:g;
 };
 const next=()=>new Promise(r=>setTimeout(r,0));
 mountGroups({url:new URL(location.href),signal:ac.signal,locale:'en'},root);
 await next();
 root.querySelector('.lg-room').click();await next();
 assert.equal(root.querySelector('script'),null);
 assert.equal(root.querySelector('.lg-bubble a').rel,'noopener noreferrer nofollow');
 assert.ok(root.querySelector('.lg-bubble p').textContent.includes('<script>'));
 assert.equal(root.querySelector('.lg-share'),null);
 assert.equal(root.querySelector('.lg-side .lg-line button').hidden,true);
 assert.equal(root.querySelector('.lg-call-toggle').hidden,true);
 assert.equal(root.querySelector('.lg-topics').childElementCount,0);
 root.querySelector('.lg-bubble .lg-more').click();
 assert.equal(root.querySelectorAll('.lg-emoji button').length,10);
 root.querySelector('dialog [aria-label="Reply"]').click();
 root.querySelector('.lg-compose textarea').value='Thank you';
 root.querySelector('.lg-send').click();
 await next();
 assert.deepEqual(calls.filter(b=>b.action==='send').map(x=>[x.id,x.reply,x.body]),[['a','2','Thank you']]);
 ac.abort();assert.equal(root.childElementCount,0);
});

test('native dialogs dismiss on a backdrop press, respect cancel and preserve keyboard access', async()=>{
 const {installDialogs}=await import('../js/dialog-behavior.js');
 const dom=new JSDOM('<dialog open><button aria-label="Close">×</button><h2>Group</h2></dialog>');
 const {document,MouseEvent}=dom.window;
 installDialogs(document);
 const d=document.querySelector('dialog'),button=d.querySelector('button');
 d.getBoundingClientRect=()=>({top:20,left:20,bottom:250,right:250});
 d.close=()=>d.removeAttribute('open');
 d.requestClose=undefined;
 button.focus();await Promise.resolve();
 assert.equal(document.activeElement,d.querySelector('h2'));
 button.focus();
 assert.equal(document.activeElement,button);
 const press=(x,y)=>{for(const type of ['pointerdown','click'])d.dispatchEvent(new MouseEvent(type,{bubbles:true,clientX:x,clientY:y}));};
 press(50,50);assert(d.open);
 d.addEventListener('cancel',e=>e.preventDefault(),{once:true});
 press(0,0);assert(d.open);
 press(0,0);assert(!d.open);
 dom.window.close();
});

test('General and named topics retain separate drafts, replies and search scope',async t=>{
 const dom=new JSDOM('<div><main></main></div>',{url:'https://learnersarea.uz/app/live-classes?groups=1'});
 const ac=new AbortController(),prior=api.request,old={};
 for(const prop of ['window','document','location','Node']){
  old[prop]=globalThis[prop];globalThis[prop]=dom.window[prop];
 }
 t.after(()=>{
  ac.abort();dom.window.close();api.request=prior;
  for(const prop of Object.keys(old))if(old[prop]===undefined)delete globalThis[prop];else globalThis[prop]=old[prop];
 });
 const root=document.querySelector('main'),calls=[],queries=[];
 const group={id:'club',title:'Class',role:'member',topicMode:true,topics:['Grammar'],members:[],media:true,rev:'1'};
 api.request=async(path,{body})=>{
  if(body){calls.push(body);return {ok:true};}
  if(path==='/api/live-groups')return {me:'student',groups:[group],classes:[]};
  const params=new URL(path,location.href).searchParams;
  const topic=params.get('topic');queries.push(topic);
  return {...group,topicUnread:[{topic:'Grammar',count:1}],messages:[
   {name:'Coach',id:topic?'3':'2',topic,user:'teacher',body:topic||'Notice',sent:'2027-01-01T00:01:02Z',reactions:{}}]};
 };
 const next=()=>new Promise(r=>setTimeout(r,0));
 const change=async i=>{root.querySelectorAll('.lg-topics button')[i].click();await next();};
 mountGroups({url:new URL(location.href),signal:ac.signal,locale:'en'},root);
 await next();root.querySelector('.lg-room').click();await next();
 const entry=root.querySelector('.lg-compose textarea');
 assert.equal(root.querySelector('.lg-count').textContent,'1');
 entry.value='General draft';
 await change(1);
 assert.equal(entry.value,'');
 root.querySelector('.lg-bubble .lg-more').click();
 root.querySelector('dialog [aria-label="Reply"]').click();
 entry.value='Grammar draft';
 await change(0);
 assert.equal(entry.value,'General draft');
 assert(root.querySelector('.lg-sub').hidden);
 await change(1);
 assert.equal(entry.value,'Grammar draft');
 assert(!root.querySelector('.lg-sub').hidden);
 root.querySelector('.lg-actions button[aria-label]').nextElementSibling.click();
 root.querySelector('.lg-filters button').click();await next();
 assert.equal(queries.at(-1),'Grammar');
 root.querySelector('.lg-send').click();await next();
 assert.deepEqual(calls.filter(b=>b.action==='send').map(b=>[b.topic,b.reply,b.body]),[['Grammar','3','Grammar draft']]);
});
