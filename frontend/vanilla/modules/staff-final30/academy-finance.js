import {beginTask} from '../shared/task-button.js';
import {managementWorkspace} from './management-workspace.js';
import {action,box,copy,field,icon,loading,metric,modal,money,person} from './finance-ui.js';
import {commandDialog,reminder} from './finance-actions.js';
import {financeRegister} from './finance-register.js';
import {trends} from './finance-trends.js';
import {api} from '../../js/api-client.js';
import {el, listen} from '../../js/dom.js';
import {anySignal} from '../../js/signals.js';
import {BackLink} from './kit.js';
import {financeDocuments} from './finance-documents.js';
import {academyPayroll} from './academy-payroll.js';
import {pageGuide} from '../shared/page-guide.js';
import {financeDebtors} from './finance-debtors.js';
import {paymentDate,paymentMoney} from '../payments/format.js';
import {prepaidContracts} from './prepaid-contracts.js';

const STAFF_API='/api/staff/finance';
const UUID=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const MANAGERS=['owner','admin'];

function translations(ctx){
 return ctx.locale==='uz'?{
  title:'Akademiya moliyasi',journal:'Jurnal CSV',period:'Jurnal oyi',start:'Boshlanish',end:'Tugash',report:'Hisobot',statement:'O‘quvchi hisoboti',
  find:'O‘quvchi qidirish',select:'O‘quvchini tanlang',open:'Ochish',submit:'To‘lovni yozish',
  cash:'Naqd',bank:'Karta / bank',purpose:'To‘lov maqsadi',amount:'Miqdor (so‘m)',confirm:'To‘lov miqdori va usulini tekshirdim',
  total:'Jami tushum',net:'Qaytarishlardan keyingi tushum',recognized:'Tan olingan daromad',debt:'Qarz',overdue:'Muddati o‘tgan qarz',
  advance:'Avans',refunds:'Qaytarilgan mablag‘',charges:'Hisoblangan to‘lovlar',payments:'To‘lovlar',
  receipt:'Ichki to‘lov tasdiqnomasi',print:'Chop etish',noRows:'Yozuv yo‘q.',retry:'Qayta urinish',
  clear:'Ochiq qarz yo‘q',outstanding:'Ochiq qarz bor',pastDue:'Muddati o‘tgan qarz bor',
  recorded:'To‘lov yozildi',receiptNo:'Raqam',received:'To‘lov sanasi',method:'Usul',status:'Holat',
  pending_provider:'Provider tasdig‘i kutilmoqda',confirmed:'Tasdiqlangan',partially_refunded:'Qisman qaytarilgan',
  refunded:'Qaytarilgan',provider:'To‘lov provayderi',reconcile:'Hisoblarni solishtirish',match:'Hisoblar mos',
  mismatch:'Hisoblar o‘rtasida farq bor',invalid_amount:'Butun so‘m miqdorini kiriting.',
  aging:'Qarzning muddati',current:'Muddati kelmagan',agingDay:'Hisob sanasi',
  period_closed:'Moliya davri yopilgan.',backdating_requires_owner:'Bu sanaga faqat egasi to‘lov kirita oladi.',day_closed:'Kassa kuni yopilgan.',finance_period_locked:'Moliya davri yopilgan.',
  closeDay:'Kassa kunini yopish', day:'Kassa sanasi', opening:'Boshlang‘ich qoldiq', counted:'Sanalgan mablag‘',
  expected:'Hisob bo‘yicha qoldiq', variance:'Farq', closeConfirm:'Sanalgan mablag‘ni tekshirdim va kassani yopishga tayyorman',
  cashCountPurpose:'Bu yerda kassadagi mablag‘ sanog‘i va hisobdagi qoldiqdan farqi qayd etiladi. Pul o‘tkazmalari va xarajatlar moliyaviy jurnalda alohida yoziladi.',
  notes:'Izoh', closedDay:'Kassa kuni yopildi', day_already_closed:'Bu kassa kuni avval yopilgan.',
 }:{
  title:'Academy finance',journal:'Journal CSV',period:'Journal month',start:'Start',end:'End',report:'Report',statement:'Student statement',
  find:'Search students',select:'Select a student',open:'Open',submit:'Record payment',
  cash:'Cash',bank:'Card / bank',purpose:'Payment purpose',amount:'Amount (UZS)',confirm:'I checked the payment method and amount',
  total:'Total collected',net:'Collections after refunds',recognized:'Recognized revenue',debt:'Outstanding balance',overdue:'Overdue balance',
  advance:'Advance',refunds:'Settled refunds',charges:'Charges',payments:'Payments',
  receipt:'Internal payment acknowledgment',print:'Print',noRows:'No records.',retry:'Retry',
  clear:'No outstanding balance',outstanding:'Outstanding balance',pastDue:'Past-due balance',
  recorded:'Payment recorded',receiptNo:'Number',received:'Payment date',method:'Method',status:'Status',
  pending_provider:'Awaiting provider confirmation',confirmed:'Confirmed',partially_refunded:'Partially refunded',
  refunded:'Refunded',provider:'Payment provider',reconcile:'Reconcile accounts',match:'Accounts agree',
  mismatch:'Accounts differ',invalid_amount:'Enter a whole UZS amount.',
  aging:'Receivables aging',current:'Current',agingDay:'As of',
  period_closed:'Period closed.',backdating_requires_owner:'Only the owner may use this date.',day_closed:'The cash day is closed.',finance_period_locked:'The financial period is locked.',
  closeDay:'Close cash day', day:'Business date', opening:'Opening cash', counted:'Counted cash',
  expected:'Expected cash', variance:'Variance', closeConfirm:'I checked the cash count and am ready to close the day',
  cashCountPurpose:'Record the cash count and its difference from the expected balance here. Cash transfers and expenses are recorded separately in the financial journal.',
  notes:'Note', closedDay:'Cash day closed', day_already_closed:'This cash day was already closed.',
 };
}

