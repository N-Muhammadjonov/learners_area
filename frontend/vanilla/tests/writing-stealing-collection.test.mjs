import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {setup,tick,ID} from './staff-final30/harness.mjs';import {mountTab,mount} from '../modules/writing/stealing.js';
const data=JSON.parse(readFileSync(new URL('../../../services/backend/app/writing_stealing_collection.json',import.meta.url)));
const learning=new Map(JSON.parse(readFileSync(new URL('../../../services/backend/app/writing_stealing_learning.json',import.meta.url))).map(p=>[p.id,p]));
const patterns=mid=>data.patterns.filter(p=>!mid||p.modelId===mid).map(p=>({...p,...learning.get(p.id),fn:p.function,saved:false}));
const sources=data.models.map(m=>({...m,patternCount:10}));
for(const locale of ['en','uz']){
 test(`All 15 sources, 150 chunks and the four-part method are available together (${locale})`,async()=>{
  const h=setup({path:'/app/writing?tab=language-stealing',role:'student',locale});try{
   const methodSteps=Object.values(h.ctx.dict.writingWorkspace.stealing.steps);
   h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname+h.ctx.url.search,data:{sources,sourceCollection:{method:methodSteps,notice:data.notice},sessions:[],library:{patterns:patterns(),topics:[],bands:[],savedCount:0,hasMore:false},aiReady:false}}});
   mountTab(h.ctx,h.ctx.root);await tick();assert.equal(h.qa('[data-stealing-pattern]').length,150);
   for(const m of data.models)assert(h.ctx.root.textContent.includes(m.title));
   for(const p of patterns()){
    const card=h.q('[data-stealing-pattern="'+p.id+'"]');
    assert.equal(card.querySelectorAll('[data-learning-field]').length,4);
    for(const field of ['definitionEn','translationUz','studyExample','exampleUz'])assert(card.textContent.includes(p[field]));
   }
   assert(h.ctx.root.textContent.includes(locale==='uz'?'Taxminiy band 8.5':'Estimated band 8.5'));
   const method=h.q('[data-stealing-collection-method]');assert(method);assert.equal(method.querySelectorAll('li').length,4);for(const text of methodSteps)assert(method.textContent.includes(text));
   assert(method.textContent.includes(data.notice[locale]));assert(!h.ctx.root.textContent.includes('Band null'));
   assert(!h.qa('a').some(a=>a.textContent.includes(h.ctx.dict.writingWorkspace.stealing.morePatterns)));
  }finally{h.dispose();}
 });
 test(`Each essay's prompt appears first and the model with feedback appears only during comparison (${locale})`,async()=>{
  for(const m of data.models)for(const step of [1,4]){const id=ID(m.number),h=setup({path:'/app/writing/language-stealing/'+id,role:'student',locale});try{
   const view={id,step,source:{...m},modelBody:step===4?m.body:null,modelFeedback:step===4?m.feedback:null,patterns:step===4?patterns(m.id):null,selectedPatternIds:[],memorisedPatternIds:[]};
   h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname,data:{view}}});mount(h.ctx);await tick();
   assert.equal(h.q('[data-stealing-source-prompt]').textContent,m.prompt);
   assert.equal(h.q('[data-stealing-model-body]')?.textContent??null,step===4?m.body:null);
   assert.equal(h.qa('[data-step-state]').length,4);assert.equal(h.q('[data-step-state=current]').textContent.startsWith(step===4?'2':'1'),true);
   if(step===4){assert(h.q('[data-stealing-model-feedback]').textContent.includes(m.feedback));for(const p of patterns(m.id)){assert(h.ctx.root.textContent.includes(p.pattern));for(const field of ['definitionEn','translationUz','studyExample','exampleUz'])assert(h.ctx.root.textContent.includes(p[field]));}assert.equal(h.qa('[data-learning-field]').length,40);}
   else assert.equal(h.q('[data-stealing-model-feedback]'),null);
   assert(!h.qa('a').some(a=>a.getAttribute('href')===m.promptSourceUrl));
   assert(h.q('[data-writing-back]'));
  }finally{h.dispose();}}
 });
}
test('Draft and delayed rewrite preserve the hidden-model stages',async()=>{
 const m=data.models[0];for(const step of [2,3,7]){const h=setup({path:'/app/writing/language-stealing/'+ID(1),role:'student'});try{
  h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname,data:{view:{id:ID(1),step,source:{...m},modelBody:null,modelFeedback:null,patterns:[],selectedPatternIds:[],rewriteUnlocked:false}}}});mount(h.ctx);await tick();
  assert.equal(h.q('[data-stealing-model-body]'),null);assert.equal(h.q('[data-stealing-model-feedback]'),null);assert.equal(h.q('[data-stealing-source-prompt]').textContent,m.prompt);
  if(step===7)assert(h.q('[data-stealing-rewrite-locked]'));else assert(h.q('[data-stealing-text]'));
 }finally{h.dispose();}}
});
test('A learner can select 50 or 70 chunks; the next selection is blocked',async()=>{
 const m=data.models[0],h=setup({path:'/app/writing/language-stealing/'+ID(1),role:'student'});
 try{
  const many=Array.from({length:71},(_,i)=>({id:ID(i+100),pattern:'Reusable chunk '+i,fn:'collocation',example:'Example '+i}));
  h.stub({'/api/frontend/view':{version:1,route:h.ctx.url.pathname,data:{view:{id:ID(1),step:4,source:m,modelBody:m.body,patterns:many,selectedPatternIds:[]}}}});mount(h.ctx);await tick();
  const boxes=h.qa('input[type=checkbox]');for(const box of boxes.slice(0,50))h.click(box);
  assert.equal(h.q('[data-stealing-selection-count]').textContent,'Selected: 50');
  for(const box of boxes.slice(50,70))h.click(box);assert.equal(h.q('[data-stealing-selection-count]').textContent,'Selected: 70');
  h.click(boxes[70]);assert.equal(boxes[70].checked,false);assert.equal(h.q('[data-stealing-selection-count]').textContent,'Selected: 70');
  const submit=h.q('[data-stealing-step="2"] button[type="submit"]');
  assert(submit.disabled);
  h.input(h.q('[data-stealing-text="compare"]'),'I will explain the main point directly and use the pattern in a paragraph about transport.');
  assert(!submit.disabled);
 }finally{h.dispose();}
});

