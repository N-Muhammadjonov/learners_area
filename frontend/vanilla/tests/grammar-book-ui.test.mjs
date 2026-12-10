import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {masteryIndex} from '../modules/grammar/mastery-v62/index.js';
import {mountBookCatalog, mountBookDetail} from '../modules/grammar/book.js';
import {mountSkillBookCatalog} from '../modules/grammar/book-skill.js';
import {mount as mountFocusedBook} from '../modules/grammar/focus-book.js';
import {renderInteractiveBook} from '../modules/grammar/book-runtime.js';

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
test('the book has prominent search, seven individually styled level buttons, and intact content filters', () => {
  const {dom, controller, context} = setup();
  try {
    mountBookCatalog(context, context.root);
    const input = context.root.querySelector('[data-grammar-book-search]');
    assert.equal(input.getAttribute('aria-label'), 'Qidiruv');
    assert.ok(context.root.querySelector('.grammar-book-search-box'));
    const expected = {'Pre-A1': 40, A1: 41, A2: 80, B1: 92, B2: 59, C1: 57, C2: 21};
    const buttons = [...context.root.querySelectorAll('[data-grammar-book-level]')];
    assert.deepEqual(buttons.map(button => button.dataset.grammarBookLevel), Object.keys(expected));
    assert.equal(buttons[0].getAttribute('aria-pressed'), 'true');
    for (const button of buttons) {
      const level = button.dataset.grammarBookLevel;
      button.click();
      assert.ok(button.classList.contains('btn-primary'));
      assert.equal(button.getAttribute('aria-pressed'), 'true');
      for (const other of buttons.filter(item => item !== button)) {
        assert.ok(other.classList.contains('btn-secondary'));
        assert.equal(other.getAttribute('aria-pressed'), 'false');
      }
      const visible = [...context.root.querySelectorAll('[data-grammar-book-unit]:not([hidden])')];
      assert.equal(visible.length, expected[level]);
      assert.ok(visible.every(card => masteryIndex.find(unit => unit.id === card.dataset.grammarBookUnit).code === level));
      const first = masteryIndex.find(unit => unit.id === visible[0].dataset.grammarBookUnit);
      input.value = first.title;
      input.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
      assert.ok(!visible[0].hidden);
      input.value = '';
      input.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    }
    input.value = 'not-a-grammar-unit';
    input.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    assert.equal(context.root.querySelectorAll('[data-grammar-book-unit]:not([hidden])').length, 0);
    assert.equal(context.root.querySelector('.grammar-book-empty').hidden, false);
    assert.equal(masteryIndex.length, 390);
  } finally {
    controller.abort();
    dom.window.close();
  }
});
test('the book detail uses the same BackLink component as the other modules', async () => {
  const {dom, controller, context} = setup('?book=a0-1');
  try {
    await mountBookDetail(context, context.root, 'a0-1');
    const back = context.root.querySelector('[data-grammar-book-back]');
    assert.ok(back);
    assert.equal(back.getAttribute('href'), '/app/grammar/lessons');
    assert.equal(back.textContent.replace(/\s+/g, ''), '←Back');
    assert.ok(context.root.querySelector('[data-grammar-book-detail]'));
  } finally {
    controller.abort();
    dom.window.close();
  }
});
test('voice capture can be removed and re-recorded without leaving dangling audio URLs', async () => {
  const {dom, controller} = setup('?book=a0-1');
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const revoked = [];
  let serial = 0;
  let stoppedTracks = 0;
  URL.createObjectURL = () => 'blob:grammar-test-' + ++serial;
  URL.revokeObjectURL = url => revoked.push(url);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {getUserMedia: async () => ({getTracks: () => [{stop: () => {stoppedTracks++;}}]})},
  });
  class MockRecorder {
    constructor() {
      this.state = 'inactive';
      this.mimeType = 'audio/webm';
    }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({data: new Blob(['voice'], {type: this.mimeType})});
      this.onstop?.();
    }
  }
  globalThis.MediaRecorder = MockRecorder;
  window.MediaRecorder = MockRecorder;
  try {
    const {default: units} = await import('../modules/grammar/book-content-b1.js');
    const unit = units.find(item => item.id === 'a0-1');
    assert.ok(unit);
    const shadow = document.createElement('div').attachShadow({mode: 'open'});
    const nav = document.createElement('nav');
    nav.id = 'nav';
    const body = document.createElement('div');
    body.id = 'units';
    shadow.append(nav, body);
    renderInteractiveBook(shadow, [unit], controller.signal, 'grammar-recording-test');
    shadow.getElementById('u-a0-1')._sel(3);
    const item = shadow.querySelector('.aud').closest('.item');
    const record = item.querySelector('.btn:not(.ghost)');
    const remove = item.querySelector('.aud-delete');
    assert.equal(remove.hidden, true);
    record.click();
    await new Promise(resolve => setImmediate(resolve));
    assert.match(record.textContent, /To‘xtatish/);
    record.click();
    assert.equal(remove.hidden, false);
    assert.ok(item.querySelector('audio'));
    assert.equal(serial, 1);
    remove.click();
    assert.equal(remove.hidden, true);
    assert.equal(item.querySelector('audio'), null);
    assert.deepEqual(revoked, ['blob:grammar-test-1']);
    record.click();
    await new Promise(resolve => setImmediate(resolve));
    record.click();
    assert.equal(serial, 2);
    assert.equal(remove.hidden, false);
    controller.abort();
    assert.ok(revoked.includes('blob:grammar-test-2'));
    assert.ok(stoppedTracks >= 2);
  } finally {
    controller.abort();
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    dom.window.close();
  }
});