function button(label, props={}){
 return el('button',{type:'button',class:'btn-secondary',...props},label);
}

function label(text,field){
 return el('label',{class:'flex flex-col gap-1 text-sm'},text,field);
}

function amounts(ctx){
 const formatter=new Intl.NumberFormat(ctx.locale==='uz'?'uz-UZ':'en-GB',{maximumFractionDigits:0});
 return value=>Number.isSafeInteger(value)?formatter.format(value)+' UZS':'—';
}

function businessDate(){
 const fields=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit',
 }).formatToParts().map(part=>[part.type,part.value]));
 return fields.year+'-'+fields.month+'-'+fields.day;
}

function totals(entries){
 return el('dl',{class:'grid gap-3 sm:grid-cols-2 lg:grid-cols-4'},entries.map(([title,value])=>
  el('div',{class:'card p-3'},el('dt',{class:'text-sm'},title),el('dd',{class:'font-semibold'},value))));
}

function printReceipt(ctx,payment,studentLabel){
 const t=translations(ctx),amount=amounts(ctx);
 const stamp=paymentDate(payment.occurred_at,ctx.locale,'—');
 const content=el('article',{},el('h1',{},t.receipt),
  el('dl',{},[[t.receiptNo,payment.receipt_no],[t.statement,studentLabel],
   [t.amount,amount(payment.amount_minor)],[t.method,t[payment.method]??payment.method],
   [t.received,stamp],[t.status,t[payment.status]??payment.status]].map(([name,value])=>
    el('div',{},el('dt',{},name),el('dd',{},value)))));
 const frame=el('iframe',{title:t.receipt,'aria-hidden':'true',style:{
  position:'fixed',width:'1px',height:'1px',border:0,opacity:'0',pointerEvents:'none',
 }});
 document.body.append(frame);
 try {
  const win=frame.contentWindow;
  const doc=frame.contentDocument;
  if(!win||!doc?.body){frame.remove();return;}
  doc.title=t.receipt;
  doc.body.append(content);
  const cleanup=()=>{frame.remove();ctx.signal.removeEventListener('abort',cleanup);};
  ctx.signal.addEventListener('abort',cleanup,{once:true});
  win.addEventListener('afterprint',cleanup,{once:true});
  win.focus();
  win.print();
 } catch(error) {frame.remove();throw error;}
}

function statementView(ctx,data,studentLabel){
 const t=translations(ctx), fmt=amounts(ctx), p=data.position;
 function entries(title,rows,render){
  return el('section',{class:'card space-y-2 p-3'},el('h3',{class:'font-semibold'},title),
   rows.length?el('ul',{class:'divide-y divide-ink-100'},rows.map(render)):el('p',{},t.noRows));
 }
 const view=el('div',{class:'space-y-3'},
  totals([[t.debt,fmt(p.balanceDueMinor)],[t.overdue,fmt(p.overdueMinor)],
   [t.advance,fmt(p.advanceMinor)],[t.refunds,fmt(p.refundedMinor)]]),
  entries(t.charges,data.charges,row=>el('li',{class:'py-2'},[row.period_key,fmt(row.net_amount_minor),
   ({draft:ctx.locale==='uz'?'Qoralama':'Draft',approved:ctx.locale==='uz'?'Tasdiqlangan':'Approved',
    posted:ctx.locale==='uz'?'Hisobga yozilgan':'Recorded',reversed:ctx.locale==='uz'?'Teskari yozuv bilan bekor qilingan':'Reversed',
    credited:ctx.locale==='uz'?'Tuzatilgan':'Credited'})[row.status]??ctx.dict.common.loading].join(' · '))),
  entries(t.payments,data.payments,row=>{
   const print=button(t.print);
   const printable=Boolean(row.receipt_no&&row.occurred_at&&['confirmed','partially_refunded','refunded'].includes(row.status));
   listen(print,'click',()=>printReceipt(ctx,row,studentLabel),ctx.signal);
   return el('li',{class:'flex items-center justify-between gap-2 py-2'},
    el('span',{},[row.receipt_no,fmt(row.amount_minor),t[row.method]??row.method,t[row.status]??row.status].filter(Boolean).join(' · ')),
    printable?print:null);
  }),
  entries(t.refunds,data.refunds,row=>el('li',{class:'py-2'},
   [row.effective_on,fmt(row.amount_minor),t[row.status]??row.status].filter(Boolean).join(' · '))));
 return view;
}

