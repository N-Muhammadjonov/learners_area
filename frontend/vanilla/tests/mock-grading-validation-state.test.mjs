import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,tick} from './staff-final30/harness.mjs';
import {mockGradingMount} from '../modules/staff-final30/mock-grading.js';

test('editing grading JSON invalidates prior validation, including an in-flight dry run',async()=>{
 const h=setup({path:'/app/management/mocks/grading',role:'teacher'});let respond;const originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>new Promise(resolve=>{respond=data=>resolve(new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}}));});
 try{
  h.stub({'/api/frontend/staff/mock-grading':{data:{summary:{submissions:0,pendingReview:0,readyToPublish:0},items:[],batches:[]}},'/api/staff/mocks/grade-imports/validate':()=>new Promise(resolve=>{respond=resolve;})});
  await mockGradingMount(h.ctx);await tick();
  const input=h.q('[data-import-json-textarea]'),validate=h.q('[data-import-validate-btn]'),commit=h.q('[data-import-commit-btn]');
  h.input(input,JSON.stringify({batch_id:'original'}));h.click(validate);await tick();assert.equal(typeof respond,'function');
  h.input(input,JSON.stringify({batch_id:'edited while validating'}));respond({report:{ok:true,counts:{valid:1},issues:[]}});await tick();assert(commit.disabled);
  h.click(validate);await tick();respond({report:{ok:true,counts:{valid:1},issues:[]}});await tick();assert.equal(commit.disabled,false);
  h.input(input,JSON.stringify({batch_id:'edited after validation'}));assert(commit.disabled);assert.equal(h.q('[data-import-dryrun-report]').textContent,'');
 }finally{globalThis.fetch=originalFetch;h.dispose();}
});

test('transport failure leaves grading JSON editable and restores Validate',async()=>{
 const h=setup({path:'/app/management/mocks/grading',role:'teacher'});
 const previous=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error('fixture disconnect');};
 try{
  h.stub({'/api/frontend/staff/mock-grading':{data:{summary:{submissions:0,pendingReview:0,readyToPublish:0},items:[],batches:[]}}});
  await mockGradingMount(h.ctx);await tick();
  const input=h.q('[data-import-json-textarea]'),validate=h.q('[data-import-validate-btn]');
  h.input(input,'{"batch_id":"fixture"}');h.click(validate);
  await tick();
  assert.equal(input.value,'{"batch_id":"fixture"}');
  assert.equal(validate.disabled,false);
  assert.equal(h.q('[data-import-commit-btn]').disabled,true);
  assert.match(h.ctx.root.textContent,/server has yet to confirm the result/i);
 }finally{globalThis.fetch=previous;h.dispose();}
});

test('a lost import acknowledgment is confirmed by revalidating the exact submitted grade',async()=>{
 const h=setup({path:'/app/management/mocks/grading',role:'teacher'});
 const previous=globalThis.fetch;
 const writes=[],validations=[];
 const inputJson='{"batch_id":"fixture"}';
 globalThis.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);
  if(url.endsWith('/commit')){
   writes.push(body);
   throw new TypeError('fixture lost acknowledgment after commit');
  }
  assert(url.endsWith('/validate'));
  validations.push(body);
  return Response.json({ok:true,report:{ok:true,validRows:[{attemptId:'fixture-attempt',expectedRevisionId:writes.length?'new-revision':null,idempotentDuplicate:!!writes.length}]}});
 };
 try{
  h.stub({'/api/frontend/staff/mock-grading':{data:{summary:{submissions:0,pendingReview:0,readyToPublish:0},items:[],batches:[]}}});
  await mockGradingMount(h.ctx);await tick();
  h.input(h.q('[data-import-json-textarea]'),inputJson);
  h.click(h.q('[data-import-validate-btn]'));await tick();
  const commit=h.q('[data-import-commit-btn]');
  assert(!commit.disabled);
  h.click(commit);await tick();
  assert.deepEqual(writes,[{batchId:'fixture',gradingJson:JSON.parse(inputJson),expectedRevisions:{'fixture-attempt':null}}]);
  assert.equal(validations.length,2);
  assert.deepEqual(validations[1],writes[0]);
  assert.equal(h.q('[data-import-json-textarea]').value,'');
 }finally{globalThis.fetch=previous;h.dispose();}
});

