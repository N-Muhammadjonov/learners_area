import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {ID,setup} from './staff-final30/harness.mjs';
import {quotes,quoteFor,quoteCard,mountQuote} from '../modules/dashboard-quotes.js';

const midnight=Date.parse('2026-12-29T19:00:00Z');
const dayMs=86_400_000;

test('the Uzbek collection has 60 unique authors and 60 distinct quotes',()=>{
 assert.equal(quotes.length,60);
 for(const index of [0,1]){
  assert.equal(new Set(quotes.map(pair=>pair[index])).size,60);
  for(const pair of quotes){
   assert.equal(pair.length,2);
   assert.ok(pair[index].trim());
   assert.doesNotMatch(pair[index],/https?:|www\.|<|>/i);
  }
 }
});

test('the quote changes at Tashkent midnight and each account gets a stable full cycle',()=>{
 const today=quoteFor(ID(1),midnight);
 assert.deepEqual(quoteFor(ID(1),midnight+dayMs-1),today);
 assert.equal(quoteFor(ID(1),midnight-1).next,midnight);
 assert.notEqual(quoteFor(ID(1),midnight-1).entry,today.entry);
 const cycle=id=>Array.from({length:60},(_,i)=>quoteFor(id,midnight+i*dayMs).entry[1]);
 for(let i=1;i<=64;i++)assert.equal(new Set(cycle(ID(i))).size,60);
 assert.notEqual(quoteFor(ID(2),midnight).entry,today.entry);
 assert.notDeepEqual(cycle(ID(1)),cycle(ID(2)));
});

test('Uzbek letters appear intact, then the author. Each card preserves the full accessible text',()=>{
 const h=setup({role:'student',path:'/app'});
 try{
  const sample=quoteCard(['O‘g‘il','Ism']);
  sample.reveal(2);
  assert.equal(sample.card.querySelector('.daily-written').textContent,'O‘g‘');
  for(const [words,author] of quotes){
   const {card,reveal,length}=quoteCard([words,author]);
   assert.equal(card.lang,'uz');
   assert.equal(card.querySelector('a'),null);
   const line=card.querySelector('blockquote'),byline=card.querySelector('figcaption');
   reveal(0);
   assert.equal(card.dataset.reveal,'words');
   assert.equal(line.querySelector('.daily-written').textContent,'');
   assert.equal(line.textContent,words);
   reveal(length-1);
   assert.equal(card.dataset.reveal,'author');
   assert.equal(line.querySelector('.daily-written').textContent,words);
   assert.equal(byline.textContent,author);
   reveal(length);
   assert.equal(card.dataset.reveal,'done');
   assert.equal(byline.querySelector('.daily-written').textContent,author);
  }
 }finally{h.dispose();}
});

function controls(h){
 const pending=new Map();
 let next=0,pause,resume;
 h.ctx.onPause=fn=>{pause=fn;};
 h.ctx.onResume=fn=>{resume=fn;};
 window.matchMedia=()=>({matches:false});
 window.setTimeout=(fn,ms)=>{pending.set(++next,{ms,fn});return next;};
 window.clearTimeout=id=>pending.delete(id);
 function tick(){
  const [id,{fn}]=[...pending].sort((a,b)=>a[1].ms-b[1].ms)[0];
  pending.delete(id);
  fn();
 }
 return {tick,pending,pause:()=>pause(),resume:()=>resume()};
}

test('first visible entry waits for RIWI, resumes after navigation, and resets at midnight',t=>{
 const h=setup({role:'student',path:'/app'}),{tick,pending,pause,resume}=controls(h);
 t.mock.method(Date,'now',()=>midnight);
 try{
  const host=h.ctx.root;
  const welcome=document.createElement('div');
  welcome.dataset.riwiScene='welcome';
  host.append(welcome);
  mountQuote(h.ctx,host);
  const written=()=>h.q('blockquote .daily-written').textContent;
  tick();
  assert.equal(written(),'');
  assert.equal(window.localStorage.length,0);
  welcome.remove();
  tick();
  assert.ok(written().length>0);
  assert.equal(window.localStorage.length,1);
  const first=written();
  tick();
  assert.ok(written().length>first.length);
  pause();
  assert.equal(pending.size,0);
  resume();
  assert.equal(h.q('figure').dataset.reveal,'done');
  assert.equal(written(),quoteFor(ID(1),midnight,h.ctx.locale).entry[0]);
  Date.now.mock.mockImplementation(()=>midnight+dayMs);
  tick();
  assert.equal(h.qa('figure').length,1);
  assert.equal(written(),'');
  assert.equal(h.q('blockquote').textContent,quoteFor(ID(1),midnight+dayMs,h.ctx.locale).entry[0]);
  tick();
  assert.ok(written().length>0);
  h.controller.abort();
  assert.equal(pending.size,0);
 }finally{h.dispose();}
});