function staffPaymentForm(ctx,id,onSaved,dialog){
 const today=businessDate(),date=el('input',{class:'input',type:'date',value:today,max:today,required:true});
 const t=translations(ctx), amount=el('input',{class:'input',type:'number',min:1,step:1,max:Number.MAX_SAFE_INTEGER,required:true});
 const method=el('select',{class:'input'},['cash','bank'].map(value=>el('option',{value},t[value])));
 const purpose=el('input',{class:'input',maxlength:120});
 const policy=el('select',{class:'input'},el('option',{value:''},ctx.locale==='uz'?'Umumiy qarz va avans':'General tuition and advance'));
 const policyLabel=label(ctx.locale==='uz'?'Qaysi to‘lov uchun?':'Payment account',policy);policyLabel.hidden=true;
 async function refreshPolicies(){
  try{const result=await api.request(STAFF_API+'/students/'+id+'/service-policies',{signal:ctx.signal,fresh:true});
   if(ctx.signal.aborted)return;const current=policy.value,choices=result.policies.filter(p=>p.active&&p.approved&&p.purchasesEnabled);
   policy.replaceChildren(el('option',{value:''},ctx.locale==='uz'?'Umumiy qarz va avans':'General tuition and advance'),
    ...choices.map(p=>el('option',{value:p.id,selected:p.id===current},p.label+' · '+p.course)));policyLabel.hidden=!choices.length;
  }catch{if(!ctx.signal.aborted)status.textContent=ctx.locale==='uz'?'Paketlarni yuklab bo‘lmadi. Paket uchun to‘lov yozishdan oldin sahifani yangilang.':'Packages could not load. Refresh before recording a package payment.';}
 }
 const confirm=el('input',{type:'checkbox',required:true});
 const save=button(t.submit,{type:'submit',class:dialog?'fn-button fn-primary':'btn-primary'});
 const status=el('p',{role:'status'}), error=el('p',{role:'alert'});
 let pending=null;
 const form=el('form',{class:dialog?'fn-stack':'card space-y-3 p-3','data-academy-payment-form':''},
  dialog?null:el('h3',{class:'font-semibold'},t.submit),policyLabel,
  field(t.amount,amount),box('duo',field(t.method,method),field(t.received,date)),
  field(t.purpose+copy(ctx)(' (ixtiyoriy)',' (optional)'),purpose),
  el('label',{class:'fn-check'},confirm,t.confirm),status,error,dialog?box('buttons',
   action(ctx,copy(ctx)('Bekor qilish','Cancel'),()=>dialog.close()),save):save);
 amount.placeholder='500 000';amount.inputMode='numeric';
 listen(form,'input',e=>{if(e.target!==confirm)confirm.checked=false;},ctx.signal);
 listen(form,'submit',async event=>{
  event.preventDefault();
  if(save.disabled||ctx.signal.aborted||!form.reportValidity())return;
  const value=amount.valueAsNumber;
  if(!Number.isSafeInteger(value)||value<1){error.textContent=t.invalid_amount;return;}
  const data={studentUserId:id,amountMinor:value,method:method.value,receiptPurpose:purpose.value.trim()||null,
   ...date.value===businessDate()?{}:{occurredAt:date.value+'T12:00:00+05:00'},
   ...policy.value?{servicePolicyId:policy.value}:{}};
  const fingerprint=JSON.stringify(data);
  if(pending?.fingerprint!==fingerprint)pending={fingerprint,key:crypto.randomUUID()};
  const busy=value=>{
   for(const node of form.querySelectorAll('input,select,button'))node.disabled=value;
   dialog?.busy(value);
   const link=dialog?.querySelector('.fn-split button');if(link)link.disabled=value;
  };
  busy(true);error.textContent='';status.textContent=ctx.dict.common.saving;
  const task=beginTask(save,ctx,'pay');
  try {
   await api.request(STAFF_API+'/payments',{method:'POST',signal:ctx.signal,
    body:{...data,idempotencyKey:pending.key}});
   if(ctx.signal.aborted)return;
   pending=null;
   const paidOn=date.value;
   form.reset();
   status.textContent=t.recorded+' · '+money(ctx,value);
   task.done();
   if(dialog)await dialog.showResult();
   if(!ctx.signal.aborted)await onSaved(paidOn,value);
  } catch(cause){
   task.fail();
   if(!ctx.signal.aborted){status.textContent='';error.textContent=Object.hasOwn(t,cause.code)?t[cause.code]:ctx.dict.common.error;}
  }finally{busy(false);}
 },ctx.signal);
 return {node:form,refresh:refreshPolicies};
}

