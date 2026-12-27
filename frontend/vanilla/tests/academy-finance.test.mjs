import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ApiError} from '../js/api-client.js';
import routes from '../js/routes.js';
import {mount,financeInProfile} from '../modules/staff-final30/academy-finance.js';
import {managementAreas} from '../modules/staff-final30/management-hub.js';
import {ID,dicts,setup,tick} from './staff-final30/harness.mjs';

const path='/app/management/finance';
const api='/api/staff/finance';
const id=ID(9);
const statement={position:{balanceDueMinor:100000,overdueMinor:0,advanceMinor:0,refundedMinor:0},
 charges:[],payments:[],refunds:[]};

test('owner_finance_terms_are_explained_without_accounting_jargon',async()=>{
 const h=setup({path,role:'owner',locale:'uz'});
 h.stub({[api+'/summary']:{collectedTotalMinor:500000,collectedNetMinor:400000,refundsMinor:100000,
  recognizedRevenueMinor:0,range:{start:'2026-11-01',end:'2026-11-16'},asOf:'2026-11-15T19:00:00Z'}});
 try{
  await mount(h.ctx);assert.match(h.q('[data-finance-report-scope]').textContent,/Barcha filiallar · 01\.11\.2026 – 16\.11\.2026/);
  assert.match(h.ctx.root.textContent,/Qarz va avans esa barcha davrlardagi hozirgi qoldiq/);
  assert.match(h.ctx.root.textContent,/400.000 UZS/);assert.match(h.ctx.root.textContent,/Yangilandi \(Toshkent\): 16\.11\.2026, 00:00/);
  assert.equal(h.q('[data-finance-advanced]').open,false);
  assert(!h.calls.some(c=>c.path.includes('reconciliation')||c.path.includes('payroll')));
 }finally{h.dispose();}
});

test('finance management requires owner or admin and shows reconciliation from both server checks',async()=>{
 const route=routes.find(item=>item.pattern===path);
 assert.deepEqual(route.roles,['admin','owner']);assert(route.protected);
 assert(managementAreas(dicts.en,'owner').some(item=>item.href===path));
 assert(!managementAreas(dicts.en,'teacher').some(item=>item.href===path));
 const h=setup({path,role:'owner'});
 h.stub({[api+'/summary']:{collectedTotalMinor:550000},[api+'/reconciliation']:{journal:{balanced:true},summary:{ok:true}}});
 try{
  await mount(h.ctx);
  assert.match(h.ctx.root.textContent,/550,000 UZS/);
  h.click(h.qa('button').find(node=>node.textContent==='Reconcile accounts'));
  await tick();
  assert.match(h.ctx.root.textContent,/Accounts agree/);
  assert.match(h.calls[0].path,/start=\d{4}-\d{2}-01&end=\d{4}-\d{2}-\d{2}/);
 }finally{h.dispose();}
});

test('receivables aging loads only when opened and can retry a failure',async()=>{
 const h=setup({path,role:'admin'});
 let attempts=0;
 h.stub({
  [api+'/summary']:{collectedTotalMinor:0},
  [api+'/aging']:()=>++attempts===1?new ApiError(503,'unavailable'):{
   asOf:'2026-11-15',
   bucketsMinor:{current:200000,days1To30:300000,days31To60:350000,days61To90:0,over90:0},
  },
 });
 try{
  await mount(h.ctx);
  assert.equal(attempts,0);
  const panel=h.q('[data-finance-aging]');
  panel.open=true;
  await tick();await tick();
  assert(panel.querySelector('[role="alert"]'));
  h.click(panel.querySelector('button'));
  await tick();
  assert.match(panel.textContent,/2026-11-15/);
  assert.match(panel.textContent,/350,000 UZS/);
  assert.equal(attempts,2);
 }finally{h.dispose();}
});

test('staff records cash only after confirmation and keeps the same idempotency key on retry',async()=>{
 const h=setup({path,role:'admin'});
 let writes=0;
 h.stub({
  [api+'/summary']:()=>({collectedTotalMinor:writes===2?100000:0}),
  ['/api/staff/academy/lookups/student']:{options:[{id,label:'Test Student'}]},
  [api+'/students/'+id+'/statement']:()=>({...statement,payments:writes===2?[
   {amount_minor:100000,status:'confirmed',method:'cash',receipt_no:'RC-1',occurred_at:'2026-11-15T01:00:00Z'},
   {amount_minor:100000,status:'pending_provider',method:'provider',receipt_no:null},
  ]:[]}),
  [api+'/payments']:()=>++writes===1?new ApiError(503,'unavailable'):{ok:true},
 });
 try{
  await mount(h.ctx);
  h.submit(h.q('[data-academy-student-search]'));await tick();
  h.click(h.qa('button').find(node=>node.textContent==='Open'));await tick();
  const payment=h.q('[data-academy-payment-form]');
  payment.querySelector('input[type=number]').value='100000';
  h.submit(payment);await tick();
  assert.equal(writes,0);
  payment.querySelector('input[type=checkbox]').checked=true;
  h.submit(payment);h.submit(payment);await tick();
  assert.equal(writes,1);
  h.submit(payment);await tick();
  assert.equal(writes,2);
  const requests=h.calls.filter(call=>call.method==='POST');
  assert.deepEqual(requests[0].body,requests[1].body);
  assert.equal(requests[1].body.amountMinor,100000);
  assert.match(h.ctx.root.textContent,/RC-1/);
  assert.match(h.ctx.root.textContent,/Awaiting provider confirmation/);
  assert.equal(h.qa('button').filter(node=>node.textContent==='Print').length,1);
  assert.equal(h.calls.filter(call=>call.path.startsWith(api+'/summary?')).length,2);
  assert.match(h.ctx.root.textContent,/Total collected100,000 UZS/);
 }finally{h.dispose();}
});

