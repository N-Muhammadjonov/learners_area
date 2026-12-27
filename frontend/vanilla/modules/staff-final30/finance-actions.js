import {beginTask} from '../shared/task-button.js';
import {api} from '../../js/api-client.js';
import {el,listen} from '../../js/dom.js';
import {API,action,box,copy,field,input,modal,money,option,select} from './finance-ui.js';

export function categories(ctx){
 const t=copy(ctx);
 return {salary:t('Ish haqi','Salary'),rent:t('Ijara','Rent'),marketing:'Marketing',
  utilities:t('Kommunal','Utilities'),other:t('Boshqa','Other'),fees:t('Komissiya','Fees')};
}

export function commandDialog(ctx,kind,today,groups,saved){
 const t=copy(ctx),bulk=kind==='bulk',expense=kind==='expenses';
 const title=bulk?t('Ommaviy hisob yaratish','Bulk charge'):expense?t('Xarajat qo‘shish','Add expense'):t('Oylik hisob yaratish','Create monthly charge');
 const hint=bulk?t('Faol shartnomalar narxi asosida qoralamalar yaratiladi. Mavjud hisoblar takrorlanmaydi.',
  'Drafts use active contract prices. Existing charges are skipped.'):expense?t('Ish haqi va provayder komissiyalari jurnalda bo‘lsa, qayta kiritmang.',
  'Payroll and provider fees already in the journal must not be entered again.'):t('Qoralama tasdiqlanib, jurnalga yozilgach qarzga qo‘shiladi.',
  'A draft affects the balance once approved and posted.');
 const date=input('date',{value:today,max:expense?today:null}),note=input('text',{required:expense,maxlength:200});
 const amount=input('number',{min:1,max:Number.MAX_SAFE_INTEGER,step:1});
 const method=select(option('bank',t('Karta / bank','Card / bank')),option('cash',t('Naqd','Cash')));
 const category=select(option('',t('Toifani tanlang','Choose a category')),...Object.entries(categories(ctx)).filter(([key])=>key!=='fees').map(([k,v])=>option(k,v)));
 category.required=true;
 const group=select(option('',t('Barcha faol shartnomalar','All active contracts')),
  ...groups.filter(g=>g.status==='active').map(g=>option(g.id,g.name+' · '+g.branch)));
 const student=select(),contract=select(),search=input('search',{required:false,maxlength:120,placeholder:t('Ism yoki email','Name or email')});
 const errors=el('p',{role:'alert'}),help=el('small',{role:'status'});
 const submit=action(ctx,bulk?t('Hisoblarni yaratish','Generate charges'):expense?t('Xarajatni saqlash','Save expense'):t('Hisob yaratish','Create charge'),null,{type:'submit',primary:true});
 const cancel=action(ctx,t('Bekor qilish','Cancel'),()=>dialog.close());
 const check=el('input',{type:'checkbox',required:true}),month=input('month',{value:today.slice(0,7),pattern:'[0-9]{4}-(0[1-9]|1[0-2])'});
 const cycle=box('duo',field(t('Oy','Month'),month),field(t('To‘lov muddati','Due date'),date));
 const price=field(t('Summa (so‘m)','Amount (UZS)'),amount);
 amount.inputMode='numeric';amount.placeholder='500 000';
 note.placeholder=expense?t('Masalan, xona ijarasi','For example, room rental'):t('Masalan, yanvar oyi','For example, January tuition');
 const fields=el('fieldset',{class:'fn-stack'},
  expense?[field(t('Toifa','Category'),category),price,box('duo',field(t('Usul','Method'),method),field(t('Sana','Date'),date))]:
  [bulk?field(t('Guruh','Group'),group):[box('duo',field(t('Qidirish','Search'),search),field(t('O‘quvchi','Student'),student)),help,
   field(t('Shartnoma','Contract'),contract),price],cycle],
  field(expense?t('Xarajat nomi','Description'):t('Izoh (ixtiyoriy)','Note (optional)'),note),
  el('label',{class:'fn-check'},check,t('Ma’lumotlarni tekshirdim','I checked these details')));
 const form=el('form',{class:'fn-stack','data-finance-entry':kind},fields,errors,box('buttons',cancel,submit));
 const dialog=modal(ctx,title,hint,form);
 listen(fields,'input',event=>{if(event.target!==check)check.checked=false;},ctx.signal);
 let ticket=0,timer,pending,contracts=[],ready=bulk||expense;
 const current=()=>contracts.find(c=>c.id===contract.value);
 function setPrice(){
  const price=current()?.monthly_amount_minor;
  amount.value=price??'';amount.required=price==null;
  amount.placeholder=price!=null?money(ctx,price):'500000';
 }
 async function loadContracts(){
  const seq=++ticket;ready=false;submit.disabled=true;errors.textContent='';amount.value='';contract.replaceChildren();
  if(!student.value){help.textContent=t('O‘quvchini tanlang','Select a student');return;}
  help.textContent=ctx.dict.common.loading;
  try{
   const data=await api.request(API+'/students/'+student.value+'/statement',{signal:ctx.signal,fresh:true});
   if(seq!==ticket||ctx.signal.aborted)return;
   contracts=(data.contracts??[]).filter(c=>!c.service_policy_id&&['approved','active'].includes(c.status));
   contract.replaceChildren(...contracts.map(c=>option(c.id,c.starts_on+' · '+money(ctx,c.monthly_amount_minor))),
    option('',t('Alohida hisob','Standalone charge')));
   help.textContent='';setPrice();ready=true;submit.disabled=false;
  }catch{if(seq===ticket)help.textContent=ctx.dict.common.error;}
 }
 async function lookup(){
  const seq=++ticket;help.textContent=ctx.dict.common.loading;
  try{
   const data=await api.request('/api/staff/academy/lookups/student?'+new URLSearchParams({q:search.value.trim()}),{signal:ctx.signal,fresh:true});
   if(seq!==ticket||ctx.signal.aborted)return;
   student.replaceChildren(option('',t('O‘quvchini tanlang','Select a student')),...data.options.map(o=>option(o.id,o.label)));
   help.textContent=data.options.length?'':t('O‘quvchi topilmadi','No students found');
  }catch{if(seq===ticket)help.textContent=ctx.dict.common.error;}
 }
 if(!ready){
  student.required=true;submit.disabled=true;
  listen(search,'input',()=>{ticket++;ready=false;submit.disabled=true;student.replaceChildren();contract.replaceChildren();amount.value='';
   clearTimeout(timer);timer=setTimeout(lookup,260);},ctx.signal);
  listen(student,'change',loadContracts,ctx.signal);listen(contract,'change',setPrice,ctx.signal);void lookup();
 }
 listen(month,'change',()=>{if(month.value)date.value=month.value+'-01';},ctx.signal);
 listen(dialog,'close',()=>{clearTimeout(timer);ticket++;dialog.remove();},ctx.signal);
 listen(form,'submit',async e=>{
  e.preventDefault();if(!ready||submit.disabled||!form.reportValidity())return;
  const fail=message=>{errors.textContent=message;};
  if(!expense&&date.value.slice(0,7)!==month.value)return fail(t('Muddat tanlangan oy ichida bo‘lsin.','The due date must be in the selected month.'));
  const value=amount.value?amount.valueAsNumber:current()?.monthly_amount_minor;
  if(!bulk&&(!Number.isSafeInteger(value)||value<1))return fail(t('Butun musbat summa kiriting.','Enter a positive whole amount.'));
  const reason=note.value.trim(),adjusted=current()&&current().monthly_amount_minor!==value;
  if(adjusted&&!reason)return fail(t('Narx o‘zgarishi sababini yozing.','Explain the price change in the note.'));
  const data=expense?{amountMinor:value,businessDate:date.value,category:category.value,method:method.value,note:reason}
   :{dueDate:date.value,note:reason||null,...bulk?{groupId:group.value||null}:{periodKey:month.value,studentUserId:student.value,
    contractId:contract.value||null,grossAmountMinor:value,adjustmentReason:adjusted?reason:null}};
  const signature=JSON.stringify(data);
  if(expense&&!reason)return fail(t('Xarajat nomini yozing.','Enter a description.'));
  if(pending?.signature!==signature)pending={signature,key:crypto.randomUUID()};
  fields.disabled=cancel.disabled=submit.disabled=true;dialog.busy(true);errors.textContent='';
  const task=beginTask(submit,ctx,expense?'save':'create');
  try{
   const result=await api.request(API+(expense?'/expenses':bulk?'/charges/bulk':'/charges'),{method:'POST',signal:ctx.signal,
    body:{...data,commandId:pending.key}});
   if(ctx.signal.aborted)return;
   task.done();await dialog.showResult();
   if(ctx.signal.aborted)return;
   dialog.close();
   saved(expense?'expenses':'charges',date.value,bulk?t('Yaratildi ','Created ')+result.created+' · '+t('Avval yaratilgan ','Skipped ')+result.skipped:
    expense?t('Xarajat yozildi','Expense recorded'):t('Hisob qoralamasi yaratildi','Charge drafted'));
  }catch(error){
   task.fail();
   const messages={charge_already_exists_for_period:t('Bu oy uchun hisob mavjud.','A charge already exists for this month.'),
    backdating_requires_owner:t('Eski sana uchun egasi kerak.','Only the owner may backdate this entry.'),
    installment_outside_contract:t('Sana shartnoma muddatidan tashqarida.','Date is outside the contract.'),
    discount_exceeds_fee:t('Chegirma summadan katta.','The discount exceeds the amount.'),
    day_closed:t('Kassa kuni yopilgan.','Cash day closed.'),period_closed:t('Moliya davri yopilgan.','Period closed.'),
    invalid_payload:t('Kiritilgan ma’lumotlarni tekshiring.','Check the entered details.')};
   fail(messages[error.code]??ctx.dict.common.error);
  }finally{fields.disabled=cancel.disabled=submit.disabled=false;dialog.busy(false);}
 },ctx.signal);
 return dialog;
}