function studentStatement(ctx,id,studentLabel,allowPayment,onUpdated=async()=>{},revealPath){
 const t=translations(ctx),v=el('div',{class:'space-y-3'});
 const feedback=el('p',{role:'status'});
 const shell=el('section',{class:'space-y-3'},el('h2',{class:'font-display text-xl'},t.statement+' · '+studentLabel),feedback,v);
 let reading=false;
 async function load(){
  if(reading||ctx.signal.aborted)return;
  reading=true;
  v.replaceChildren(el('p',{role:'status'},ctx.dict.common.loading));
  try{
   const data=await api.request(STAFF_API+'/students/'+id+'/statement',{signal:ctx.signal,fresh:true});
   if(ctx.signal.aborted)return;
   const overview=statementView(ctx,data,studentLabel);
   v.replaceChildren(overview);
   if(allowPayment){
    const t=copy(ctx);
    const section=(title,...children)=>el('details',{class:'fn-records'},el('summary',{},title),...children);
    const [totals,...entries]=overview.children;
    overview.replaceChildren(totals,section(t('Hisoblar, to‘lovlar va cheklar','Charges, payments and receipts'),...entries));
    const documents=financeDocuments(ctx,id,data,amounts(ctx),businessDate(),async message=>{
     feedback.textContent=message;await load();await onUpdated();
    });
    v.append(section(t('Shartnomalar, tasdiqlash va qaytarish','Contracts, approvals and refunds'),documents),
     prepaidContracts(ctx,id,businessDate(),async()=>{await load();await onUpdated();}));
   }
   if(revealPath){
    const target=[...v.querySelectorAll('[data-finance-command]')].find(f=>f.dataset.financeCommand===revealPath);
    if(target){
     for(let parent=target.closest('details');parent;parent=parent.parentElement?.closest('details'))parent.open=true;
     target.querySelector('input')?.focus();
    }
    revealPath=null;
   }
   if(payment)await payment.refresh();
  }catch{
   if(ctx.signal.aborted)return;
   const retry=button(t.retry);listen(retry,'click',load,ctx.signal);
   v.replaceChildren(el('p',{role:'alert'},ctx.dict.common.error),retry);
  }finally{reading=false;}
 }
 const payment=allowPayment?staffPaymentForm(ctx,id,async date=>{await load();await onUpdated(date);}):null;
 if(payment)shell.append(payment.node);
 void load();
 return shell;
}

export function financeInProfile(ctx,id,studentLabel=''){
 if(ctx.session?.academyEnabled===false)return null;
 const role=ctx.session?.user?.role;
 if(!MANAGERS.includes(role)&&role!=='teacher'&&role!=='student')return null;
 const t=translations(ctx),body=el('div',{class:'space-y-3'});
 const panel=el('details',{class:'card space-y-3 p-4','data-academy-finance-profile':''},
  el('summary',{class:'cursor-pointer font-semibold'},t.title),body);
 async function load(){
  if(MANAGERS.includes(role)){body.replaceChildren(studentStatement(ctx,id,studentLabel||id,false));return;}
  body.replaceChildren(el('p',{role:'status'},ctx.dict.common.loading));
  try{
   const route=role==='student'?'/api/finance/me':STAFF_API+'/students/'+id+'/tuition-status';
   const result=await api.request(route,{signal:ctx.signal});
   if(ctx.signal.aborted)return;
   if(role==='teacher'){
    const copy={clear:t.clear,outstanding:t.outstanding,overdue:t.pastDue};
    body.replaceChildren(el('p',{},copy[result.balanceStatus]??ctx.dict.common.error));
   } else {
    const fmt=amounts(ctx),p=result.position;
    body.replaceChildren(totals([[t.debt,fmt(p.balanceDueMinor)],[t.overdue,fmt(p.overdueMinor)],[t.advance,fmt(p.advanceMinor)]]));
   }
  }catch{
   if(ctx.signal.aborted)return;
   const retry=button(t.retry);listen(retry,'click',load,ctx.signal);
   body.replaceChildren(el('p',{role:'alert'},ctx.dict.common.error),retry);
  }
 }
 listen(panel,'toggle',()=>{if(panel.open&&!body.childNodes.length)void load();},ctx.signal);
 return panel;
}

