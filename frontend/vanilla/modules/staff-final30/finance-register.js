import {api} from '../../js/api-client.js';
import {el,listen} from '../../js/dom.js';
import {paymentDate} from '../payments/format.js';
import {categories} from './finance-actions.js';
import {API,action,box,copy,empty,icon,loading,metric,money,person,table} from './finance-ui.js';

export function financeRegister(ctx,{onAccount,onExpense}){
 const t=copy(ctx),date=value=>paymentDate(value,ctx.locale,'—');
 const node=box('register'),names=categories(ctx);
 const state={confirmed:t('Tasdiqlangan','Confirmed'),partially_refunded:t('Qisman qaytarilgan','Partially refunded'),
  refunded:t('Qaytarilgan','Refunded'),pending_provider:t('Kutilmoqda','Pending'),initiated:t('Boshlangan','Initiated'),
  draft:t('Qoralama','Draft'),approved:t('Tasdiqlangan','Approved'),posted:t('Jurnalda','Posted'),credited:t('Kamaytirilgan','Credited'),
  reversed:t('Bekor qilingan','Reversed'),cancelled:t('Bekor qilingan','Cancelled'),expired:t('Muddati tugagan','Expired'),rejected:t('Rad etilgan','Rejected')};
 const methods={bank:t('Karta / bank','Card / bank'),cash:t('Naqd','Cash'),provider:t('Provayder','Provider')};
 const status=row=>el('span',{class:'fn-badge '+(['confirmed','approved','posted'].includes(row.status)?'fn-ok':'')},state[row.status]??row.status);
 const open=(row,refund=false)=>action(ctx,refund?t('Qaytarish','Refund'):t('Hisobni ochish','Open account'),
  ()=>onAccount(row.studentId,row.name,refund?'/payments/'+row.id+'/refund':null));
 const who=row=>person(row,row.groups?.join(' · '));
 let ticket=0,category='',offset=0,view,range;
 function costs(data){
  const value=data.profitMinor;
  const margin=data.revenueMinor>0?' ('+Math.round(value/data.revenueMinor*100)+'%)':'';
  const filter=(k,title)=>action(ctx,title,()=>{category=k;offset=0;void load();},{'aria-pressed':String(k===category)});
  node.append(box('metrics',
   metric(ctx,t('Tan olingan daromad','Recognized revenue'),data.revenueMinor,null,'up','blue'),
   metric(ctx,t('Jami xarajatlar','Total expenses'),data.expenseMinor,null,'down','red'),
   metric(ctx,t('Sof foyda','Net profit')+margin,value,null,'wallet',value<0?'red':'green')),
   box('expense-tools',box('chips',filter('',t('Barchasi','All')),
    Object.entries(data.categories).map(([k,n])=>filter(k,(names[k]??k)+' · '+money(ctx,n)))),
    action(ctx,t('Xarajat qo‘shish','Add expense'),onExpense,{primary:true,symbol:'add'})));
  if(data.items.length)node.append(table('costs',[t('Toifa','Category'),t('Izoh','Note'),t('Summa','Amount'),t('Sana','Date')],
   data.items.map(r=>[el('b',{},names[r.category]??r.category),r.note||'—',el('b',{class:'fn-negative'},money(ctx,r.amountMinor)),date(r.date)])));
 }
 async function load(){
  const seq=++ticket;
  node.replaceChildren(loading(ctx));
  try{
   const data=await api.request(API+'/register?'+new URLSearchParams({...range,view,category,offset,limit:20}),{signal:ctx.signal,fresh:true});
   if(ctx.signal.aborted||ticket!==seq)return;
   if(offset&&offset>=data.total){offset=Math.max(0,Math.ceil(data.total/20)-1)*20;return load();}
   node.replaceChildren();
   const first=t('O‘quvchi / Guruh','Student / Group'),amount=t('Summa','Amount'),last=t('Amal','Action'),label=t('Holat','Status');
   if(view==='expenses')costs(data);
   else if(data.items.length&&view==='payments')node.append(table('payments',
    [first,amount,t('Usul','Method'),label,t('Sana','Date'),last],
    data.items.map(r=>[who(r),el('div',{},el('b',{},money(ctx,r.amountMinor)),el('small',{},r.receipt??'')),
     box('method',icon(r.method==='cash'?'wallet':'card'),methods[r.method]??r.method),status(r),date(r.date),
     open(r,['cash','bank'].includes(r.method)&&['confirmed','partially_refunded'].includes(r.status))])));
   else if(data.items.length)node.append(table('charges',[first,t('Oy','Month'),amount,label,t('Muddat','Due date'),last],
    data.items.map(r=>[who(r),el('span',{class:'fn-badge'},r.period),el('div',{},el('b',{},money(ctx,r.amountMinor)),el('small',{},r.note??'')),
     status(r),el('div',{},date(r.dueDate),el('small',{},t('Yaratilgan ','Created ')+date(r.date))),open(r)])));
   if(!data.items.length)node.append(empty(t('Bu davrda yozuv yo‘q','No records in this period'),view==='expenses'?'down':'bill'));
   if(data.total>20)node.append(box('pager',el('span',{},(offset+1)+'–'+(offset+data.items.length)+' / '+data.total),
    action(ctx,t('Oldingi','Previous'),()=>{offset-=20;void load();},{disabled:!offset}),
    action(ctx,t('Keyingi','Next'),()=>{offset+=20;void load();},{disabled:offset+data.items.length>=data.total})));
  }catch{
   if(ctx.signal.aborted||seq!==ticket)return;
   node.replaceChildren(box('empty',el('p',{role:'alert'},ctx.dict.common.error),action(ctx,t('Qayta urinish','Retry'),load)));
  }
 }
 return {node,show(next,dates,reset=true){
  ticket++;node.hidden=next==='debtors';
  if(reset||view!==next){category='';offset=0;}
  view=next;range=dates;
  if(!node.hidden)return load();
 }};
}