test('when storage is unavailable, the fallback only skips typing for the same account',()=>{
 const h=setup({role:'student',path:'/app'}),{tick}=controls(h);
 try{
  Object.defineProperty(window,'localStorage',{get(){throw new Error('disabled');}});
  const render=id=>{
   const host=document.createElement('section');
   h.ctx.root.append(host);
   h.ctx.session.user.id=ID(id);
   mountQuote(h.ctx,host);
   return host.querySelector('figure');
  };
  const first=render(200);
  tick();
  assert.equal(first.dataset.reveal,'words');
  assert.equal(render(200).dataset.reveal,'done');
  assert.equal(render(201).dataset.reveal,'words');
 }finally{h.dispose();}
});


const executablePath=[process.env.CHROMIUM_EXECUTABLE,'/usr/bin/google-chrome','/usr/bin/chromium']
 .find(bin=>bin&&existsSync(bin)&&(!bin.endsWith('/chromium')||existsSync('/usr/lib/chromium/chromium')));
test('all 60 quotes and real RIWI movement fit the dashboard at desktop and mobile breakpoints',
 {skip:!executablePath,timeout:300000},async()=>{
 await promisify(execFile)(process.execPath,[fileURLToPath(new URL('./browser-dashboard-quotes.mjs',import.meta.url))],
  {env:{...process.env,CHROMIUM_EXECUTABLE:executablePath},timeout:290000});
});

test('all 60 thoughts have three localized texts and a stable daily identity',()=>{
 const langs=['uz','en','ru'],now=midnight;
 const all=langs.map(lang=>Array.from({length:60},(_,i)=>quoteFor(ID(1),now+i*dayMs,lang).entry));
 for(const list of all){
  assert.equal(new Set(list.map(e=>e[0])).size,60);
  assert.equal(new Set(list.map(e=>e[1])).size,60);
 }
 for(let i=0;i<60;i++){
  const [uz,en,ru]=all.map(list=>list[i]);
  assert.doesNotMatch(en.join(' '),/[‘ʻа-яё]/i);
  assert.match(ru[0],/[а-яё]/i);assert.match(ru[1],/[а-яё]/i);
  assert.notEqual(uz[0],en[0]);
  for(const pair of [uz,en,ru])assert.doesNotMatch(pair.join(' '),/https?:|www\.|<|>/i);
 }
 const day=all[1].findIndex(r=>r[1]==='Steve Jobs');
 assert.ok(day>=0);assert.equal(all[0][day][1],'Stiv Jobs');assert.equal(all[2][day][1],'Стив Джобс');
});

test('dashboard reads uiLocale for Russian and keeps the once-per-day typing marker across languages',t=>{
 const h=setup({role:'student',path:'/app',locale:'en'});
 const {tick}=controls(h);
 t.mock.method(Date,'now',()=>midnight);
 try{
  h.ctx.session.user.id=ID(127);
  for(const uiLocale of ['en','ru','uz']){
   const host=document.createElement('div');h.ctx.root.append(host);
   mountQuote({...h.ctx,uiLocale},host);
   if(uiLocale==='en')tick();
   else assert.equal(host.querySelector('figure').dataset.reveal,'done');
   const [line,author]=quoteFor(ID(127),midnight,uiLocale).entry;
   assert.equal(host.querySelector('figure').lang,uiLocale);
   assert.equal(host.querySelector('blockquote').textContent,line);
   assert.equal(host.querySelector('figcaption').textContent,author);
   assert.equal(host.querySelector('a'),null);
  }
 }finally{h.dispose();}
});
