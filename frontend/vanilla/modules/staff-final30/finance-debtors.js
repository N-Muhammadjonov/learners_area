import {api} from '../../js/api-client.js';
import {el,listen} from '../../js/dom.js';
import {paymentMoney} from '../payments/format.js';
import {API,action,box,copy,empty,icon,loading,money,option,person,select,table} from './finance-ui.js';

/** Filter the complete student balance on the server, never a single page of rows. */
export function financeDebtors(ctx,onSelect,{onPay,onMessage,onGroups}={}){
 const t=copy(ctx),owner=ctx.session.user.role==='owner';
 const hint=owner?t('Ism yoki telefon','Name or phone'):t('Ism yoki email','Name or email');
 const q=el('input',{type:'search',class:'input',maxlength:120,placeholder:hint,'aria-label':hint});
 const group=select(),branch=select(),overdue=el('input',{type:'checkbox'});
 const all=t('Barcha guruhlar','All groups'),allBranches=t('Barcha filiallar','All branches');
 group.setAttribute('aria-label',all);branch.setAttribute('aria-label',allBranches);
 group.append(option('',all));branch.append(option('',allBranches));
 const status=el('p',{role:'status'}),rows=box('rows'),submit=action(ctx,'',null,{type:'submit',symbol:'search','aria-label':t('Qidirish','Search')});
 const prev=action(ctx,t('Oldingi','Previous'),()=>{offset=Math.max(0,offset-20);void load();});
 const next=action(ctx,t('Keyingi','Next'),()=>{offset+=20;void load();});
 const download=el('a',{class:'fn-button',hidden:true,download:true,'data-balance-packet':''},icon('download'),t('Hisoblar ZIP','Accounts ZIP'));
 const form=el('form',{class:'fn-filter'},group,box('search',submit,q));
 download.title=t('Shu sahifadagi o‘quvchilar hisoblarini yuklash','Download accounts on this page');
 const footer=box('pager',status,download,prev,next);
 const host=el('section',{class:'fn-debtors','data-finance-debtors':''},
  box('filters',form,el('details',{class:'fn-extra'},el('summary',{class:'fn-button','aria-label':t('Filtrlar','Filters')},icon('filter')),
   box('stack',branch,el('label',{class:'fn-check'},overdue,t('Muddati o‘tgan','Overdue only'))))),
  rows,footer,el('small',{class:'sr-only'},t('Joriy qoldiqlar barcha davrlarni qamrab oladi. Filtrlar o‘quvchining hozirgi guruhlariga qaraydi. ZIP faylda shu sahifadagi hisoblar bor.',
   'Current balances only, across all periods. Filters use current memberships. ZIP includes accounts on this page.')));
 let offset=0,ticket=0,timer,groups=[];
 function updateGroups(){
  const current=group.value;
  group.replaceChildren(option('',all),...groups.filter(g=>!branch.value||g.branch===branch.value).map(g=>option(g.id,g.name)));
  if([...group.options].some(o=>o.value===current))group.value=current;
 }
 function draw(row){
  const open=action(ctx,t('Hisobni ochish','Open account'),()=>onSelect(row.studentId,row.name),{class:'fn-name'});
  open.replaceChildren(person(row,row.phone));
  open.setAttribute('aria-label',t('Hisobni ochish','Open account'));
  const buttons=box('actions',
   onMessage?action(ctx,ctx.session.assistantEnabled?t('AI xabar','AI message'):t('Xabar','Message'),()=>onMessage(row),{symbol:'message','data-riwi-draft':ctx.session.assistantEnabled}):null,
   onPay?action(ctx,t('To‘lov','Pay'),()=>onPay(row),{symbol:'card'}):action(ctx,t('Hisobni ochish','Open account'),()=>onSelect(row.studentId,row.name)));
  return [onPay?open:person(row,row.phone),row.groups?.length?row.groups.map(g=>el('span',{class:'fn-badge'},g)):'—',
   money(ctx,row.chargedMinor),el('b',{class:'fn-positive'},money(ctx,row.paidMinor)),
   el('div',{},el('b',{class:'fn-negative'},money(ctx,row.balanceDueMinor)),
    el('span',{class:'sr-only'},t('Qarz: ','Outstanding: ')+paymentMoney(row.balanceDueMinor,ctx.locale)),
    row.overdueMinor?el('small',{},t('Muddati o‘tgan ','Overdue ')+money(ctx,row.overdueMinor)):null),buttons];
 }
 async function load(){
  clearTimeout(timer);
  const request=++ticket;submit.disabled=true;download.hidden=true;download.removeAttribute('href');
  footer.hidden=true;rows.replaceChildren(loading(ctx));
  try{
   const params=new URLSearchParams({q:q.value.trim(),branch:branch.value,overdueOnly:overdue.checked,offset,limit:20});
   if(group.value)params.set('groupId',group.value);
   const result=await api.request(API+'/debtors?'+params,{signal:ctx.signal,fresh:true});
   if(ctx.signal.aborted||request!==ticket)return;
   if(offset&&offset>=result.total){offset=Math.max(0,Math.ceil(result.total/20)-1)*20;return load();}
   groups=result.groups??[];onGroups?.(groups);
   const current=branch.value;
   branch.replaceChildren(option('',allBranches),...[...new Set(groups.map(g=>g.branch))].map(b=>option(b,b)));
   if(groups.some(g=>g.branch===current))branch.value=current;
   updateGroups();
   rows.replaceChildren(result.items.length?table('debts',[t('O‘quvchi','Student'),t('Guruh','Group'),t('Hisoblangan','Charged'),
    t('To‘langan','Paid'),t('Qarz','Debt'),t('Amal','Action')],result.items.map(draw)):empty(t('Qarzdorlar topilmadi','No outstanding accounts found'),'wallet'));
   if(result.items.length){
    download.href=API+'/balance-packets.zip?'+new URLSearchParams({studentIds:result.items.map(row=>row.studentId).join(',')});
    download.hidden=false;
   }
   status.textContent=t('Jami ','Total ')+result.total+t(' o‘quvchi · Barcha davrlar',' students · All periods');
   prev.hidden=next.hidden=offset===0&&!result.pagination.hasMore;
   prev.disabled=!offset;next.disabled=!result.pagination.hasMore;footer.hidden=false;
  }catch{
   if(ctx.signal.aborted||request!==ticket)return;
   rows.replaceChildren(box('empty',el('p',{role:'alert'},t('Ro‘yxat yuklanmadi','Could not load accounts')),
    action(ctx,t('Qayta urinish','Retry'),load)));
  }finally{if(request===ticket)submit.disabled=false;}
 }
 function reset(){
  const extra=host.querySelector('.fn-extra');
  extra.classList.toggle('fn-filtered',!!branch.value||overdue.checked);extra.open=false;
  offset=0;void load();
 }
 listen(form,'submit',e=>{e.preventDefault();reset();},ctx.signal);
 listen(branch,'change',()=>{group.value='';updateGroups();reset();},ctx.signal);
 for(const node of [overdue,group])listen(node,'change',reset,ctx.signal);
 listen(q,'input',()=>{clearTimeout(timer);timer=setTimeout(reset,280);},ctx.signal);
 ctx.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
 listen(host,'academy-load',load,ctx.signal);
 return host;
}