test('focus page renders unchanged original book HTML inside its ShadowRoot',async()=>{
  const {dom,controller,context}=setup('/app/grammar/practice?book=a0-1&from=plan');
  try {
    mountFocusedBook(context);
    await new Promise(resolve=>setTimeout(resolve,40));
    const host=context.root.querySelector('[data-grammar-book-exercise="a0-1"]');
    assert(host,'the original interactive book host must render');
    const shadow=host.shadowRoot;
    assert(shadow,'book content must keep ShadowRoot encapsulation');
    assert(shadow.querySelector('.grammar-book #units'));
    assert(shadow.querySelector('link[href="/modules/grammar/book-runtime.css"]'));
    assert(context.root.querySelector('[data-grammar-book-detail="a0-1"]'));
  } finally {
    controller.abort();
    dom.window.close();
  }
});


test('the two conversation lessons sit in Speaking Advanced with their existing progress', () => {
  const {dom, controller, context} = setup('/app/grammar?tab=speaking');
  try {
    localStorage.setItem('la:grammar:interactive:v1:grammar-book-test',
      JSON.stringify({'c1-3': {0: {0: true}}}));
    mountBookCatalog(context, context.root);
    for (const id of ['c1-3', 'c2-4']) {
      assert.equal(context.root.querySelector(`[data-grammar-book-unit="${id}"]`), null);
    }
    context.root.replaceChildren();
    mountSkillBookCatalog(context, context.root, 'speaking');
    assert.equal(context.root.querySelectorAll('[data-grammar-skill-unit]').length, 79);
    context.root.querySelector('[data-grammar-skill-group="advanced"]').click();
    for (const id of ['c1-3', 'c2-4']) {
      const card = context.root.querySelector(`[data-grammar-skill-unit="${id}"]`);
      assert.equal(card.hidden, false);
      const action = card.querySelector('a');
      assert.equal(action.getAttribute('href'), `/app/grammar/practice?book=${id}&track=speaking`);
      assert.equal(action.textContent, id === 'c1-3' ? 'Davom etish' : 'Boshlash');
    }
  } finally {
    controller.abort();
    dom.window.close();
  }
});

test('a moved lesson opens its original interactive content from Speaking', async () => {
  const {dom, controller, context} = setup('/app/grammar/practice?book=c2-4&track=speaking');
  try {
    mountFocusedBook(context);
    await new Promise(resolve => setTimeout(resolve, 40));
    const lesson = context.root.querySelector('[data-grammar-book-exercise="c2-4"]');
    assert(lesson?.shadowRoot?.getElementById('u-c2-4'));
    assert.equal(context.root.querySelector('[data-grammar-book-back]').getAttribute('href'),
      '/app/grammar?tab=speaking');
  } finally {
    controller.abort();
    dom.window.close();
  }
});
