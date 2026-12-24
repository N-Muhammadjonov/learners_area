import {seasonPanel} from '../shell/seasons.js';
/** V56 native Management front door. Current main reference:
 * src/app/app/(shell)/management/page.tsx @ b62b78f. */
import {el} from './kit.js';
import {academyToday} from './academy-today.js';
import {STATS_EN,STATS_UZ} from './statistics-strings.js';
import {ACADEMIC_EN,ACADEMIC_UZ} from './monitoring-strings.js';
import {
 IconAdmissions,IconAudit,IconChevronRight,IconContent,IconGrammar,
 IconListening,IconLive,IconPeople,IconPlay,IconReading,IconRetention,
 IconSettings,IconSpeaking,IconSupport,IconWriting
} from '../../js/generated/icons.js';

export function managementAreas(dict,role,academyEnabled=true){
 const admin=role==='admin'||role==='owner',owner=role==='owner';
 const staff=['teacher','admin','owner'].includes(role);const areas=[];
 const stats=dict.managementStats??(dict.people.name==='Ism'?STATS_UZ:STATS_EN);
 const add=(href,title,body,icon)=>areas.push({href,title,body,icon});
 const addGuardians=()=>add('/app/management/guardians',dict.people.name==='Ism'?'Ota-onalar':'Guardians',
   dict.people.name==='Ism'?'Talaba–ota-ona bog‘lanishlari va qo‘lda yuboriladigan xabarlar.':'Student–guardian links and manually sent messages.',IconPeople);
 if(admin&&academyEnabled){
  if(owner)add('/app/management/capacity',dict.people.name==='Ism'?'Sig‘im va daromad tahlili':'Capacity and revenue explorer',
      dict.people.name==='Ism'?'Guruh sig‘imi, bo‘sh vaqt va kutiladigan tushumni hisoblang.':'Model group seats, timetable and forecast collections.',IconAudit);
  if(owner)add('/app/management/directory-files',dict.people.name==='Ism'?'Katalog fayllari':'Directory files',
      dict.people.name==='Ism'?'O‘quvchi va o‘qituvchi fayllarini tekshirish, import va eksport qilish.':'Review, import and export student and teacher spreadsheets.',IconPeople);
  add('/app/management/leads',dict.people.name==='Ism'?'Qabul jarayoni':'Admissions pipeline',
      dict.people.name==='Ism'?'Nomzodlar, sinov darslari va guruhga yozilish.':'Leads, trial lessons and enrollment.',IconPeople);
  add('/app/management/finance',dict.people.name==='Ism'?'Akademiya moliyasi':'Academy finance',
      dict.people.name==='Ism'?'To‘lovlar, qarzlar va ichki tasdiqnomalar.':'Payments, balances and payment acknowledgments.',IconAudit);
 }
 if(admin){
  if(owner)add('/app/admin/statistics',dict.nav.statistics??stats.title,stats.scope,IconAudit);
  add('/app/admin/people',dict.nav.adminUsers,dict.management.peopleBody,IconPeople);
  addGuardians();
  add('/app/admin/admissions',dict.admission.title,dict.management.admissionsBody,IconAdmissions);
  add('/app/admin/roster',dict.reporter.roster.title,dict.reporter.roster.body,IconPeople);
 }
 if(role==='teacher'||owner){
  const academic=dict.people.name==='Ism'?ACADEMIC_UZ:ACADEMIC_EN;
  add('/app/teacher/students',dict.nav.people,dict.management.studentsBody,IconPeople);
  if(role==='teacher')addGuardians();
  add('/app/teacher/homework',academic.homework,academic.homeworkBody,IconWriting);
 }
 if(staff){
  add('/app/management?view=mocks',dict.people.name==='Ism'?'Mock testlar':'Mock Tests',dict.people.name==='Ism'?'Mock testlarni yaratish va o‘quvchilarga nashr qilish.':'Create mock tests and publish them for students.',IconAudit);
 }
 if(staff&&academyEnabled){
  add('/app/management/rescue',dict.people.name==='Ism'?'O‘quvchiga yordam':'Learner support',
      dict.people.name==='Ism'?'Davomat, topshiriq va mashq natijalarini ko‘rib chiqing.':'Review attendance, assignment and practice signals.',IconPeople);
  add('/app/management/groups',dict.people.name==='Ism'?'Akademiya guruhlari':'Academy groups',
      dict.people.name==='Ism'?'Guruhlar va o‘quvchilar ro‘yxati.':'Groups and student rosters.',IconPeople);
 }
 if(staff){
  add('/app/management/study-plans',
      dict.people.name==='Ism'?'O‘quv rejasi natijalari':'Study plan progress',
      dict.people.name==='Ism'?'7/30 kunlik rejalardagi mashqlar va o‘quvchi progressini ko‘rish.':'View daily tasks and verified progress on 7/30-day plans.',
      IconPeople);
  add('/app/teacher/live-classes',dict.liveClasses.manageTitle,dict.management.liveBody,IconLive);
  add('/app/teacher/speaking',dict.speaking.manageTitle,dict.management.speakingBody,IconSpeaking);
 }
 if(staff&&!admin){
  add('/app/admin/video-lessons',dict.videoLessonAdmin.title,dict.management.videoBody,IconPlay);
  add('/app/admin/materials',dict.admin.materialsTitle,dict.management.materialsBody,IconContent);
 }
 if(admin){
  add('/app/admin/reading',dict.admin.readingTitle,dict.management.readingBody,IconReading);
  add('/app/admin/listening',dict.admin.listeningTitle,dict.management.listeningBody,IconListening);
  add('/app/admin/grammar',dict.admin.grammarTitle,dict.management.grammarBody,IconGrammar);
  add('/app/admin/writing',dict.admin.writingAdmin.title,dict.management.writingBody,IconWriting);
  add('/app/admin/video-lessons',dict.videoLessonAdmin.title,dict.management.videoBody,IconPlay);
  add('/app/admin/materials',dict.admin.materialsTitle,dict.management.materialsBody,IconContent);
  add('/app/admin/content',dict.nav.contentLibrary,dict.management.contentBody,IconContent);
 }
 add('/app/reports',dict.reporter.title,dict.reporter.managementBody,IconAudit);
 add('/app/support',dict.people.name==='Ism'?'Yordam / Muammo':'Support / Feedback',
   dict.people.name==='Ism'?'Muammo, taklif va rag‘batlantirish xabarlarini yuborish va ko‘rib chiqish.':'Send and review problem reports, suggestions and encouragement.',IconSupport);

 if(owner){
  add('/app/management?view=coins',dict.people.name==='Ism'?'Sovg‘alar va xaridlar':'Gifts and purchases',dict.people.name==='Ism'?'Sovg‘alar, xarid cheklari va buyurtmalar.':'Manage gifts, receipts and orders.',IconSettings);
  add('/app/owner',dict.owner.title,dict.management.ownerBody,IconSettings);
  add('/app/owner/integrations',dict.owner.integrations,dict.management.integrationsBody,IconSettings);
  add('/app/owner/retention',dict.owner.retention,dict.management.retentionBody,IconRetention);
  add('/app/owner/audit',dict.owner.audit,dict.management.auditBody,IconAudit);
 }
 return areas;
}
export async function mount(ctx){
 const {root,signal,session,dict,navigate,url}=ctx;
 const role=session?.user?.role;
 if(!['teacher','admin','owner'].includes(role)){void navigate('/app',{replace:true});return;}
 const view=url?.searchParams?.get('view');
 if(view==='coins'){
  if(role!=='owner'){void navigate('/app/management',{replace:true});return;}
  const [{showCoinFeature},{loadStyles}]=await Promise.all([
   import('../study-plan/coin-market.js'),import('../study-plan/view.js')]);
  if(signal?.aborted)return;
  loadStyles();
  const host=el('section',{'data-management-coin-gifts':'',class:'mx-auto flex w-full max-w-6xl flex-col gap-4'});
  const back=el('a',{href:'/app/management',class:'btn-secondary self-start'},dict.common.back);
  const panel=el('div',{class:'coin-market-panel'});
  host.append(back,panel);root.append(host);
  await showCoinFeature(ctx,'manage',panel);
  return;
 }

 if(['mocks','mock-create','mock-grading'].includes(view)){
  if(!['teacher','owner'].includes(role)&&(role!=='admin'||view==='mock-grading')){void navigate('/app/management',{replace:true});return;}
  const entry=view==='mocks'?await import('./mock-management.js'):
    view==='mock-create'?await import('./mock-create.js'):await import('./mock-grading.js');
  if(signal?.aborted)return;
  await (view==='mock-grading'?entry.mockGradingMount:view==='mock-create'?entry.mockCreateMount:entry.mount)(ctx);
  return;
 }
 const link=(href,classes,...children)=>el('a',{href,class:classes},...children);
 const areas=managementAreas(dict,role,session.academyEnabled);
 const cards=areas.map(({href,title,body,icon})=>{
  const a=link(href,'panel group flex min-h-[150px] flex-col gap-3 transition-colors hover:border-gold/45 hover:bg-paper-sunken',
   el('span',{'aria-hidden':'true',class:'flex h-11 w-11 items-center justify-center rounded-xl border border-ink-100 bg-paper-sunken text-[22px] text-gold'},icon({})),
   el('span',{class:'card-title'},title),el('span',{class:'body-text flex-1 text-[0.9375rem]'},body),
   el('span',{class:'inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-ink-500 group-hover:text-ink-900'},IconChevronRight({className:'text-[16px]'})));
  a.setAttribute('data-management-area',href);return a;
 });
 const host=el('div',{class:'flex flex-col gap-8','data-management-hub':''},
  areas.length?el('div',{class:'grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3'},cards):el('p',{},dict.management.emptyForRole));
 if(role==='owner')host.prepend(seasonPanel(ctx));
 if(session.academyEnabled===true)host.prepend(await academyToday(ctx));
 if(signal?.aborted)return;
 root.append(host);
 signal?.addEventListener('abort',()=>host.remove(),{once:true});
}
