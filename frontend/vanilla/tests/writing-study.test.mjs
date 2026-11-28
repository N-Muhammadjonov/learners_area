import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {sourceStudy} from '../modules/writing/source-study.js';
import {mountTab} from '../modules/writing/stealing.js';
import {patternVocabulary} from '../modules/writing/pattern-vocabulary.js';
import {shellUtilities} from '../modules/shell/utilities.js';
import {announceFocusEntry} from '../js/focus-entry.js';
import {MockBandPanel} from '../js/generated/mock-band.js';
import {WRITING_TABS} from '../modules/writing/shared.js';
import {colorCascade,contrastRatio} from './helpers/css-contrast.mjs';
const styles=['../css/global.css','../css/campus.css','../modules/reading/reading-popover.css'].map(p=>fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function storage(){Object.defineProperty(globalThis,'localStorage',{value:window.localStorage,configurable:true});}
test('notes and all three highlight colours survive reload, until the learner removes them',async()=>{
 const h=setup({path:'/app/writing/language-stealing/'+ID(2),role:'student'});try{storage();h.dom.window.Range.prototype.getBoundingClientRect=()=>({top:220,bottom:240,left:20,right:160,width:140,height:20});let stored={notes:'',highlights:[],sourceHash:'hash',revision:0};
  h.stub({['/api/writing/stealing/sessions/'+ID(2)+'/study']:(path,o)=>{if(o.method==='PUT'){assert.equal(o.body.revision,stored.revision);stored={...o.body,revision:stored.revision+1};return {ok:true,revision:stored.revision};}return structuredClone(stored);}});
  let study=sourceStudy(h.ctx,{sessionId:ID(2),sourceId:ID(3),body:'Alpha beta gamma delta.'});h.ctx.root.append(study.node);await tick(4);
  h.click(document.querySelector('[data-study-notes-toggle]'));h.input(document.querySelector('[data-study-notes]'),'My private note');
  for(const [color,start,end]of [['yellow',0,5],['blue',6,10],['orange',11,16]]){const node=h.q('[data-stealing-model-body]'),range=document.createRange(),walker=document.createTreeWalker(node,window.NodeFilter.SHOW_TEXT);let total=0,startNode,endNode,startOffset,endOffset;while(walker.nextNode()){const n=walker.currentNode;if(startNode===undefined&&start>=total&&start<total+n.textContent.length){startNode=n;startOffset=start-total;}if(end>total&&end<=total+n.textContent.length){endNode=n;endOffset=end-total;break;}total+=n.textContent.length;}range.setStart(startNode,startOffset);range.setEnd(endNode,endOffset);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);node.dispatchEvent(new window.MouseEvent('mouseup',{bubbles:true}));assert(!document.querySelector('[data-study-color='+color+']').disabled);h.click(document.querySelector('[data-study-color='+color+']'));}
  await sleep(650);await tick(3);assert.equal(stored.notes,'My private note');assert.deepEqual(stored.highlights.map(h=>h.color),['yellow','blue','orange']);study.stop();study.node.remove();
  study=sourceStudy(h.ctx,{sessionId:ID(2),sourceId:ID(3),body:'Alpha beta gamma delta.'});h.ctx.root.append(study.node);await tick(4);assert.equal(document.querySelector('[data-study-notes]').value,'My private note');assert.equal(h.qa('mark').length,3);assert.equal(h.q('[data-stealing-model-body]').textContent,'Alpha beta gamma delta.');h.click(h.q('mark'));await sleep(650);await tick(2);assert.equal(stored.highlights.length,2);assert.equal(stored.notes,'My private note');
 }finally{h.dispose();}
});
test('study Focus requires an explicit action; legacy preference and attempt events cannot enable it',()=>{const h=setup({path:'/app/reading/general'});try{globalThis.innerWidth=1280;globalThis.innerHeight=720;storage();localStorage.setItem('la_focus','on');document.documentElement.dataset.focus='on';const u=shellUtilities(h.ctx);h.ctx.root.append(u.node);h.click(h.q('[data-utilities-launcher]'));assert.equal(h.q('[data-focus-toggle]').getAttribute('aria-pressed'),'false');assert.equal(document.documentElement.dataset.focus,'off');announceFocusEntry(ID(1));assert.equal(document.documentElement.dataset.focus,'off');document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'f'}));assert.equal(document.documentElement.dataset.focus,'on');u.update(new URL('https://fixture.invalid/app/writing'));assert.equal(document.documentElement.dataset.focus,'off');}finally{delete globalThis.innerWidth;delete globalThis.innerHeight;h.dispose();}});
test('dashboard uses every 4.0–9.0 tick and Writing has no Topic Vocabulary tab',()=>{const h=setup();try{h.ctx.root.append(MockBandPanel({summary:{points:[],latest:null,completed:0,total:0},uz:true,compact:true}));assert.deepEqual(h.qa('[data-band-tick]').map(n=>n.dataset.bandTick),['4.0','5.0','6.0','7.0','8.0','9.0']);assert(!WRITING_TABS.includes('topic-vocabulary'));}finally{h.dispose();}});
test('realistic stealing catalogue has no null text, attributes chunks and resumes the named essay',async()=>{const h=setup({path:'/app/writing?tab=language-stealing',locale:'uz',role:'student'});try{h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname+h.ctx.url.search,data:{sources:[{id:ID(2),title:'Named essay',taskType:'task2',targetBand:8.5,patternCount:10}],sessions:[{id:ID(3),modelTextId:ID(2),sourceTitle:'Named essay',step:3}],sourceCollection:{method:['Original method'],methodUz:['O‘zbekcha usul'],notice:{uz:'O‘zbekcha izoh'}},library:{patterns:[{id:ID(4),pattern:'useful chunk',fn:'collocation',taskType:'task2',targetBand:null,topic:'Education',sourceTitle:'Named essay',usageNote:'English note',usageNoteUz:'O‘zbekcha qo‘llanish'}],topics:[],bands:[],savedCount:0,hasMore:false}}}});mountTab(h.ctx,h.ctx.root);await tick(4);assert(!h.ctx.root.textContent.includes('null'));assert(h.q('[data-pattern-source]').textContent.includes('Named essay'));assert(h.q('[data-stealing-resume]').textContent.includes('Named essay'));assert(h.q('[data-stealing-resume]').textContent.includes('→'));assert(h.q('[data-stealing-collection-method]').textContent.includes('O‘zbekcha usul'));assert(h.ctx.root.textContent.includes('O‘zbekcha qo‘llanish'));h.click(h.qa('[data-stealing-filters] a').find(n=>n.textContent==='Task 2'));assert.equal(h.nav.at(-1).scroll,false);}finally{h.dispose();}});
for(const theme of ['day','night'])test('dictionary portal and result permalink have contrast in '+theme,()=>{const h=setup();try{document.documentElement.dataset.theme=theme;h.ctx.root.innerHTML='<div data-campus-shell><a data-retention-result-permalink>Bu natijaga havola</a></div>';document.body.insertAdjacentHTML('beforeend','<div data-word-popover class="dictionary-context-panel" role="dialog"><p>Original meaning</p><select><option>Folder</option></select><button class="btn-primary"><span>Save</span></button></div>');const css=colorCascade(document,styles);for(const n of document.querySelectorAll('[data-word-popover] p,[data-word-popover] option,[data-word-popover] button span,[data-retention-result-permalink]')){const c=css.get(n);assert(contrastRatio(c.color,c.background)>=4.5,n.textContent);}}finally{h.dispose();}});
test('pattern Vocabulary addition waits for folder choice and uses canonical pattern id',async()=>{const h=setup({role:'student'}),originalFetch=globalThis.fetch,posted=[];try{globalThis.fetch=async(path,o)=>{posted.push({path,body:JSON.parse(o.body)});return new Response(JSON.stringify({ok:true}),{status:200});};h.stub({'/api/vocabulary/folders':{folders:[{id:ID(8),name:'My folder'}]},['/api/writing/stealing/patterns/'+ID(4)+'/vocabulary']:{ok:true}});h.ctx.root.append(patternVocabulary(h.ctx,{id:ID(4),pattern:'exact chunk',sourceTitle:'Original essay'}));h.click(h.q('[data-pattern-vocabulary]'));await tick(4);assert(document.querySelector('dialog').textContent.includes('Writing : Original essay'));assert.equal(h.calls.filter(c=>c.method==='POST').length,0);h.click(document.querySelector('[data-dictionary-confirm-folder]'));await tick(4);const call=posted.find(c=>c.path.endsWith('/vocabulary'));assert.deepEqual(call.body,{folderId:null});assert(h.q('[data-pattern-vocabulary]').disabled);}finally{globalThis.fetch=originalFetch;h.dispose();}});

