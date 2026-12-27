import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ApiError} from '../js/api-client.js';
import {financeDebtors} from '../modules/staff-final30/finance-debtors.js';
import {academyToday} from '../modules/staff-final30/academy-today.js';
import {mount as management,managementAreas} from '../modules/staff-final30/management-hub.js';
import {academyAiPanel} from '../modules/shared/academy-ai.js';
import {setup,tick,ID} from './staff-final30/harness.mjs';

test('debt queue filters on server and opens the named student without showing an ID',async()=>{
 const h=setup(),selected=[];
 h.stub({'/api/staff/finance/debtors':{asOf:'2026-11-16',total:1,items:[{studentId:ID(3),name:'QA Student',balanceDueMinor:800000,overdueMinor:0}],pagination:{hasMore:false}}});
 try{
  const node=financeDebtors(h.ctx,(...args)=>selected.push(args));h.ctx.root.append(node);node.dispatchEvent(new Event('academy-load'));await tick();
  assert.match(node.textContent,/QA Student/);assert.doesNotMatch(node.textContent,/00000000-/);
  h.click([...node.querySelectorAll('button')].find(b=>b.textContent==='Open account'));assert.deepEqual(selected,[[ID(3),'QA Student']]);
  node.querySelector('input[type=search]').value='QA';h.submit(node.querySelector('form'));await tick();
  assert.match(h.calls.at(-1).path,/q=QA/);
 }finally{h.dispose();}
});
test('teacher Today failure never invents zero counts and retry uses only assigned facts',async()=>{
 const h=setup({role:'teacher'});let attempt=0;
 h.stub({'/api/staff/academy/today':()=>++attempt===1?new ApiError(503,'unavailable'):{observedAt:'2026-11-16T00:00:00Z',classes:{count:1,items:[{name:'Assigned class',startsAt:'2026-11-16T06:00:00Z',branch:'A',href:'/app/management/groups?group='+ID(2)}]},parents:{count:2,href:'/app/management/guardians'}}});
 try{
  const node=await academyToday(h.ctx);h.ctx.root.append(node);await tick();assert.match(node.textContent,/Could not load priorities/);assert(!node.querySelector('h2'));
  h.click(node.querySelector('button'));await tick();assert.match(node.textContent,/Assigned class/);assert.doesNotMatch(node.textContent,/Outstanding accounts/);
 }finally{h.dispose();}
});
test('Management commits Today and its cards together after the first data read',async()=>{
 const h=setup({role:'owner',path:'/app/management'});
 h.ctx.session.academyEnabled=true;
 let resolveToday;
 h.stub({'/api/staff/academy/today':()=>new Promise(resolve=>{resolveToday=resolve;})});
 try{
  const mounted=management(h.ctx);
  await tick();
  assert.equal(h.q('[data-management-hub]'),null);
  resolveToday({observedAt:'2026-11-16T00:00:00Z',classes:{count:0,items:[]}});
  await mounted;
  const hub=h.q('[data-management-hub]');
  assert.equal(hub.firstElementChild,h.q('[data-academy-today]'));
  assert(h.q('#today-classes'));
  assert(h.q('[data-management-area]'));
 }finally{h.dispose();}
});

test('RIWI draft requires an explicit apply and cannot execute a model command',async()=>{
 const h=setup({role:'teacher'});h.ctx.session.assistantEnabled=true;const applied=[];
 h.stub({'/api/staff/academy/assistant/proposals':{brand:'RIWI',canExecute:false,approvalRequired:true,observedAt:'2026-11-16T00:00:00Z',evidence:[{kind:'verified_student',value:1,unit:'count',sourceHref:'/app/management/guardians'}],draftText:'Review learning together.'}});
 try{
  const node=academyAiPanel(h.ctx,{endpoint:'/api/staff/academy/assistant/proposals',action:'parent_message_draft',studentId:ID(2),onDraft:value=>applied.push(value)});h.ctx.root.append(node);
  h.click(node.querySelector('button'));await tick();assert.deepEqual(applied,[]);assert.equal(node.querySelector('textarea').value,'Review learning together.');
  h.click([...node.querySelectorAll('button')].find(b=>b.textContent==='Use draft in composer'));assert.deepEqual(applied,['Review learning together.']);
  assert.equal(h.calls.some(c=>c.path.includes('guardian-messages/send')),false);
 }finally{h.dispose();}
});