test('The four-part session submits combined answers and a wrong recall can be retried',async()=>{
 const id=ID(1),pattern={id:ID(2),fn:'collocation',pattern:'',example:'An ___ for students.'};
 const source=data.models[0],h=setup({path:'/app/writing/language-stealing/'+id,role:'student'}),originalFetch=globalThis.fetch;
 try {
  const attempts=[];
  const base={id,source,step:3,brainstorm:'Existing notes with enough words for this test.',selectedPatternIds:[],memorisedPatternIds:[]};
  h.stub({
   '/api/frontend/view':{version:1,route:h.ctx.url.pathname,data:{view:base}},
   ['/api/writing/stealing/sessions/'+id+'/study']:{notes:'',highlights:[],sourceHash:'hash',revision:0},
  });
  globalThis.fetch=async(path,options)=>{
   assert.equal(path,'/api/writing/stealing/sessions/'+id);
   const body=JSON.parse(options.body);
   attempts.push(body);
   let response;
   if(body.action==='compose')response={view:{...base,step:4,draft:body.draft,modelBody:source.body,
     patterns:[{...pattern,pattern:'an opportunity'}]}};
   else if(body.action==='study')response={view:{...base,step:6,patterns:[pattern],selectedPatternIds:[pattern.id]}};
   else if(body.attempt!=='an opportunity')response={recalled:false,view:{...base,step:6}};
   else response={recalled:true,view:{...base,step:7,rewriteUnlocked:false,rewriteAvailableAt:'2026-12-01T12:00:00Z'}};
   return new Response(JSON.stringify(response));
  };
  mount(h.ctx);
  await tick();
  const part=()=>h.q('[data-stealing-flow]').dataset.stealingStep;
  assert.equal(part(),'1');
  assert.equal(h.q('[data-stealing-text="brainstorm"]').value,base.brainstorm);
  const draft='Schools should provide students with more time to read. '.repeat(5);
  h.input(h.q('[data-stealing-text="draft"]'),draft);
  h.submit(h.q('[data-stealing-flow] form'));
  await tick();
  assert.equal(part(),'2');
  assert.equal(h.q('[data-stealing-model-body]').textContent,source.body);
  h.click(h.q('[data-stealing-flow] input[type=checkbox]'));
  const compare='I will explain the main idea first and develop it using a concrete example.';
  h.input(h.q('[data-stealing-text="compare"]'),compare);
  h.submit(h.q('[data-stealing-text="compare"]').closest('form'));
  await tick();
  assert.equal(part(),'3');
  assert.equal(h.q('[data-stealing-model-body]'),null);
  const recall=h.q('[data-stealing-recall]');
  h.input(recall,'wrong');
  h.submit(recall.form);
  await tick();
  assert(recall.form.textContent.includes(h.ctx.dict.writingWorkspace.stealing.recallWrong));
  assert.equal(recall.value,'wrong');
  assert(!recall.form.querySelector('button').disabled);
  h.input(recall,'an opportunity');
  h.submit(recall.form);
  await tick();
  assert.equal(part(),'4');
  assert(h.q('[data-stealing-rewrite-locked]'));
  assert.deepEqual(attempts.slice(0,2),[
   {action:'compose',brainstorm:base.brainstorm,draft},
   {action:'study',text:compare,patternIds:[pattern.id]},
  ]);
 }finally{globalThis.fetch=originalFetch;h.dispose();}
});