export async function mount(ctx){
 if(!MANAGERS.includes(ctx.session?.user?.role)||ctx.signal.aborted)return;
 const t=translations(ctx),fmt=amounts(ctx),text=copy(ctx),today=businessDate();
 const start=el('input',{type:'date',class:'input',value:today.slice(0,8)+'01',required:true});
 const end=el('input',{type:'date',class:'input',value:today,required:true});
 const submit=action(ctx,t.report,null,{type:'submit'});
 const form=el('form',{class:'fn-dates'},field(t.start,start),field(t.end,end),submit);
 const reconcile=button(t.reconcile),recon=box('stack'),summary=box('stack'),metrics=box('metrics');
 const scope=el('span',{'data-finance-report-scope':''}),net=box('net'),feedback=el('p',{role:'status',class:'fn-notice'});
 const account=box('account'),history=trends(ctx);
 const advanced=el('details',{class:'fn-panel','data-finance-advanced':''},
  el('summary',{},text('Batafsil hisobot, kassa va ish haqi','Detailed report, cash close and payroll')),
  summary,reconcile,recon,journalExport(ctx,today),agingReport(ctx),cashClose(ctx,today),academyPayroll(ctx));
 const guide=pageGuide(ctx,{key:'finance',title:text('Moliya bo‘limidan foydalanish','How to use finance'),
  steps:[text('Qarz barcha davrlardagi qoldiqni ko‘rsatadi. Hisoblar to‘lov muddati, tushum pul kelgan sana bo‘yicha ko‘rsatiladi.',
   'Debt covers all periods. Charges use the due date and collections use the date received.'),
   text('O‘quvchi ismini bosib uning hisobini oching. To‘lov uchun faqat qabul qilingan summani kiriting.',
    'Select a student name to open their account. Record only funds received.'),
   text('Qoralamani boshqa vakolatli egasi tasdiqlaydi. Hisob jurnalga yozilgach balans o‘zgaradi.',
    'A separate owner approves drafts. Balances change on posting.')],
  example:text('Tushumga avans ham kirishi mumkin. Sof foyda tan olingan daromaddan jurnal xarajatlarini ayirib hisoblanadi.',
   'Collections can include advances. Net profit is recognized revenue less journal expenses.')});
 const tabs=box('tabs'),counts={},switches={};
 const labels={debtors:text('Qarzdorlar','Debtors'),payments:t.payments,charges:el('b',{class:'fn-charge-label'},el('i',{},text('Oylik ','Monthly ')),text('hisoblar','charges')),expenses:text('Xarajatlar','Expenses')};
 const requestedView=ctx.url?.searchParams?.get('view');
 let view=Object.hasOwn(labels,requestedView)?requestedView:'debtors';
 let groups=[],reportNumber=0,range={start:start.value,end:end.value};
 let selectedController,dialogController;
 const search=el('input',{type:'search',maxlength:120,class:'input',placeholder:text('Ism yoki email','Name or email')});
 const matches=el('select',{class:'input','aria-label':t.select});
 function chooseStudent(){
  if(UUID.test(matches.value))pay(matches.value,matches.selectedOptions[0].textContent);
 }
 const open=action(ctx,t.open,chooseStudent,{disabled:true});
 listen(matches,'change',chooseStudent,ctx.signal);
 let lookupTicket=0,lookupTimer;
 const lookup=action(ctx,'',null,{type:'submit',symbol:'search','aria-label':t.find});
 const lookupForm=el('form',{class:'fn-stack','data-academy-student-search':''},
  box('lookup',field(t.find,search),lookup),box('pair',field(t.select,matches),open));
 const findStatus=el('p',{role:'status'}),paymentHost=box('stack');
 const paymentDialog=modal(ctx,text('To‘lov qabul qilish','Record payment'),text('Naqd yoki karta orqali olingan summani kiriting.',
  'Enter the amount received in cash or by card.'),box('stack',lookupForm,findStatus,paymentHost));
 function show(dialog){
  if(!dialog.isConnected)host.append(dialog);
  if(!dialog.open)dialog.showModal();
 }
 function clearAccount(){
  selectedController?.abort();account.replaceChildren();
 }
 function onAccount(id,name,path,paid){
  clearAccount();selectedController=new AbortController();
  const selected={...ctx,signal:anySignal([ctx.signal,selectedController.signal])};
  const statement=studentStatement(selected,id,name,true,refreshAccounts,path);
  account.append(action(ctx,text('Yopish','Close'),clearAccount,{symbol:'close'}),
   paid?el('details',{class:'fn-confirmed'},el('summary',{},text('Cheklar va hisobni ko‘rish','View receipts and account')),statement):statement);
  if(!paid)account.scrollIntoView?.({block:'start'});
 }
 function pay(id,name,amount){
  clearAccount();dialogController?.abort();dialogController=new AbortController();
  const selected={...ctx,signal:anySignal([ctx.signal,dialogController.signal])};
  const payment=staffPaymentForm(selected,id,async (date,value)=>{
   feedback.textContent=t.recorded+' · '+name+' · '+money(ctx,value);
   paymentHost.replaceChildren();
   if(paymentDialog.open)paymentDialog.close();
   onAccount(id,name,null,true);
   await refreshAccounts(date);
  },paymentDialog);
  if(amount)payment.node.querySelector('input[type=number]').value=String(amount);
  const link=action(ctx,text('Hisobni ochish','Open account'),()=>{
   if(paymentDialog.open)paymentDialog.close();onAccount(id,name);
  });
  const identity=person({name},amount?text('Qoldiq ','Outstanding ')+money(ctx,amount):null);
  paymentHost.replaceChildren(box('split',identity,link),payment.node);
  lookupForm.hidden=true;findStatus.textContent='';void payment.refresh();
 }
 listen(paymentDialog,'close',()=>{
  lookupTicket++;clearTimeout(lookupTimer);lookup.disabled=false;dialogController?.abort();paymentHost.replaceChildren();lookupForm.hidden=false;search.value='';matches.replaceChildren();
  open.disabled=true;findStatus.textContent='';
 },ctx.signal);
 function command(kind){show(commandDialog(ctx,kind,today,groups,(next,day,message)=>{
  clearAccount();feedback.textContent=message;view=next;void refreshAccounts(day,true);
 }));}
 const debtors=financeDebtors(ctx,onAccount,{onGroups:data=>{groups=data;},
  onPay:row=>{pay(row.studentId,row.name,row.balanceDueMinor);show(paymentDialog);},onMessage:row=>show(reminder(ctx,row))});
 const register=financeRegister(ctx,{onAccount,onExpense:()=>command('expenses')});
 function activate(reset=true){
  for(const [key,node] of Object.entries(switches))node.setAttribute('aria-pressed',String(view===key));
  debtors.hidden=view!=='debtors';void register.show(view,range,reset);
 }
 for(const [key,label] of Object.entries(labels)){
  counts[key]=el('span',{hidden:true});
  switches[key]=action(ctx,[label,counts[key]],()=>{
   if(view===key)return;view=key;clearAccount();feedback.textContent='';activate();
   if(view==='debtors')debtors.dispatchEvent(new Event('academy-load'));
  });
  tabs.append(switches[key]);
 }
 const actions=box('actions',
  action(ctx,text('Ommaviy hisob','Bulk charge'),()=>command('bulk'),{symbol:'bulk'}),
  action(ctx,text('Hisob yaratish','Create charge'),()=>command('charges'),{symbol:'bill'}),
  action(ctx,text('To‘lov qabul qilish','Record payment'),()=>{clearAccount();show(paymentDialog);search.focus();void findStudents();},{primary:true,symbol:'add','data-prism':''}));
 const dates=el('details',{class:'fn-period'},el('summary',{},icon('calendar'),scope),form);
 const host=el('div',{'data-academy-finance':''},
  box('top',BackLink({fallbackHref:'/app/management',label:ctx.dict.common.back}),el('h1',{},ctx.dict.nav.management)),
  box('heading',el('div',{},el('h2',{},text('Moliya','Finance')),dates),actions),
  feedback,account,metrics,box('book',tabs,debtors,register.node),net,
  box('tools',history.panel,advanced,guide),paymentDialog);
 ctx.root.append(managementWorkspace(ctx,host));
 async function refreshAccounts(date,reset=false){
  if(typeof date==='string'&&(date<range.start||date>range.end)){
   start.value=date.slice(0,8)+'01';end.value=date;range={start:start.value,end:date};reset=true;
  }
  await report(reset);
 }
 async function report(reset){
  if(ctx.signal.aborted)return;
  const ticket=++reportNumber;
  submit.disabled=true;summary.replaceChildren();recon.replaceChildren();net.replaceChildren();scope.textContent=text('Hisobot davri','Reporting period');
  metrics.replaceChildren(loading(ctx));
  Object.values(counts).forEach(b=>{b.hidden=true;});
  const request=api.request(STAFF_API+'/summary?'+new URLSearchParams(range),{signal:ctx.signal,fresh:true});
  activate(reset);history.refresh(range);
  if(view==='debtors'||!groups.length)debtors.dispatchEvent(new Event('academy-load'));
  try{
   const data=await request;
   if(ctx.signal.aborted||ticket!==reportNumber)return;
   scope.textContent=text('Barcha filiallar','All branches')+' · '+
    paymentDate(data.range?.start??range.start,ctx.locale,'—')+' – '+paymentDate(data.range?.end??range.end,ctx.locale,'—');
   const count=(n,uz,en)=>Number.isInteger(n)?n+' '+text(uz,en):'';
   metrics.replaceChildren(
    metric(ctx,text('Jami qarzdorlik','Total debt'),data.outstandingReceivableMinor,count(data.debtorCount,'ta qarzdor o‘quvchi','students with debt'),'debt','red'),
    metric(ctx,text('Jami tushum','Payments received'),data.collectedTotalMinor,count(data.paymentCount,'ta tasdiqlangan to‘lov','confirmed payments'),'wallet','green'),
    metric(ctx,text('Hisoblangan summa','Total charged'),data.invoicedTuitionMinor,count(data.postedCount,'ta tasdiqlangan hisob','posted charges'),'bill','blue'));
   net.replaceChildren(el('span',{},t.net),el('b',{},Number.isSafeInteger(data.collectedNetMinor)?paymentMoney(data.collectedNetMinor,ctx.locale):'—'));
   for(const [key,n] of Object.entries({debtors:data.debtorCount,payments:data.paymentRows,charges:data.chargeCount})){
    if(Number.isInteger(n)){counts[key].textContent=String(n);counts[key].hidden=false;}
   }
   summary.replaceChildren(
    el('p',{},text('Tushum va qaytarishlar tanlangan davrga tegishli. Qarz va avans esa barcha davrlardagi hozirgi qoldiq. Daromad ko‘rsatilgan xizmat uchun hisoblanadi.',
     'Collections and refunds cover the selected period. Debt and advances are current balances across all periods. Revenue represents delivered tuition services.')),
    totals([[t.total,fmt(data.collectedTotalMinor)],[t.cash,fmt(data.collectedCashMinor)],[t.bank,fmt(data.collectedBankMinor)],
     [t.provider,fmt(data.collectedProviderMinor)],[t.recognized,fmt(data.recognizedRevenueMinor)],[t.overdue,fmt(data.overdueReceivableMinor)],
     [t.advance,fmt(data.customerAdvanceMinor)],[t.refunds,fmt(data.refundsMinor)]]),
    el('p',{role:'status'},text('Yangilandi (Toshkent): ','Updated (Tashkent): ')+paymentDate(data.asOf,ctx.locale,'—')));
  }catch{
   if(!ctx.signal.aborted&&ticket===reportNumber)metrics.replaceChildren(box('empty',el('p',{role:'alert'},ctx.dict.common.error),action(ctx,t.retry,()=>report(false))));
  }finally{if(ticket===reportNumber)submit.disabled=false;}
 }
 listen(form,'submit',event=>{
  event.preventDefault();if(!form.reportValidity())return;
  if(end.value<start.value){feedback.textContent=text('Tugash sanasi boshlanishdan oldin.','End date precedes start date.');return;}
  feedback.textContent='';dates.open=false;range={start:start.value,end:end.value};void report(true);
 },ctx.signal);
 listen(reconcile,'click',async()=>{
  if(reconcile.disabled||ctx.signal.aborted)return;
  const ticket=reportNumber;reconcile.disabled=true;
  const task=beginTask(reconcile,ctx,'check');
  recon.replaceChildren(el('p',{role:'status'},ctx.dict.common.loading));
  try{
   const result=await api.request(STAFF_API+'/reconciliation?'+new URLSearchParams(range),{signal:ctx.signal,fresh:true});
   if(ctx.signal.aborted||ticket!==reportNumber)return task.reset();
   const matched=result.journal?.balanced===true&&result.summary?.ok===true;
   recon.replaceChildren(el('p',{role:'status'},matched?t.match:t.mismatch));
   if(matched)task.done();else task.fail();
  }catch{task.fail();if(!ctx.signal.aborted&&ticket===reportNumber)recon.replaceChildren(el('p',{role:'alert'},ctx.dict.common.error));}
  finally{reconcile.disabled=false;}
 },ctx.signal);
 async function findStudents(){
  const seq=++lookupTicket;
  open.disabled=lookup.disabled=true;findStatus.textContent=ctx.dict.common.loading;matches.replaceChildren();
  try{
   const result=await api.request('/api/staff/academy/lookups/student?'+new URLSearchParams({q:search.value.trim()}),{signal:ctx.signal});
   if(ctx.signal.aborted||seq!==lookupTicket)return;
   matches.replaceChildren(...result.options.map(row=>el('option',{value:row.id},row.label)));
   open.disabled=result.options.length===0;
   findStatus.textContent=result.options.length?'':text('O‘quvchi topilmadi','No students found');
  }catch{if(!ctx.signal.aborted&&seq===lookupTicket)findStatus.textContent=ctx.dict.common.error;}
  finally{if(seq===lookupTicket)lookup.disabled=false;}
 }
 listen(search,'input',()=>{
  lookupTicket++;lookup.disabled=false;open.disabled=true;matches.replaceChildren();
  clearTimeout(lookupTimer);lookupTimer=setTimeout(findStudents,250);
 },ctx.signal);
 ctx.signal.addEventListener('abort',()=>clearTimeout(lookupTimer),{once:true});
 listen(lookupForm,'submit',event=>{
  event.preventDefault();clearTimeout(lookupTimer);void findStudents();
 },ctx.signal);
 await report(true);
}