test('Today links directly to operational workspaces and retains keyboard pagination',async()=>{
 const h=setup();
 h.stub({'/api/staff/academy/today':path=>{
  const offset=Number(new URL(path,'https://fixture.invalid').searchParams.get('classesOffset'));
  return {observedAt:'2026-11-16T00:00:00Z',classes:{count:11,items:[{name:offset?'Last class':'First class',startsAt:'2026-11-16T06:00:00Z',branch:'A',href:'/app/management/groups?group='+ID(2)}],pagination:{offset,limit:10,hasMore:!offset}}};
 }});
 try{
  const node=await academyToday(h.ctx);h.ctx.root.append(node);await tick();
  const first=node.querySelector('#today-classes');assert.match(first.textContent,/Today’s classes11/);
  assert.equal(first.querySelector('[data-today-destination]').getAttribute('href'),'/app/management/groups');
  h.click([...first.querySelectorAll('button')].find(b=>b.textContent==='Next'));await tick();
  const second=node.querySelector('#today-classes');assert(!second.querySelector('summary'));assert.match(second.textContent,/Last class/);
  assert.equal(document.activeElement,second.querySelector('[data-today-destination]'));assert.match(h.calls.at(-1).path,/classesOffset=10/);
 }finally{h.dispose();}
});

test('balance packet download contains exactly the visible accounts and disappears after a failed refresh',async()=>{
 const h=setup();let fail=false;
 h.stub({'/api/staff/finance/debtors':()=>fail?new ApiError(503,'unavailable'):{asOf:'2026-11-17',total:40,
  items:[{studentId:ID(3),name:'First',balanceDueMinor:137531,overdueMinor:0},{studentId:ID(4),name:'Second',balanceDueMinor:89,overdueMinor:0}],pagination:{hasMore:true}}});
 try{
  const node=financeDebtors(h.ctx,()=>{});h.ctx.root.append(node);node.dispatchEvent(new Event('academy-load'));await tick();
  const link=node.querySelector('[data-balance-packet]');assert.equal(link.hidden,false);
  const url=new URL(link.href,'https://fixture.invalid');assert.equal(url.pathname,'/api/staff/finance/balance-packets.zip');
  assert.equal(url.searchParams.get('studentIds'),ID(3)+','+ID(4));assert.match(node.textContent,/Current balances only/);
  fail=true;h.submit(node.querySelector('form'));await tick();assert.equal(link.hidden,true);assert.equal(link.getAttribute('href'),null);
 }finally{h.dispose();}
});

test('Today surfaces unmarked frozen rosters as an exception rather than inferring absence',async()=>{
 const h=setup({role:'teacher'});
 h.stub({'/api/staff/academy/today':{observedAt:'2026-11-17T00:00:00Z',classes:{count:0,items:[]},
  attendance:{count:1,windowDays:7,items:[{id:ID(9),name:'Held class',startsAt:'2026-11-16T06:00:00Z',branch:'A',unmarked:3,canMark:false,
   href:'/app/management/groups?group='+ID(2)+'&view=sessions'}],pagination:{offset:0,hasMore:false}}}});
 try{
  const node=await academyToday(h.ctx);h.ctx.root.append(node);await tick();
  const pending=node.querySelector('#today-attendance');assert.match(pending.textContent,/last 7 days/);
  assert.match(pending.textContent,/Unmarked: 3/);assert.match(pending.textContent,/Staff correction required/);
  assert.doesNotMatch(pending.textContent,/Absent/);
 }finally{h.dispose();}
});

test('RIWI renders reviewed workflow steps and sends a bounded topic selection',async()=>{
 const h=setup();h.ctx.session.assistantEnabled=true;
 const guidance={id:'attendance',title:'Complete attendance',href:'/app/management/groups',trigger:'A held class',
  inputs:['Frozen roster'],automatic:['Find incomplete marks'],review:['Review actual attendance'],outputs:['Saved marks']};
 h.stub({'/api/staff/academy/assistant/proposals':{brand:'RIWI',canExecute:false,observedAt:'2026-11-17T00:00:00Z',
  evidence:[{kind:'incomplete_attendance',value:3,unit:'count',sourceHref:'/app/management#today-attendance'}],
  workflows:[guidance],availableWorkflows:[{id:'attendance',title:'Complete attendance'},{id:'collections',title:'Received money'}],questionMatched:true}});
 try{
  const node=academyAiPanel(h.ctx,{endpoint:'/api/staff/academy/assistant/proposals'});h.ctx.root.append(node);
  h.click(node.querySelector('button'));await tick();
  assert.match(node.textContent,/The site handles/);assert.match(node.textContent,/Frozen roster/);assert.match(node.textContent,/Review actual attendance/);
  node.querySelector('[data-workflow-question]').value='Explain this process';node.querySelector('[data-workflow-selector]').value='attendance';
  h.click(node.querySelector('button'));await tick();assert.equal(h.calls.at(-1).body.workflowId,'attendance');
  assert.equal(h.calls.at(-1).body.question,'Explain this process');assert.equal(h.calls.at(-1).body.role,undefined);
  assert.equal(h.calls.some(call=>call.path.includes('/execute')),false);
 }finally{h.dispose();}
});

