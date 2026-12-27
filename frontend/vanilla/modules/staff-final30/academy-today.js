import {beginTask} from '../shared/task-button.js';
import {api} from '../../js/api-client.js';
import {el,listen} from '../../js/dom.js';
import {trends} from './finance-trends.js';
import {icon} from './finance-ui.js';
import {IconChevronRight,IconPeople,IconLive,IconAssignments,IconAdmissions,IconSparkles} from '../../js/generated/icons.js';
import {paymentDate} from '../payments/format.js';
import {pageGuide} from '../shared/page-guide.js';
import {academyAiPanel} from '../shared/academy-ai.js';

/** Each operational queue links directly to the workspace that handles it. */
export async function academyToday(ctx){
 const uz=ctx.locale==='uz',t=(a,b)=>uz?a:b,teacher=ctx.session.user.role==='teacher';
 const body=el('div',{class:'mw-day'}),status=el('p',{role:'status',class:'mw-status'});
 const refresh=el('button',{type:'button',class:'mw-refresh'},icon('reload'),t('Yangilash','Refresh'));
 const title=el('div',{class:'mw-heading',role:'heading','aria-level':'1'},teacher?t('Darslarim','My classes'):t('Markaz holati','Centre overview'));
 const host=el('section',{'data-academy-today':''},el('div',{class:'mw-title'},title,refresh),status,body);
 const chart=teacher?null:trends(ctx,true);
 const ai=academyAiPanel(ctx,{endpoint:'/api/staff/academy/assistant/proposals'});
 if(ai)ai.querySelector('summary').replaceChildren(IconSparkles({}),el('span',{},el('b',{},t('RIWI yordamchisi','RIWI assistant')),
   el('small',{},teacher?t('Dars va davomatni ko‘rib chiqing','Review lessons and attendance'):
    t('Qarzdorlik, qabul va davomat bo‘yicha tavsiyalar','Guidance on balances, admissions and attendance'))),
   el('strong',{'data-prism':''},t('Tahlil qilish','Review')));
 let classesOffset=0,followupsOffset=0,attendanceOffset=0;
 function queue(id,title,href,data,changePage){
  const {items=[],count,pagination}=data;
  const [symbol,caption]={
   'today-classes':[IconLive,t('Dars jadvali','Class schedule')],
   'today-attendance':[IconAssignments,t('Belgilanmagan darslar','Classes to mark')],
   'today-followups':[IconAdmissions,t('Bog‘lanish kerak','Follow up')],
   'today-balances':[()=>icon('wallet'),t('Moliya','Finance')],
   'today-parents':[IconPeople,t('Oila bilan aloqa','Contact families')],
  }[id];
  const link=el('a',{href,class:'mw-destination','data-today-destination':''},
   el('span',{class:'mw-queue-name'},title,el('i',{},symbol({}))),el('strong',{},Number.isInteger(count)?String(count):'—'),
   el('small',{},caption,IconChevronRight({})));
  const previous=pagination?.offset>0?el('button',{type:'button',class:'btn-secondary'},t('Oldingi','Previous')):null;
  const next=pagination?.hasMore?el('button',{type:'button',class:'btn-secondary'},t('Keyingi','Next')):null;
  if(previous)previous.addEventListener('click',()=>changePage(Math.max(0,pagination.offset-pagination.limit)));
  if(next)next.addEventListener('click',()=>changePage(pagination.offset+pagination.limit));
  return el('section',{id,class:'mw-queue'},link,
   items.length?el('ul',{class:'mw-events'},items.map(row=>el('li',{},el('a',{href:row.href,class:'underline font-semibold'},row.name),
    el('p',{class:'text-sm'},row.startsAt?paymentDate(row.startsAt,ctx.locale,'—')+' · '+row.branch:paymentDate(row.dueAt,ctx.locale,'—')),
    row.unmarked===undefined?null:el('p',{class:'text-sm'},t('Belgilanmagan: ','Unmarked: ')+row.unmarked+
     (row.canMark===false?t(' · Xodim tuzatishi kerak',' · Staff correction required'):''))))):null,
   previous||next?el('div',{class:'flex gap-2 pb-2'},previous,next):null);
 }
 async function load(focusIndex,manual=false){
  if(refresh.disabled)return;refresh.disabled=true;status.textContent=ctx.dict.common.loading;
  const task=manual?beginTask(refresh,ctx,'refresh'):null;
  try{
   const query=new URLSearchParams({classesOffset,followupsOffset,attendanceOffset});
   const data=await api.request('/api/staff/academy/today?'+query,{signal:ctx.signal,fresh:true,timeoutMs:8000});if(ctx.signal.aborted)return;
   const lists=[queue('today-classes',t('Bugungi darslar','Today’s classes'),'/app/management/groups',data.classes,
    offset=>{if(refresh.disabled)return;classesOffset=offset;void load(0);})];
   if(data.attendance)lists.push(queue('today-attendance',t('Davomat · 7 kun','Attendance · last 7 days'),
    '/app/management/groups?view=attendance',data.attendance,
    offset=>{if(refresh.disabled)return;attendanceOffset=offset;void load(1);}));
   if(data.followUps)lists.push(queue('today-followups',t('Nomzodlar','Leads to contact'),
    '/app/management/leads',data.followUps,
    offset=>{if(refresh.disabled)return;followupsOffset=offset;void load(2);}));
   if(data.balances)lists.push(queue('today-balances',t('Qarzdorlar','Outstanding accounts'),data.balances.href,data.balances));
   if(data.parents)lists.push(queue('today-parents',t('Ota-ona bog‘lanishlari','Parent links'),data.parents.href,data.parents));
   const guide=pageGuide(ctx,{key:'today-'+ctx.session.user.role,title:t('Qayerdan boshlayman?','Where do I start?'),
    steps:teacher?[t('Bugungi darslar ro‘yxatidan tegishli guruhga o‘ting.','Open today’s class list and choose the group.'),
      t('O‘tilgan dars uchun davomatni to‘liq belgilang.','Complete attendance for the held class.'),
      t('Ota-onaga xabar yozishda oluvchilarni tekshiring va yuborishni alohida tasdiqlang.','Review parent recipients and explicitly confirm sending.')]:
      [t('Dars yoki qabul navbatini ochib, navbatdagi amalni tanlang.','Open the class or admission queue and select the next action.'),
       t('To‘lanmagan hisoblar ro‘yxatida o‘quvchini tanlab, qarzi va to‘lovlarini ko‘ring.','Choose a student in outstanding accounts to review debt and payments.'),
       t('Faqat olingan pulni yozing. Chegirma va qaytarishlar alohida tasdiqlanadi.','Record only received funds. Credits and refunds require separate approval.')],
    example:t('Miqdorlar oxirgi yangilanish vaqtidagi holatni ko‘rsatadi.',
      'Counts reflect the displayed refresh time.')});
   const metrics=el('div',{class:'mw-queues'},lists);
   body.replaceChildren(metrics,...(ai?[ai]:[]));
   if(chart&&data.date){
    chart.refresh({start:data.date.slice(0,8)+'01',end:data.date});
    body.append(chart.panel);
   }
   body.append(guide);
   if(focusIndex!==undefined)lists[focusIndex]?.querySelector('a')?.focus();
   task?.done();
   status.textContent=t('Yangilandi: ','Updated: ')+paymentDate(data.observedAt,ctx.locale,'—');
  }catch{task?.fail();if(!ctx.signal.aborted)status.textContent=t('Ma’lumot yuklanmadi. Yangilashni bosing.','Could not load priorities. Select Refresh.');}
  finally{refresh.disabled=false;}
 }
 listen(refresh,'click',()=>void load(undefined,true),ctx.signal);await load();return host;
}
