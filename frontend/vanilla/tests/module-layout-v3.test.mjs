/** Source section layout/navigation probes, not complete module acceptance. */
import {test,afterEach} from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';import {moduleLayout} from '../modules/shell/module-layout.js';import {navigationLinks} from '../js/generated/module-navigation.js';import {render as sectionNav} from '../js/generated/module-section-nav.js';import dict from '../js/i18n/en.js';
let dom;function setup(path){dom=new JSDOM('<main></main>',{url:'https://fixture.invalid'+path});for(const k of ['window','document','Node','CustomEvent'])globalThis[k]=dom.window[k];return {url:new URL(window.location.href),dict,signal:new dom.window.AbortController().signal,navigate(){}};}afterEach(()=>dom?.window.close());
test('Listening source title above four real links, with no invented General tab',()=>{const context=setup('/app/listening/lessons'),n=moduleLayout(context,[]);assert.equal(n.getAttribute('data-module-layout'),'listening');assert.equal(n.firstElementChild.getAttribute('data-listening-section-heading'),'lessons');assert.deepEqual([...n.querySelectorAll('nav a')].map(a=>a.getAttribute('href')),['/app/listening/lessons','/app/listening/tests','/app/listening/mcq','/app/listening/history']);assert.equal(n.querySelector('[aria-current=page]').id,'listening-section-lessons');});
test('nested MCQ has active programme link, no duplicate section heading',()=>{const n=moduleLayout(setup('/app/listening/mcq/day/8?q=2'),[]);assert(!n.querySelector('[data-listening-section-heading]'));assert.equal(n.querySelector('[aria-current=page]').getAttribute('data-module-section'),'mcq');});
test('Reading includes Question Types and keeps all seven links keyboard accessible',()=>{
 const context=setup('/app/reading/lessons'),n=moduleLayout(context,[]);
 document.body.append(n);
 const links=n.querySelectorAll('nav a');
 const sections=['lessons','academic','general','question-types','articles','retention','history'];
 assert.deepEqual([...links].map(a=>a.getAttribute('href')),sections.map(section=>'/app/reading/'+section));
 links[0].focus();
 for(const [key,index] of [['ArrowLeft',6],['Home',0],['ArrowRight',1],['ArrowRight',2],['ArrowRight',3],['End',6]]){
  document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  assert.equal(document.activeElement,links[index]);
 }
 assert.equal(window.location.pathname,'/app/reading/lessons');
 assert.equal(n.querySelector('[aria-current=page]'),links[0]);
});
test('Question Types is the active Reading link on direct entry',()=>{
 const nav=moduleLayout(setup('/app/reading/question-types'),[]);
 const active=nav.querySelectorAll('nav [aria-current=page]');
 assert.equal(active.length,1);
 assert.equal(active[0].getAttribute('href'),'/app/reading/question-types');
});
test('ordinary section click requests source scroll=false; modified click remains native',()=>{const context=setup('/app/grammar/lessons'),calls=[];context.navigate=(...a)=>calls.push(a);const n=moduleLayout(context,[]),writing=n.querySelector('[data-module-section=writing]');assert(writing.dispatchEvent(new window.MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true})));assert.equal(calls.length,0);assert(!writing.dispatchEvent(new window.MouseEvent('click',{bubbles:true,cancelable:true})));assert.deepEqual(calls,[['/app/grammar?tab=writing',{scroll:false}]]);});
test('source query-driven links preserve unrelated params and real Grammar tabs',()=>{setup('/app/grammar?tab=writing&q=keep&page=2');const refs={current:[]},n=sectionNav({module:'grammar',label:dict.nav.grammar,links:navigationLinks({module:'grammar',dict}),pathname:'/app/grammar',query:new URLSearchParams(window.location.search),refs});assert.equal(n.querySelector('[aria-current=page]').getAttribute('data-module-section'),'writing');assert.equal(n.querySelector('[data-module-section=speaking]').getAttribute('href'),'/app/grammar?tab=speaking&q=keep&page=2');assert.equal(n.querySelector('[data-module-section=lessons]').getAttribute('href'),'/app/grammar/lessons');});
test('source Reading attempt hides product navigation, focus surface remains separate',()=>{setup('/app/reading/attempts/isolated');assert.equal(sectionNav({module:'reading',label:dict.nav.reading,links:navigationLinks({module:'reading',dict}),pathname:'/app/reading/attempts/isolated',query:new URLSearchParams(),refs:{current:[]}}),null);});