function cashClose(ctx,today){
 const t=translations(ctx),fmt=amounts(ctx);
 const date=el('input',{type:'date',class:'input',required:true,value:today,max:today});
 const cash=attrs=>el('input',{type:'number',class:'input',min:0,max:Number.MAX_SAFE_INTEGER,step:1,required:true,...attrs});
 const counted=cash({}),opening=cash({value:0});
 const note=el('input',{class:'input',maxlength:300});
 const confirm=el('input',{type:'checkbox',required:true});
 const save=button(t.closeDay,{type:'submit',class:'btn-primary'}),feedback=el('div',{'aria-live':'polite'});
 const form=el('form',{class:'space-y-3','data-academy-cash-close':''},
  el('p',{class:'text-sm'},t.cashCountPurpose),
  el('div',{class:'grid gap-3 sm:grid-cols-2'},label(t.day,date),label(t.opening,opening),
   label(t.counted,counted),label(t.notes,note)),el('label',{class:'flex gap-2'},confirm,t.closeConfirm),save,feedback);
 listen(form,'submit',async event=>{
  event.preventDefault();
  if(save.disabled||ctx.signal.aborted||!form.reportValidity())return;
  if(![opening.valueAsNumber,counted.valueAsNumber].every(Number.isSafeInteger)){
   feedback.replaceChildren(el('p',{role:'alert'},t.invalid_amount));return;
  }
  save.disabled=true;
  const task=beginTask(save,ctx);
  feedback.replaceChildren(el('p',{role:'status'},ctx.dict.common.saving));
  try{
   const result=await api.request(STAFF_API+'/days/close',{method:'POST',signal:ctx.signal,
    body:{businessDate:date.value,countedMinor:counted.valueAsNumber,openingMinor:opening.valueAsNumber,
     reason:note.value.trim()||null}});
   if(ctx.signal.aborted)return;
   confirm.checked=false;
   const x=result.close;task.done();
   feedback.replaceChildren(el('p',{role:'status'},t.closedDay),
    totals([[t.expected,fmt(x.expected_minor)],[t.counted,fmt(x.counted_minor)],[t.variance,fmt(x.variance_minor)]]));
  }catch(error){
   task.fail();
   if(!ctx.signal.aborted)feedback.replaceChildren(el('p',{role:'alert'},
    Object.hasOwn(t,error.code)?t[error.code]:ctx.dict.common.error));
  }finally{save.disabled=false;}
 },ctx.signal);
 return el('details',{class:'card space-y-3 p-4'},el('summary',{class:'cursor-pointer font-semibold'},t.closeDay),form);
}