for(const role of ['teacher','student']){
 test(role+' profile fetches its limited finance endpoint only when opened',async()=>{
  const h=setup({path,role});
  const route=role==='teacher'?api+'/students/'+id+'/tuition-status':'/api/finance/me';
  h.stub({[route]:{balanceStatus:'outstanding',position:statement.position}});
  try{
   const panel=financeInProfile(h.ctx,id);
   h.ctx.root.append(panel);
   assert.equal(h.calls.length,0);
   panel.open=true;await tick();
   assert.equal(h.calls[0].path,route);
   assert.match(panel.textContent,role==='teacher'?/Outstanding balance/:/100,000 UZS/);
   assert.equal(panel.querySelector('form'),null);
  }finally{h.dispose();}
 });
}

test('a report started before cash confirmation cannot overwrite the refreshed collection',async()=>{
 const h=setup({path,role:'admin'});let reads=0,resolveOlder;
 h.stub({[api+'/summary']:()=>{
   reads++;return reads===2?new Promise(resolve=>{resolveOlder=resolve;}):{collectedTotalMinor:reads>2?100000:0};
  },['/api/staff/academy/lookups/student']:{options:[{id,label:'Test Student'}]},
  [api+'/students/'+id+'/statement']:statement,[api+'/payments']:{ok:true}});
 try{
  await mount(h.ctx);h.submit(h.qa('form')[0]);await tick();
  h.submit(h.q('[data-academy-student-search]'));await tick();
  h.click(h.qa('button').find(node=>node.textContent==='Open'));await tick();
  const form=h.q('[data-academy-payment-form]');form.querySelector('input[type=number]').value='100000';
  form.querySelector('input[type=checkbox]').checked=true;h.submit(form);await tick();await tick();
  assert.equal(reads,3);assert.match(h.ctx.root.textContent,/Total collected100,000 UZS/);
  resolveOlder({collectedTotalMinor:0});await tick();
  assert.match(h.ctx.root.textContent,/Total collected100,000 UZS/);
 }finally{resolveOlder?.({collectedTotalMinor:0});h.dispose();}
});

test('cash close requires a confirmed count and displays the server variance',async()=>{
 const h=setup({path,role:'admin'});
 h.stub({[api+'/summary']:{},[api+'/days/close']:{close:{expected_minor:550000,counted_minor:500000,variance_minor:-50000}}});
 try{
  await mount(h.ctx);
  const form=h.q('[data-academy-cash-close]');
  form.querySelectorAll('[type=number]')[1].value='500000';
  h.submit(form);await tick();
  assert.equal(h.calls.filter(call=>call.method==='POST').length,0);
  form.querySelector('[type=checkbox]').checked=true;
  h.submit(form);await tick();
  const write=h.calls.find(call=>call.method==='POST');
  assert.equal(write.path,api+'/days/close');
  assert.equal(write.body.countedMinor,500000);
  assert.equal(write.body.openingMinor,0);
  assert.match(form.textContent,/-50,000 UZS/);
 }finally{h.dispose();}
});

test('finance document controls follow staff authority and retry a draft with one command ID',async()=>{
 const {financeDocuments}=await import('../modules/staff-final30/finance-documents.js');
 const h=setup({path,role:'admin'});
 let calls=0,saved=0;
 h.stub({[api+'/contracts']:()=>++calls===1?new ApiError(503,'unavailable'):{ok:true}});
 try{
  const panel=financeDocuments(h.ctx,id,{contracts:[{id:ID(12),status:'draft',monthly_amount_minor:600000}],
   sandboxProviderEnabled:false},String,'2026-11-15',()=>{saved++;});
  h.ctx.root.append(panel);
  assert.equal(panel.querySelector('[data-finance-command$="/approve"]'),null);
  assert.equal(panel.querySelector('[data-finance-command="/payments"]'),null);
  const form=panel.querySelector('[data-finance-command="/contracts"]');
  form.querySelector('[type=number]').value='600000';
  h.submit(form);await tick();
  assert.equal(calls,0);
  form.querySelector('[type=checkbox]').checked=true;
  h.submit(form);h.submit(form);await tick();
  assert.equal(calls,1);
  h.submit(form);await tick();
  assert.equal(calls,2);assert.equal(saved,1);
  assert.deepEqual(h.calls[0].body,h.calls[1].body);
  assert.match(h.calls[0].body.commandId,/^[a-f\d-]{36}$/);
 }finally{h.dispose();}
});