export function reminder(ctx,row){
 const t=copy(ctx);
 const area=el('textarea',{class:'input',rows:5,'aria-label':t('Xabar matni','Message'),hidden:true});
 const status=el('small',{role:'status'},ctx.dict.common.loading);
 const enabled=ctx.session.assistantEnabled;
 const button=action(ctx,t('Nusxalash','Copy'),async()=>{
  if(button.disabled)return;
  button.disabled=true;
  const task=beginTask(button,ctx,'copy');
  try{await navigator.clipboard.writeText(area.value);task.done();status.textContent=t('Nusxalandi','Copied');}
  catch{task.fail();area.select();status.textContent=t('Belgilangan matnni nusxalang','Copy the selected text');}
  finally{button.disabled=false;}
 },{primary:true,disabled:true});
 async function draft(){
  try{
   let message;
   if(enabled){
    const result=await api.request('/api/staff/academy/assistant/proposals',{method:'POST',signal:ctx.signal,
     body:{action:'payment_reminder',studentId:row.studentId,locale:ctx.locale}});
    if(result.canExecute!==false||result.approvalRequired!==true||result.brand!=='RIWI')throw Error('invalid_draft');
    message=result.draftText;
   }else{
    const data=await api.request(API+'/students/'+row.studentId+'/statement',{signal:ctx.signal,fresh:true});
    const balance=data.position.balanceDueMinor;
    if(balance>0)message=t('Assalomu alaykum, '+row.name+'! Learners Area hisobingizdagi to‘lanmagan summa '+money(ctx,balance)+'.',
     'Hello '+row.name+', your outstanding Learners Area balance is '+money(ctx,balance)+'.');
   }
   if(ctx.signal.aborted)return;
   if(!message){status.textContent=t('Qarz qolmadi','Balance cleared');return;}
   area.hidden=false;area.value=message;button.disabled=false;status.textContent='';
  }catch{if(!ctx.signal.aborted)status.textContent=ctx.dict.common.error;}
 }
 const dialog=modal(ctx,(enabled?'RIWI · ':'')+t('To‘lov eslatmasi','Payment reminder'),t('Matnni tahrirlashingiz mumkin. Avtomatik yuborilmaydi.',
  'Review and edit the draft. It will not be sent automatically.'),box('stack',area,status,button));
 listen(dialog,'close',()=>dialog.remove(),ctx.signal);void draft();return dialog;
}