test('RIWI rejects an external workflow URL instead of rendering a model supplied action',async()=>{
 const h=setup();h.ctx.session.assistantEnabled=true;
 h.stub({'/api/staff/academy/assistant/proposals':{brand:'RIWI',canExecute:false,evidence:[],
  workflows:[{title:'Forged',href:'https://example.invalid/pay',inputs:[],automatic:[],review:[],outputs:[]}]}});
 try{
  const node=academyAiPanel(h.ctx,{endpoint:'/api/staff/academy/assistant/proposals'});h.ctx.root.append(node);
  h.click(node.querySelector('button'));await tick();assert.equal(node.querySelector('a'),null);assert.match(node.textContent,/assistant is unavailable/);
 }finally{h.dispose();}
});

for(const role of ['owner','admin','teacher']){
 test('Management menu keeps each allowed destination once and scopes search for '+role,async()=>{
  const h=setup({path:'/app/management',role,locale:'uz'});
  h.ctx.session.academyEnabled=true;
  h.stub({
   '/api/staff/academy/today':{date:'2026-12-27',observedAt:'2026-12-27T00:00:00Z',classes:{count:0,items:[]}},
   '/api/staff/finance/register':{items:[]},
   '/api/workspace/season':{season:'off'},
  });
  try{
   await h.mount({mount:management});
   const allowed=managementAreas(h.ctx.dict,role,true).map(a=>a.href);
   const links=h.qa('.mw-menu [data-management-area]').map(a=>a.getAttribute('href'));
   assert.deepEqual(links.sort(),allowed.sort());
   assert.equal(links.length,new Set(links).size);
   assert(h.q('.mw-menu-list > a[href="/app/management/rescue"]:not([hidden])'));
   const search=h.q('.mw-find input');
   const materials=h.q('.mw-menu a[href="/app/admin/materials"]').closest('details');
   const people=h.q('.mw-menu a[href="/app/management/guardians"]').closest('details');
   people.open=true;
   h.input(search,'materiallar');
   assert(materials.open);
   assert(people.hidden);
   h.input(search,"o'zlashtirish");
   assert.equal(h.q('.mw-menu a[href="/app/management/study-plans"]').hidden,false);
   h.input(search,'xarajat');
   if(role==='teacher'){
    assert.equal(h.q('a[href*="/management/finance"]'),null);
    assert.equal(h.q('.mw-chart'),null);
    assert(!h.calls.some(c=>c.path.includes('/staff/finance/')));
    assert(!h.q('.mw-empty').hidden);
   }else{
    assert.equal(h.q('.mw-menu a[href="/app/management/finance?view=expenses"]').hidden,false);
    assert(h.calls.some(c=>c.path.includes('/staff/finance/register?')&&c.path.includes('view=trends')));
   }
   h.input(search,'');
   assert.equal(materials.open,false);
   assert(people.open&&!people.hidden);
   assert.equal(h.qa('.mw-menu a[href*="/finance?view="]:not([hidden])').length,0);
   h.click(h.q('.mw-trigger'));
   assert(h.q('.mw-drawer[open] nav'));
   h.click(h.q('.mw-close'));
   assert(h.q('.mw-rail nav'));
  }finally{h.dispose();}
 });
}

test('Management keeps academy routes and financial reads disabled outside the academy',async()=>{
 const h=setup({path:'/app/management',role:'admin'});
 h.ctx.session.academyEnabled=false;
 try{
  await h.mount({mount:management});
  assert(h.q('a[href="/app/admin/people"]'));
  assert.equal(h.q('a[href*="/management/finance"],a[href*="/management/groups"]'),null);
  assert(!h.calls.some(c=>c.path.includes('/staff/')));
 }finally{h.dispose();}
});

test('Task button follows the current request, restores the original icon and stops on navigation',async()=>{
 const {beginTask}=await import('../modules/shared/task-button.js');
 const h=setup({locale:'uz'});
 try{
  const button=document.createElement('button'),icon=document.createElement('i');
  button.append(icon,'Saqlash');h.ctx.root.append(button);
  const first=beginTask(button,h.ctx);
  assert.equal(button.getAttribute('aria-busy'),'true');
  assert.equal(button.dataset.taskState,'busy');
  assert.equal(button.querySelectorAll('.la-task-mark i').length,3);
  first.fail();
  assert.equal(button.dataset.taskState,'error');
  assert.equal(button.getAttribute('aria-busy'),'false');
  const retry=beginTask(button,h.ctx);
  first.reset();
  assert.equal(button.dataset.taskState,'busy');
  retry.done();
  assert.equal(button.dataset.taskState,'ready');
  assert.match(button.textContent,/Saqlandi/);
  h.controller.abort();
  assert.equal(button.firstChild,icon);
  assert.equal(button.textContent,'Saqlash');
  assert(!button.hasAttribute('aria-busy')&&!button.hasAttribute('data-task-state'));
 }finally{h.dispose();}
});