test('owner can approve another author’s refund and sandbox intents never confirm funds',async()=>{
 const {financeDocuments}=await import('../modules/staff-final30/finance-documents.js');
 const h=setup({path,role:'owner'});
 h.stub({[api+'/payments']:{ok:true}});
 try{
  const panel=financeDocuments(h.ctx,id,{
   refunds:[{id:ID(20),status:'requested',authorized_by:ID(2),amount_minor:8000},
            {id:ID(21),status:'requested',authorized_by:ID(1),amount_minor:8000},
            {id:ID(22),status:'approved',method:'cash',amount_minor:8000},
            {id:ID(23),status:'approved',method:'provider',amount_minor:8000}],
   sandboxProviderEnabled:true,
  },String,'2026-11-15',()=>{});
  h.ctx.root.append(panel);
  const action=route=>panel.querySelector('[data-finance-command="'+route+'"]');
  assert(action('/refunds/'+ID(20)+'/approve'));
  assert.equal(action('/refunds/'+ID(21)+'/approve'),null);
  assert(action('/refunds/'+ID(22)+'/settle'));
  assert.equal(action('/refunds/'+ID(23)+'/settle'),null);
  const form=action('/payments');
  form.querySelector('[type=text]').value='sandbox-fixture';
  form.querySelector('[type=number]').value='8000';
  form.querySelector('[type=checkbox]').checked=true;
  h.submit(form);await tick();
  assert.equal(h.calls[0].body.confirm,false);
  assert.equal(h.calls[0].body.method,'provider');
 }finally{h.dispose();}
});

test('finance register rejects stale tab responses and keeps debtor filters server-side',async()=>{
 const h=setup({path,role:'owner'});
 let settlePayments;
 h.stub({
  [api+'/summary']:{paymentRows:1,chargeCount:1,debtorCount:1},
  [api+'/debtors']:{asOf:'2026-12-03',total:1,groups:[{id:ID(3),name:'Speaking',branch:'West'}],
   items:[{studentId:id,name:'One',balanceDueMinor:500,chargedMinor:700,paidMinor:200,groups:['Speaking']}],pagination:{hasMore:false}},
  [api+'/register']:url=>url.includes('view=payments')?new Promise(resolve=>{settlePayments=resolve;}):
   {items:[{id:ID(5),studentId:id,name:'Two',period:'2026-12',amountMinor:600,status:'draft'}],total:1},
 });
 try{
  await h.mount({mount});
  h.change(h.q('.fn-filter select'),ID(3));await tick();
  assert.equal(new URL(h.calls.at(-1).path,'https://fixture.invalid').searchParams.get('groupId'),ID(3));
  const tabs=h.qa('.fn-tabs button');
  h.click(tabs[1]);h.click(tabs[2]);await tick();
  settlePayments({items:[],total:0});await tick();
  assert.match(h.q('.fn-register').textContent,/Two/);
  assert.equal(tabs[2].getAttribute('aria-pressed'),'true');
  assert.equal(h.q('.fn-payments'),null);
 }finally{h.dispose();}
});

test('an expense needs a category and explicit confirmation, blocks duplicate submissions and reuses the command on retry',async()=>{
 const h=setup({path,role:'admin'});let posts=0;
 h.stub({
  [api+'/summary']:{},[api+'/debtors']:{items:[],total:0,pagination:{hasMore:false}},
  [api+'/register']:{items:[],total:0,categories:{rent:0},revenueMinor:0,expenseMinor:0,profitMinor:0},
  [api+'/expenses']:()=>++posts===1?new ApiError(503,'unavailable'):{ok:true},
 });
 try{
  await h.mount({mount});h.click(h.qa('.fn-tabs button')[3]);await tick();
  h.click(h.q('.fn-expense-tools>.fn-primary'));
  const form=h.q('[data-finance-entry=expenses]');
  const check=form.querySelector('[type=checkbox]');
  h.input(form.querySelector('[type=number]'),'35000');h.input(form.querySelector('[type=text]'),'Room');
  check.checked=true;h.submit(form);assert.equal(posts,0);
  h.input(form.querySelector('select'),'rent');assert.equal(check.checked,false);
  h.submit(form);assert.equal(posts,0);
  check.checked=true;h.submit(form);h.submit(form);await tick();assert.equal(posts,1);
  h.submit(form);await tick();
  const writes=h.calls.filter(c=>c.method==='POST');
  assert.equal(writes.length,2);assert.deepEqual(writes[0].body,writes[1].body);
  assert.equal(writes[1].body.category,'rent');assert.equal(writes[1].body.amountMinor,35000);
  assert.equal(h.q('[data-finance-entry]'),null);
 }finally{h.dispose();}
});
