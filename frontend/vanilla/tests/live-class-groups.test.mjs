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
 root.querySelector('.lg-reply').click();
 root.querySelector('.lg-compose textarea').value='Thank you';
 root.querySelector('.lg-send').click();
 await next();
 assert.deepEqual(calls.filter(b=>b.action==='send').map(x=>[x.id,x.reply,x.body]),[['a','2','Thank you']]);
 ac.abort();assert.equal(root.childElementCount,0);
});