test('acknowledged pending draft matches JSONB key order and a recovered read hides Retry',async()=>{
 const h=setup({path:'/app/writing/language-stealing/'+ID(2),role:'student'});try{storage();let fail=true;const highlight={id:ID(4),start:0,end:5,color:'yellow'},pending={notes:'Same saved note',highlights:[highlight],sourceHash:'hash',revision:1};localStorage.setItem(`la-writing-study:${h.ctx.session.user.id}:${ID(3)}`,JSON.stringify(pending));h.stub({['/api/writing/stealing/sessions/'+ID(2)+'/study']:()=>{if(fail)throw Error('temporary');return {notes:pending.notes,highlights:[{id:ID(4),end:5,color:'yellow',start:0}],sourceHash:'hash',revision:2};}});const study=sourceStudy(h.ctx,{sessionId:ID(2),sourceId:ID(3),body:'Alpha beta'});h.ctx.root.append(study.node);await tick(4);assert(!h.q('[data-study-retry]').hidden);fail=false;h.click(h.q('[data-study-retry]'));await tick(4);assert(h.q('[data-study-retry]').hidden);assert.equal(h.q('[data-study-status]').textContent,'Saved');assert.equal(localStorage.length,0);assert.equal(h.qa('mark').length,1);study.stop();}finally{h.dispose();}
});
test('clicking outside Notes closes it and saves the edits immediately',async()=>{
 const h=setup({path:'/app/writing/language-stealing/'+ID(2),role:'student'});
 try {
  storage();
  const path='/api/writing/stealing/sessions/'+ID(2)+'/study';
  let saved={notes:'',highlights:[],sourceHash:'hash',revision:0};
  h.stub({[path]:(_path,options)=>{
   if(options.method==='PUT'){
    saved={...options.body,revision:saved.revision+1};
    return {ok:true,revision:saved.revision};
   }
   return saved;
  }});
  const study=sourceStudy(h.ctx,{sessionId:ID(2),sourceId:ID(3),body:'Writing sample.'});
  const outside=document.createElement('button');
  h.ctx.root.append(study.node,outside);
  await tick();
  const toggle=document.querySelector('[data-study-notes-toggle]');
  const notes=document.getElementById(toggle.getAttribute('aria-controls'));
  const area=notes.querySelector('textarea');
  h.click(toggle);
  h.click(area);
  assert(!notes.hidden);
  assert(Number.parseFloat(notes.style.getPropertyValue('--notes-available-height'))>220);
  h.input(area,'My latest notes');
  outside.focus();
  h.click(outside);
  assert(notes.hidden);
  assert.equal(toggle.getAttribute('aria-expanded'),'false');
  assert.equal(document.activeElement,outside);
  await tick();
  assert.equal(saved.notes,'My latest notes');
  h.click(toggle);
  assert.equal(area.value,'My latest notes');
 }finally{h.dispose();}
});
test('contextual palette has three unnamed circles above selection; notes live under profile and leave with route',async()=>{
 const h=setup({path:'/app/writing/language-stealing/'+ID(2),role:'student'});try{storage();document.body.insertAdjacentHTML('afterbegin','<header data-shell-topbar><button data-profile-menu-trigger>Profile</button></header>');document.querySelector('[data-shell-topbar]').getBoundingClientRect=()=>({bottom:64});document.querySelector('[data-profile-menu-trigger]').getBoundingClientRect=()=>({bottom:56,right:window.innerWidth-16});window.Range.prototype.getBoundingClientRect=()=>({top:220,bottom:240,left:20,right:160,width:140,height:20});h.stub({['/api/writing/stealing/sessions/'+ID(2)+'/study']:{notes:'Private note',highlights:[],sourceHash:'hash',revision:0}});
 const study=sourceStudy(h.ctx,{sessionId:ID(2),sourceId:ID(3),body:'Alpha beta gamma.'});h.ctx.root.append(study.node);await tick(4);const tools=document.querySelector('[data-study-tools]'),palette=document.querySelector('[data-study-palette]'),toggle=document.querySelector('[data-study-notes-toggle]');assert(palette.hidden);assert(!study.node.contains(toggle));assert(!toggle.textContent.includes('Notes'));assert.equal(tools.style.top,'72px');assert.equal(tools.style.right,'16px');h.click(toggle);assert(!document.querySelector('.stealing-notes').hidden);assert.equal(document.querySelector('[data-study-notes]').value,'Private note');const range=document.createRange(),node=h.q('[data-stealing-model-body]');range.setStart(node.firstChild,0);range.setEnd(node.firstChild,5);window.getSelection().removeAllRanges();window.getSelection().addRange(range);node.dispatchEvent(new window.MouseEvent('mouseup',{bubbles:true}));assert(!palette.hidden);assert(Number.parseFloat(palette.style.top)<220);assert.equal(palette.querySelectorAll('[data-study-color]').length,3);assert([...palette.querySelectorAll('button')].every(b=>b.textContent===''&&b.getAttribute('aria-label')));document.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true}));assert(palette.hidden);study.stop();assert.equal(document.querySelector('[data-study-tools]'),null);assert.equal(document.querySelector('[data-study-palette]'),null);
 }finally{h.dispose();}
});