function journalExport(ctx,today){
 const t=translations(ctx);
 const period=el('input',{type:'month',class:'input',value:today.slice(0,7),required:true});
 const address=()=>STAFF_API+'/journal.csv?'+new URLSearchParams({period:period.value});
 const link=el('a',{class:'btn-secondary',href:address(),download:true},t.journal);
 listen(period,'input',()=>{
  if(period.reportValidity())link.href=address();
  else link.removeAttribute('href');
 },ctx.signal);
 return el('div',{class:'flex flex-wrap items-end gap-3'},label(t.period,period),link);
}

function agingReport(ctx){
 const t=translations(ctx),fmt=amounts(ctx),body=el('div',{class:'space-y-3'});
 const panel=el('details',{class:'card space-y-3 p-4','data-finance-aging':''},
  el('summary',{class:'cursor-pointer font-semibold'},t.aging),body);
 async function load(){
  body.replaceChildren(el('p',{role:'status'},ctx.dict.common.loading));
  try{
   const data=await api.request(STAFF_API+'/aging',{signal:ctx.signal,fresh:true});
   if(ctx.signal.aborted)return;
   const keys={current:t.current,days1To30:'1–30',days31To60:'31–60',days61To90:'61–90',over90:'90+'};
   body.replaceChildren(el('p',{class:'text-sm'},t.agingDay+' · '+data.asOf),
    totals(Object.entries(keys).map(([key,label])=>[label,fmt(data.bucketsMinor[key])])));
  }catch{
   if(ctx.signal.aborted)return;
   const retry=button(t.retry);
   listen(retry,'click',load,ctx.signal);
   body.replaceChildren(el('p',{role:'alert'},ctx.dict.common.error),retry);
  }
 }
 listen(panel,'toggle',()=>{if(panel.open)void load();},ctx.signal);
 return panel;
}
