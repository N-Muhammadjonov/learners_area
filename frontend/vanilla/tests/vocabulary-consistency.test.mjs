import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {mount} from '../modules/vocabulary/index.js';
import {mountWords} from '../modules/vocabulary/words.js';
import {searchBox} from '../modules/vocabulary/search.js';

const word=n=>({id:ID(n),term:'item'+n,definitionEn:'meaning '+n,mastery:'new',folderId:null});
const wait=()=>new Promise(resolve=>setTimeout(resolve,210));
function fixture(t,overrides={}){
 const h=setup({path:'/app/vocabulary',role:'student',locale:'uz'});
 t.after(()=>h.dispose());
 h.stub({
  '/api/vocabulary/summary':{summary:{total:100,due:0,byMastery:{new:100},bySource:{manual:100}}},
  '/api/vocabulary/folders':{folders:[{id:ID(501),name:'Folder',count:0}]},
  '/api/vocabulary/packs':{packs:[]},
  '/api/vocabulary/leaderboard':{top:[],rank:1,points:0,streak:0,awards:[]},
  '/api/vocabulary/search':p=>({results:[word(Number(p.split('item').at(-1)))]}),
  '/api/vocabulary':p=>{
   const q=new URL(p,'https://fixture.invalid').searchParams;
   if(q.has('folderId'))throw Error('offline');
   const offset=Number(q.get('offset'));
   return {words:Array.from({length:50},(_,i)=>word(offset+i+1)),hasMore:!offset};
  },...overrides
 });
 return h;
}
test('a failed folder change revokes picks, including detached controls from page two',async t=>{
 const h=fixture(t);
 mountWords(h.ctx,h.ctx.root);await tick();
 h.click(h.q('[data-library-load-more]'));await tick();
 const pick=h.q('[data-pick="'+ID(51)+'"]');
 h.click(pick);
 assert.equal(h.q('[data-word-delete]').disabled,false);
 const remove=h.q('[data-word-delete]');
 h.click(h.q('[data-folder="'+ID(501)+'"]'));
 assert.equal(h.qa('[data-pick]').length,0);
 await tick();
 assert.ok(h.q('[data-vocabulary-region-error=library]'));
 h.click(pick);h.click(remove);
 assert.equal(h.qa('[data-pick]').length,0);
 assert.equal(h.q('[data-word-delete]').disabled,true);
 assert.equal(h.q('[data-folder-move]').disabled,true);
 assert.equal(document.querySelector('dialog'),null);
 assert.ok(h.calls.every(call=>call.method==='GET'));
});
test('a late page cannot populate an empty folder or revive a selection',async t=>{
 let release;
 const h=fixture(t,{'/api/vocabulary':p=>p.includes('folderId')?{words:[]}:
  p.includes('offset=0')?{words:[word(1)],hasMore:true}:new Promise(resolve=>{release=resolve;})});
 mountWords(h.ctx,h.ctx.root);await tick();
 h.click(h.q('[data-pick]'));h.click(h.q('[data-library-load-more]'));
 h.click(h.q('[data-folder=none]'));await tick();
 release({words:[word(51)]});await tick();
 assert.equal(h.qa('[data-pick],[data-vocab-entry]').length,0);
 assert.equal(h.q('[data-word-delete]').disabled,true);
});
test('selection and expansion keep keyboard focus on the same word',async t=>{
 const h=fixture(t);mountWords(h.ctx,h.ctx.root);await tick();
 for(const selector of ['[data-pick]','.vocabulary-word-heading']){
  const target=h.qa(selector)[4];target.focus();h.click(target);
  assert.equal(document.activeElement===h.qa(selector)[4],true,selector);
 }
});
test('new input, Escape, and late replies cannot activate an earlier option',async t=>{
 let release;
 const h=fixture(t,{'/api/vocabulary/search':p=>p.endsWith('slow')?
  new Promise(resolve=>{release=resolve;}):{results:[word(1)]}});
 const taken=[];
 h.ctx.root.append(searchBox(h.ctx,x=>taken.push(x.id)));
 const input=h.q('input'),key=key=>input.dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key,bubbles:true}));
 h.input(input,'item1');await wait();
 const stale=h.q('[data-search-hit]');
 h.input(input,'slow');key('ArrowDown');key('Enter');h.click(stale);
 assert.deepEqual(taken,[]);
 await wait();key('Escape');release({results:[word(2)]});await tick();
 assert.equal(h.q('[data-search-results]').hidden,true);
 h.input(input,'item3');key('Escape');await wait();
 assert.equal(h.calls.length,2);
});
test('a 51st hit opens read-only detail and a loaded hit focuses the live row',async t=>{
 const h=fixture(t),targets=[];
 h.dom.window.HTMLElement.prototype.scrollIntoView=function(options){targets.push([this.isConnected,options.behavior]);};
 window.matchMedia=()=>({matches:true});
 mount(h.ctx);await tick();
 async function choose(n){
  h.input(h.q('#vocab-search'),'item'+n);await wait();
  h.click(h.q('[data-search-hit="'+ID(n)+'"]'));await tick();
 }
 await choose(51);
 const detail=h.q('[data-search-detail="'+ID(51)+'"]');
 assert.ok(detail?.textContent.includes('meaning 51'));
 assert.equal(h.qa('[data-pick]').length,50);
 assert.equal(h.qa('[data-vocab-entry]').length,50);
 await choose(1);
 assert.equal(h.q('[data-search-detail]'),null);
 const heading=h.q('[data-vocab-entry] .vocabulary-word-heading');
 assert.equal(heading.getAttribute('aria-expanded'),'true');
 assert.equal(document.activeElement===heading,true);
 assert.deepEqual(targets.at(-1),[true,'instant']);
 assert.equal(h.calls.filter(c=>c.path.startsWith('/api/vocabulary?')).length,1);
});
