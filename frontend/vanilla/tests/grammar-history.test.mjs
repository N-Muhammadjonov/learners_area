import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
function setup(path = '/app/grammar/lessons') {
  const dom = new JSDOM('<!doctype html><html data-theme="night"><head></head><body><main></main></body></html>', {
    url: 'https://example.test' + path,
  });
  for (const name of ['window', 'document', 'Node', 'navigator', 'localStorage', 'Option']) {
    Object.defineProperty(globalThis, name, {configurable: true, writable: true, value: dom.window[name]});
  }
  dom.window.scrollTo = () => {};
  dom.window.HTMLMediaElement.prototype.pause = () => {};
  dom.window.HTMLMediaElement.prototype.load = () => {};
  const controller = new dom.window.AbortController();
  const context = {
    root: document.querySelector('main'),
    url: new URL(window.location.href),
    locale: 'uz',
    session: {user: {id: 'grammar-book-test'}},
    signal: controller.signal,
  };
  return {dom, controller, context};
}
import {loadMasteryHistory} from '../modules/grammar/mastery-v62/native.js';
import {mountBookCatalog} from '../modules/grammar/book.js';

const response=(blocks, userId='grammar-book-test')=>({ok:true,json:async()=>({blocks,userId})});

test('a late account response merges unique blocks without clearing filters or re-reading history', async t=>{
  const {dom,controller,context}=setup();
  try {
    localStorage.setItem('la:grammar:mastery:v62:grammar-book-test',JSON.stringify({
      units:{'GM-T001':{'0:0':{done:true},'0:2':{done:false}}}
    }));
    let finish;
    const pending=new Promise(resolve=>{finish=resolve;});
    const stub=t.mock.method(globalThis,'fetch',async()=>pending);
    const progress=()=>context.root.querySelector('[data-grammar-book-unit="GM-T001"] .grammar-book-progress').textContent;
    mountBookCatalog(context,context.root);
    assert.match(progress(),/^1\/12 /);
    for(const level of ['A1','A2','A1']) context.root.querySelector('[data-grammar-book-level="'+level+'"]').click();
    finish(response({'GM-T001':3}));
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(progress(),/^2\/12 /);
    assert.equal(context.root.querySelector('[data-grammar-book-level="A1"]').getAttribute('aria-pressed'),'true');
    assert.equal(stub.mock.calls.length,1);
    assert.equal(stub.mock.calls[0].arguments[0],'/api/coins/grammar-book/progress');
    assert.equal(stub.mock.calls[0].arguments[1].cache,'no-store');
  } finally {controller.abort();dom.window.close();}
});

test('account swap, mismatched ID, manual bits, and late aborted reads cannot import history',async t=>{
  const {dom,controller,context}=setup();
  try {
    const masks={'GM-T001':1023,'GM-T002':1024,'GM-T003':-1,'GM-T004':1.2,'GM-T005':'1','wrong':7};
    const stub=t.mock.method(globalThis,'fetch',async()=>response(masks));
    assert.deepEqual(await loadMasteryHistory(context),{'GM-T001':1023});
    stub.mock.mockImplementationOnce(async()=>response(masks,'other'));
    assert.deepEqual(await loadMasteryHistory(context),{});
    const read=loadMasteryHistory(context);
    context.session.user.id='other';
    assert.deepEqual(await read,{});
    context.session.user.id='grammar-book-test';
    const ending=loadMasteryHistory(context);
    controller.abort();
    assert.deepEqual(await ending,{});
  } finally {controller.abort();dom.window.close();}
});

test('a network outage keeps local progress and an anonymous reader never queries the account',async t=>{
  const {dom,controller,context}=setup();
  try {
    const stub=t.mock.method(globalThis,'fetch',async()=>{throw new Error('offline');});
    localStorage.setItem('la:grammar:mastery:v62:grammar-book-test',JSON.stringify({
      units:{'GM-T001':{'0:0':{done:true}}}
    }));
    mountBookCatalog(context,context.root);
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(context.root.querySelector('.grammar-book-progress').textContent,/^1\/12 /);
    assert.deepEqual(await loadMasteryHistory({...context,session:null}),{});
    assert.equal(stub.mock.calls.length,1);
  } finally {controller.abort();dom.window.close();}
});