const speakingRevision={id:'before',status:'imported_draft',calculatedBand:7,payload:{criteria:{
 fluency_coherence:7,lexical_resource:7,grammar_accuracy:7,pronunciation:7,
}}};
const speakingGrade={attemptId:'fixture-attempt',submissionId:'fixture-submission',section:'speaking',status:'imported_draft',
 studentName:'Fixture Student',studentAlias:'S1',mockTitle:'Fixture Mock',weeklySlot:'Fixture Week',revision:speakingRevision};
const batch={id:'fixture-id',batchCode:'fixture-batch',section:'speaking',status:'approved',approvedCount:1,expectedCount:1,
 approvedRevisionIds:['before']};
const queue=(items,batches)=>({data:{summary:{submissions:items.length,pendingReview:0,readyToPublish:0},items,batches}});

test('an indeterminate approval or publish checks current server state before a second write',async()=>{
 const h=setup({path:'/app/management/mocks/grading',role:'teacher'});
 const previous=globalThis.fetch;
 const writes=[];
 globalThis.fetch=async(url)=>{
  writes.push(url);
  return new Response('upstream response unavailable',{status:503,headers:{'Content-Type':'text/plain'}});
 };
 try{
  h.stub({'/api/frontend/staff/mock-grading':()=>{
   const approved=writes.some(path=>path.endsWith('/approve')),published=writes.some(path=>path.endsWith('/publish'));
   const status=published?'published':approved?'approved':'imported_draft';
   const grade={...speakingGrade,status,revision:{...speakingRevision,status}};
   return queue([grade],[published?{...batch,status,approvedCount:0,approvedRevisionIds:[]}:batch]);
  }});
  await mockGradingMount(h.ctx);await tick();
  h.click(h.q('[data-approve-revision]'));await tick();
  assert(h.q('[data-approve-revision]').disabled);
  assert(h.calls.some(({path})=>path.includes('status=all&student=fixture-attempt&section=speaking')));
  h.click(h.q('[data-batch-publish-btn]'));await tick();
  assert(h.q('[data-batch-publish-btn]').disabled);
  assert(h.calls.some(({path})=>path.endsWith('?status=all')));
  assert.equal(writes.length,2);
 }finally{globalThis.fetch=previous;h.dispose();}
});

test('a lost revision acknowledgment leaves feedback in place and blocks changes to the replaced revision',async()=>{
 const h=setup({path:'/app/management/mocks/grading',role:'teacher'});
 const previous=globalThis.fetch;
 let written=0;
 globalThis.fetch=async()=>{written++;throw new DOMException('fixture timeout','TimeoutError');};
 try{
  h.stub({'/api/frontend/staff/mock-grading':()=>queue([{...speakingGrade,
   revision:written?{...speakingRevision,id:'after'}:speakingRevision,
  }],[])});
  await mockGradingMount(h.ctx);await tick();
  const text=h.q('[data-revise-feedback]'),save=h.q('[data-save-revision]');
  h.input(text,'Synthetic feedback');h.click(save);await tick();
  assert.equal(text.value,'Synthetic feedback');
  assert(save.disabled);
  assert(h.q('[data-approve-revision]').disabled);
  assert.match(h.q('[data-mock-grading-status]').textContent,/server has a newer grade/i);
  h.click(save);await tick();
  assert.equal(written,1);
 }finally{globalThis.fetch=previous;h.dispose();}
});

test('a forbidden approval and a stale publish restore the appropriate controls',async()=>{
 const h=setup({path:'/app/management/mocks/grading',role:'teacher'});
 const previous=globalThis.fetch;
 globalThis.fetch=async url=>url.endsWith('/approve')
  ?Response.json({error:{message:'Outside the assigned roster'}},{status:403})
  :Response.json({error:{code:'stale_revision',message:'The approved grades changed'}},{status:409});
 try{
  h.stub({'/api/frontend/staff/mock-grading':queue([speakingGrade],[batch])});
  await mockGradingMount(h.ctx);await tick();
  const approve=h.q('[data-approve-revision]'),publish=h.q('[data-batch-publish-btn]');
  h.click(approve);await tick();
  assert(!approve.disabled);
  assert.match(h.q('[data-mock-grading-status]').textContent,/assigned roster/i);
  h.click(publish);await tick();
  assert(publish.disabled);
  assert.match(h.q('[data-mock-grading-status]').textContent,/Reload grading queue/);
  assert.equal(h.calls.length,1);
 }finally{globalThis.fetch=previous;h.dispose();}
});
