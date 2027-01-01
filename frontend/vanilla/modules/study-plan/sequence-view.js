import {readingGoal} from './reading-goal.js';
import {actionLabel} from '../../js/components/action-label.js';
/** UI projections for the server-owned 7- or 30-day sequential plan.
 * The calendar never unlocks activities or invents completion in the browser.
 */
import {h} from '../../js/native.js';
import {api} from '../../js/api-client.js';
import {grammarPracticeHref} from '../grammar/practice-route.js';
import {words} from '../writing/shared.js';

export const SEQUENCE_API = '/api/study-plan/monthly/sequence';
export async function loadSequence(signal) {
  const snapshot = await api.request(SEQUENCE_API, {signal, fresh:true});
  if (snapshot?.needsSync !== true || signal?.aborted) return snapshot;
  return api.request(SEQUENCE_API+'/sync', {method:'POST', signal});
}

export const ASSIGNMENTS_PATH = '/app/assignments#study-plan-30';
const TOTAL_DAYS = 30;
const DURATIONS = [7, TOTAL_DAYS];
const DAILY_MINUTES = 120;
const OWNER_MINUTES = 300;
const validBudget = n => Number.isInteger(n) && n >= 5 && n <= 600;
const ALLOWED_DAILY_MINUTES = [DAILY_MINUTES,180,OWNER_MINUTES,390,420];
const KINDS = ['grammar','reading','listening','writing','speaking','vocabulary'];
const EXTRA_KINDS = ['retention','article','video'];
const KIND_LABELS = {
  grammar:['Grammatika','Grammar'],reading:['O‘qish','Reading'],
  listening:['Tinglash','Listening'],writing:['Yozish','Writing'],
  speaking:['Gapirish','Speaking'],vocabulary:['Lug‘at','Vocabulary'],
  retention:['Matnni eslab yozish','Retention'],
  article:['Maqola','Article'],video:['TED video','TED video'],
};
function extendedDayKinds(tasks) {
  const kinds=tasks.map(task=>task.kind);
  return kinds.length>=7&&kinds.length<=8&&
    KINDS.every((kind,index)=>kinds[index]===kind)&&
    kinds[6]==='retention'&&
    (kinds.length===7||['article','video'].includes(kinds[7]));
}
const STATES = ['ready','locked','completed'];
const WRITING_EXERCISES = {
  typing:['Typing','Typing'],
  sentences:['Artikllar — 5 ta gap','Articles — five sentences'],
  note:['Fikrni asoslash','Develop an argument'],
  draft:['Yozma mashq','Writing exercise'],
  assignment:['IELTS Writing','IELTS Writing'],
  'language-stealing':['Language Stealing','Language Stealing'],
};
const WRITING_ANSWERS = new Set(['sentences','note','draft']);
const DAY_STATES = ['active','locked','completed'];
const text = (ctx, uz, en) => ctx.locale === 'uz' ? uz : en;

function stylesheet() {
  if (document.querySelector('link[data-study-sequence-css]')) return;
  document.head.append(h('link', {
    rel:'stylesheet', href:'/modules/study-plan/sequence.css',
    'data-study-sequence-css':'',
  }));
}

function dateLabel(ctx, date) {
  const parsed = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(ctx.locale === 'uz' ? 'uz-UZ' : 'en-US', {
    day:'numeric', month:'short', timeZone:'UTC',
  }).format(parsed);
}

function validRoute(href) {
  return typeof href === 'string' && /^\/app(?:\/|\?|$)/.test(href) &&
    !/[\\\u0000-\u001f]/.test(href) && !href.startsWith('//');
}

/** Narrow contract: a malformed response cannot expose a locked task as a link. */
export function validateSequence(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('invalid_plan');
  if (value.state === 'level_required') return value;
  if (value.state === 'available') {
    if (value.totalDays !== TOTAL_DAYS || !validBudget(value.dailyMinutes) ||
        typeof value.level !== 'string') throw Error('invalid_plan');
    return value;
  }
  if (!['active','completed'].includes(value.state) ||
      !DURATIONS.includes(value.totalDays) || !Number.isInteger(value.currentDay) ||
      value.currentDay < 1 || value.currentDay > value.totalDays ||
      !Number.isInteger(value.completedDays) || value.completedDays < 0 ||
      value.completedDays > value.totalDays || !Array.isArray(value.days) ||
      value.days.length !== value.totalDays) throw Error('invalid_plan');
  if(value.sundayProgramme){
    const sunday=value.sundayProgramme;
    if(sunday.separateFromMainCycle!==true||sunday.minutes!==420||
       typeof sunday.active!=='boolean'||!Array.isArray(sunday.tasks)||
       sunday.tasks.length!==7||sunday.tasks.reduce((total,t)=>total+t.minutes,0)!==420||
       !sunday.tasks.every(t=>typeof t.title==='string'&&t.title.trim()&&
         Number.isInteger(t.minutes)&&t.minutes>0&&t.minutes<=90&&validRoute(t.href)))
      throw Error('invalid_sunday_programme');
  }
  for (const [index, day] of value.days.entries()) {
    const fitted=day?.budget!==undefined;
    if (fitted && (!validBudget(day.budget) || day.minutes!==day.budget))
      throw Error('invalid_workload');
    const flexible=fitted && !value.sundayProgramme && !day.retention;
    if (!day || day.day !== index + 1 || !DAY_STATES.includes(day.status) ||
        typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
        !Array.isArray(day.tasks) ||
        !(fitted || ALLOWED_DAILY_MINUTES.includes(day.minutes) ||
          (day.minutes===130 && day.tasks.length===7 && day.tasks[6]?.kind==='retention' &&
            day.tasks[6].minutes===10 && day.tasks.slice(0,6).some(task=>task?.status==='completed'))) ||
        !(flexible ? day.tasks.length>0 && day.tasks.length<=7 :
          day.tasks.length === KINDS.length || extendedDayKinds(day.tasks))) throw Error('invalid_day');
    let total = 0;
    for (const [slot, task] of day.tasks.entries()) {
      if (!task || (flexible ?
          !Number.isInteger(task.slot) || task.slot<0 || task.slot>6 ||
            (slot>0 && task.slot<=day.tasks[slot-1].slot) ||
            task.kind!==(KINDS[task.slot]??'retention') || task.minutes<5 :
          task.slot !== slot || (slot < KINDS.length ? task.kind !== KINDS[slot] :
            !EXTRA_KINDS.includes(task.kind))) ||
          typeof task.title !== 'string' || !task.title.trim() ||
          !STATES.includes(task.status) || !Number.isInteger(task.minutes) ||
          task.minutes <= 0 || task.minutes > 90) throw Error('invalid_task');
      if (task.exercises !== undefined) {
        if (task.kind !== 'writing' || !Array.isArray(task.exercises) || !task.exercises.length ||
            new Set(task.exercises.map(item=>item?.id)).size !== task.exercises.length ||
            !task.exercises.every(item=>item && Object.hasOwn(WRITING_EXERCISES,item.id) &&
              STATES.includes(item.status) &&
              (item.id === 'language-stealing' ? item.minutes === undefined :
                Number.isInteger(item.minutes) && item.minutes > 0 && item.minutes <= task.minutes) &&
              (item.minWords === undefined && item.maxWords === undefined ||
                WRITING_ANSWERS.has(item.id) && Number.isInteger(item.minWords) &&
                Number.isInteger(item.maxWords) && item.minWords > 0 && item.maxWords >= item.minWords) &&
              (item.status === 'ready' ? day.status === 'active' && day.day === value.currentDay &&
                (WRITING_ANSWERS.has(item.id) ? item.href == null : validRoute(item.href)) :
                item.href == null))) throw Error('invalid_writing_exercises');
      }
      total += task.minutes;
      if (task.status === 'ready') {
        if (day.status !== 'active' || day.day !== value.currentDay ||
            !validRoute(task.href)) throw Error('invalid_unlocked_task');
        if (task.kind==='retention' &&
            !/^\/app\/reading\/retention\?level=(A2|B1|B2|C1)$/.test(task.href) &&
            !((flexible || (day.minutes<=130 && task.minutes===10 && day.tasks.length===7)) &&
              task.href==='/app/reading/retention?level=C2'))
          throw Error('invalid_retention_route');
        if (task.kind==='article' &&
            !/^\/app\/reading\/articles\/[a-z0-9-]+$/.test(task.href))
          throw Error('invalid_article_route');
        if (task.kind==='video' &&
            !/^\/app\/video-lessons\/[0-9a-f-]{36}$/.test(task.href))
          throw Error('invalid_video_route');
      } else if (task.href != null) throw Error('locked_route_exposed');
    }
    if (total !== day.minutes || (day.status === 'locked' &&
        day.tasks.some(task => task.status === 'ready'))) throw Error('invalid_workload');
    if (day.retention) {
      const rt=day.retention;
      if (rt.requiredReviews!==10 || !Array.isArray(rt.reviewDays) ||
          !rt.reviewDays.every(v=>[1,3,7,16].includes(v)) ||
          !Array.isArray(rt.previousTopics) ||
          !rt.previousTopics.every(topic=>typeof topic==='string') ||
          rt.status!==day.tasks[5].status ||
          (rt.href!=null && (day.status!=='active' ||
            rt.href!=='/app/vocabulary?tab=revision')) ||
          (rt.gamesHref!=null && (day.status!=='active' ||
            rt.gamesHref!=='/app/vocabulary/games')))
        throw Error('invalid_retention');
    }
  }
  return value;
}

function metric(label, value) {
  return h('div', {class:'sequence-metric'},
    h('strong', {}, value),
    h('span', {}, label));
}

function durationPicker(ctx, selected, onChoose, minimum = 1, disabled = false) {
  return h('div', {class:'sequence-duration-picker', role:'group',
    'aria-label':text(ctx,'Reja davomiyligi','Plan duration')},
    DURATIONS.map(days=>h('button', {type:'button',
      class:'btn-secondary sequence-duration-choice',
      'data-plan-duration':days, 'aria-pressed':String(selected===days),
      disabled:disabled || days<minimum, onClick:()=>onChoose(days)},
    text(ctx,days+' kun',days+' days'))));
}

function errorNotice(ctx, onRetry, message) {
  return h('div', {class:'sequence-notice', role:'alert'},
    h('p', {}, message ?? text(ctx,
      'Rejani yuklashda xato. Qayta urinib ko‘ring.',
      'Could not load the plan. Please retry.')),
    h('button', {type:'button', class:'btn-secondary', onClick:onRetry},
      text(ctx, 'Qayta urinish', 'Retry')));
}

function statusLabel(ctx, status) {
  return ({
    completed:text(ctx,'Bajarilgan','Completed'),
    ready:text(ctx,'Boshlash','Start'),
    locked:text(ctx,'Qulflangan','Locked'),
  })[status];
}

function vocabularySrs(ctx, day) {
  const review=day.retention;
  if (!review) return null;
  const uz=ctx.locale==='uz';
  const topic=review.previousTopics.length
    ?(uz?'Oldingi mavzular: ':'Earlier packs: ')+review.previousTopics.join(' · ')
    :(uz?'Bugungi mavzudan boshlang.':'Start with today’s pack.');
  return h('div',{class:'sequence-srs-inline','data-sequence-srs':day.day},
    h('strong',{},uz?'Vocabulary SRS — 10 ta tekshirilgan eslash':'Vocabulary SRS — 10 verified recalls'),
    h('span',{class:'sequence-subtitle'},topic),
    h('span',{class:'sequence-subtitle'},(uz?'Takrorlash: ':'Spaced recall: ')+
      (review.reviewDays.length?review.reviewDays.map(n=>'D+'+n).join(' · '):
        (uz?'bugungi so‘zlar':'today’s words'))),
    h('span',{class:'sequence-subtitle'},uz
      ?'SRS yoki 10 ta turli so‘z bo‘yicha tekshirilgan o‘yin javobi. Vaqt Vocabulary ichida.'
      :'SRS or 10 distinct verified game answers. Time is included in Vocabulary.'),
    review.href?h('a',{class:'btn-secondary',href:review.href,
      'data-sequence-retention-open':''},uz?'SRS ochish':'Open SRS'):null,
    review.gamesHref?h('a',{class:'btn-secondary',href:review.gamesHref,
      'data-sequence-retention-games':''},uz?'So‘z o‘yinlari':'Vocabulary games'):null);
}

function writingExerciseList(ctx, day, task, saveWritingAnswer, drafts) {
  return h('ul',{class:'sequence-writing-exercises','aria-label':text(ctx,'Yozma mashqlar','Writing exercises')},
    task.exercises.map(item=>{
      const courseLesson=item.id==='assignment'&&(item.book||item.href?.startsWith('/app/grammar'));
      const topic=ctx.locale==='uz' && item.instructionUz ? item.instructionUz : item.instruction;
      const label=courseLesson?(item.book?topic:'Grammar for Writing'):text(ctx,...WRITING_EXERCISES[item.id]);
      const duration=[
        item.book ? 'Grammar for Writing · '+item.level : null,
        item.minutes ? (item.id==='typing' ? text(ctx,'Kamida ','At least ') : '') +
          item.minutes+' '+text(ctx,'daqiqa','min') : null,
        item.optional ? text(ctx,'Ixtiyoriy','Optional') : null,
      ].filter(Boolean).join(' · ');
      const instruction=item.book?null:topic;
      const actionLabel=statusLabel(ctx,'ready')+' — '+label;
      const meta=h('span',{},h('strong',{},label),h('span',{class:'sequence-subtitle'},duration));
      const row=h('li',{'data-writing-exercise':item.id,'data-writing-exercise-status':item.status});
      const ready=item.status==='ready';
      const savedAnswer=typeof item.answer==='string' && item.answer.length>0;
      if (WRITING_ANSWERS.has(item.id) && (ready || savedAnswer)) {
        const review=ctx.locale==='uz'&&item.reviewUz ? item.reviewUz : item.review;
        const detail=h('details',{},h('summary',{},meta,
          h('span',{class:ready?'btn-secondary':'sequence-task-status'},
            ready&&savedAnswer?text(ctx,'Saqlangan · Tahrirlash','Saved · Edit'):statusLabel(ctx,item.status))));
        if (!ready) {
          detail.append(h('p',{class:'sequence-writing-answer'},item.answer),
            h('p',{class:'sequence-subtitle'},foundationWordCount(ctx,item,item.answer)));
          detail.open=day.status==='active';
          if (review) detail.append(h('p',{class:'sequence-subtitle'},review));
        } else {
          const key=day.day+':'+item.id;
          const count=h('p',{class:'sequence-subtitle',role:'status','data-writing-word-count':''});
          const notice=h('p',{class:'sequence-error',role:'alert'});
          const input=h('textarea',{class:'input',rows:4,maxlength:4000,required:true,
            onInput:event=>{
              drafts.set(key,event.target.value);
              count.textContent=foundationWordCount(ctx,item,event.target.value);
              notice.textContent='';
            },
            'aria-label':text(ctx,'Javobingiz','Your answer')});
          input.value=drafts.get(key)??item.answer??'';
          count.textContent=foundationWordCount(ctx,item,input.value);
          detail.open=Boolean(input.value || drafts.has(key));
          const submit=h('button',{type:'submit',class:'btn-primary'},text(ctx,'Javobni saqlash','Save answer'));
          detail.append(h('form',{class:'sequence-writing-form',onSubmit:async event=>{
            event.preventDefault();
            if (submit.disabled || !input.value.trim()) return;
            notice.textContent='';
            submit.disabled=true;
            input.readOnly=true;
            drafts.set(key,input.value);
            try {
              await saveWritingAnswer(day.day,item.id,input.value);
            } catch (error) {
              notice.textContent=error?.code==='writing_answer_completed'||error?.code==='day_locked'?
                text(ctx,'Mashq yopilgan. Holatini yangilang.','This exercise has closed. Refresh to see its status.'):
                text(ctx,'Javob saqlanmadi. Qayta urining.','Could not save your answer. Please retry.');
              submit.disabled=false;
              input.readOnly=false;
            }
          }},h('p',{},instruction),input,count,
            h('p',{class:'sequence-subtitle'},text(ctx,
              'Javobingiz saqlanadi. Yozganingizni o‘zingiz tekshirasiz.',
              'Your answer is saved for self-review.')),
            savedAnswer&&review?h('p',{class:'sequence-subtitle'},review):null,
            submit,notice));
        }
        row.append(detail);
        return row;
      }
      const action=ready ?
        h('a',{href:courseLesson?grammarPracticeHref(item.href,{fromPlan:true,taskKind:task.kind}):item.href,class:'btn-secondary','aria-label':actionLabel},statusLabel(ctx,item.status)) :
        h('span',{class:'sequence-task-status'},statusLabel(ctx,item.status));
      row.append(h('div',{class:'sequence-writing-exercise-header'},meta,action));
      if (instruction) row.append(h('p',{class:'sequence-subtitle'},instruction));
      if(item.book && savedAnswer) row.append(h('details',{},
        h('summary',{},text(ctx,'Avvalgi javobingiz','Your previous answer')),
        h('p',{class:'sequence-writing-answer'},item.answer)));
      return row;
    }));
}

function foundationWordCount(ctx, item, answer) {
  const count=words(answer);
  const label=count+' '+text(ctx,'so‘z','words');
  if (item.minWords===undefined) return label;
  const target=item.minWords+'–'+item.maxWords;
  if (count<item.minWords) return label+' · '+text(ctx,
    'Yana '+(item.minWords-count)+' ta so‘z yozing (maqsad '+target+').',
    'Add '+(item.minWords-count)+' words (target '+target+').');
  if (count>item.maxWords) return label+' · '+text(ctx,
    (count-item.maxWords)+' ta so‘zni qisqartiring (maqsad '+target+').',
    'Cut '+(count-item.maxWords)+' words (target '+target+').');
  return label+' · '+text(ctx,'Maqsadga mos ('+target+').','Within target ('+target+').');
}

function taskList(ctx, day, saveWritingAnswer, drafts) {
  return h('ul', {class:'sequence-task-list', 'data-sequence-day-tasks':day.day},
    day.tasks.map(task=>h('li', {
      class:'sequence-task', 'data-sequence-task-kind':task.kind,
      'data-sequence-task-exercises':task.exercises?'':null,
      'data-sequence-task-status':task.status,
    },
    h('span', {class:'sequence-task-mark', 'aria-hidden':'true'},
      task.status === 'completed' ? '✓' : task.status === 'locked' ? '⌁' : '○'),
    h('div', {class:'sequence-task-description'},
      h('strong', {}, task.exercises?text(ctx,...KIND_LABELS[task.kind]):task.title),
      h('span', {class:'sequence-subtitle'},
        (task.exercises?'':text(ctx,...KIND_LABELS[task.kind])+' · ')+task.minutes+' '+
        text(ctx,'daqiqa','min')),
      task.exercises?writingExerciseList(ctx,day,task,saveWritingAnswer,drafts):null,
      task.kind==='vocabulary'?vocabularySrs(ctx,day):null,
      task.exercises?.some(item=>item.id==='assignment'&&item.status==='ready'&&item.href?.startsWith('/app/writing'))?
        h('p',{class:'sequence-subtitle'},text(ctx,
          'Javobni yozib saqlang. Savolni qamrab olganingizni, dalillarni va grammatikani tekshiring. Eng zaif paragrafni qayta yozing.',
          'Save your answer. Check how well you covered the prompt, your evidence and your grammar. Rewrite your weakest paragraph.')):null,
      task.kind==='speaking'&&task.status==='ready'&&ctx.session?.user?.role==='owner'&&[28,30].includes(day.day)?
        h('a',{class:'btn-secondary',href:'/app/speaking/ai?fromPlan=1'},
          text(ctx,'To‘liq Speaking mashqi','Full Speaking practice')):null,
      task.kind==='retention'?h('span',{class:'sequence-subtitle'},
        text(ctx,'Matnni o‘qing, yopib xotiradan yozing va natijani kamida 50 ballga yetkazing.',
          'Read, recall without the text and reach at least 50 points.')):null),
    task.exercises ? null : task.status === 'ready' ?
      h('a', {href:task.href.startsWith('/app/grammar')?
          grammarPracticeHref(task.href,{fromPlan:true,taskKind:task.kind}):task.href,
        class:'btn-primary sequence-task-action',
        'data-sequence-task-open':task.kind}, actionLabel(statusLabel(ctx,task.status))) :
      h('span', {class:'sequence-task-status','data-sequence-task-label':task.status},
        statusLabel(ctx,task.status)),
    task.kind==='reading'?readingGoal(ctx,day):null)));
}

function weekdays(ctx) {
  return text(ctx,
    ['Du','Se','Ch','Pa','Ju','Sh','Ya'],
    ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']);
}

function calendar(ctx, data, state, saveWritingAnswer) {
  const selected = state.selectedDay ?? data.currentDay;
  const host = h('div', {class:'sequence-detail'});
  const buttons = [];
  const labels = weekdays(ctx);
  const headers = labels.map(name=>h('span',{class:'sequence-weekday'},name));
  // Project each civil date independently. Missed weeks, duplicate completion
  // dates and owner Sundays must never shift the weekday of the next button.
  for (const day of data.days) {
    const weekday=new Date(day.date+'T00:00:00Z').getUTCDay()||7;
    const locked = day.status === 'locked';
    const button = h('button', {
      type:'button',class:'sequence-day', 'data-sequence-day':day.day,
      style:{gridColumnStart:String(weekday)},
      'aria-current':day.date===data.today?'date':null,
      'data-sequence-state':day.status, 'data-sequence-today':day.date===data.today,
      'data-sequence-rescheduled':String(day.rescheduled===true),
      'aria-pressed':day.day===selected,
      'aria-label':text(ctx,'Kun ','Day ')+day.day+' — '+dateLabel(ctx,day.date)+' — '+
        (locked?statusLabel(ctx,'locked'):day.status==='completed'?
         statusLabel(ctx,'completed'):statusLabel(ctx,'ready')),
      disabled:locked,
      onClick:()=>{state.selectedDay=day.day;drawSelected();},
    }, h('strong',{},day.day),
    h('small',{},dateLabel(ctx,day.date),day.rescheduled===true?
      h('span',{class:'sequence-day-shifted',title:text(ctx,
        'Tugallanmagan mashqlar yangi sanaga ko‘chirildi',
        'Unfinished exercises moved to this date'),'aria-label':text(ctx,
        'Ko‘chirildi','Rescheduled')},' ↻'):null),
    h('span',{class:'sequence-day-dots','aria-hidden':'true'},
      day.tasks.map(task=>h('i',{'data-kind':task.kind,'data-state':task.status}))));
    buttons.push(button);
  }

  function drawSelected() {
    const selectedDay = data.days[(state.selectedDay ?? data.currentDay)-1];
    for (const button of buttons) button.setAttribute('aria-pressed',
      String(Number(button.dataset.sequenceDay)===selectedDay.day));
    host.replaceChildren(
      h('div',{class:'sequence-detail-heading'},
        h('div',{},
          h('h3',{},text(ctx,'Kun ','Day ')+selectedDay.day+' · '+
            dateLabel(ctx,selectedDay.date)),
          h('p',{class:'sequence-subtitle'},
            selectedDay.status==='completed'?text(ctx,'Kun yakunlangan','Day completed'):
            text(ctx,'Hamma vazifani bajaring, keyingi kun ochiladi.',
              'Complete every task to unlock the next day.'))),
        h('strong',{},selectedDay.tasks.filter(task=>task.status==='completed').length+
          ' / '+selectedDay.tasks.length)),
      taskList(ctx,selectedDay,saveWritingAnswer,state.writingDrafts),
      ...(!selectedDay.tasks.some(t=>t.kind==='reading') && selectedDay.questionTypes ?
         [readingGoal(ctx,selectedDay)].filter(Boolean) : []));
  }
  drawSelected();
  const selector = h('div',{class:'sequence-calendar-scroll'},
    h('div',{class:'sequence-calendar',role:'group',
      'aria-label':text(ctx,data.totalDays+' kunlik kalendar',data.totalDays+'-day calendar')},
      headers,buttons));
  const visibleKinds = [...KINDS,...EXTRA_KINDS.filter(kind =>
    data.days.some(day => day.tasks.some(task => task.kind === kind)))];
  const legend = h('div',{
    class:'sequence-dots-legend',
    'aria-label':text(ctx,'Mashq ranglari','Exercise colors'),
  }, visibleKinds.map(kind => h('span',{
    class:'sequence-dots-legend-item',
  }, h('i',{'data-kind':kind,'aria-hidden':'true'}),
    text(ctx,...KIND_LABELS[kind]))));
  return h('div',{class:'sequence-calendar-layout'},
    h('div',{class:'sequence-calendar-column'},selector,legend),
    host);
}

/**
 * Attach independently from teacher assignments. No assignment list request is
 * delayed or invalidated if the plan endpoint fails.
 */
export function mountSequenceAssignments(ctx, root) {
  if (!['student','owner'].includes(ctx.session?.user?.role)) return;
  stylesheet();
  const state = {data:null,selectedDay:null,selectedDuration:TOTAL_DAYS,pending:false,confirming:false,error:null,writingDrafts:new Map()};
  const requestedDay=Number(ctx.url?.hash?.match(/^#study-plan-30-day-([1-9]\d?)$/)?.[1]);
  const panel = h('section',{class:'sequence-section','data-study-plan-30':'',
    id:'study-plan-30','aria-label':text(ctx,'O‘quv rejasi','Learning plan')});
  root.append(panel);

  function paint() {
    if (ctx.signal.aborted) return;
    const data=state.data;
    const selectedDays=data?.state==='active'||data?.state==='completed'
      ? data.totalDays : state.selectedDuration;
    const title=h('h2',{},text(ctx,
      'Sizning '+selectedDays+' kunlik rejangiz','Your '+selectedDays+'-day plan'));
    const isOwner=ctx.session?.user?.role==='owner';
    const minutes=data?.days?.[data.currentDay-1]?.minutes??data?.dailyMinutes;
    const lead=h('p',{class:'sequence-subtitle'},
      text(ctx,
        isOwner
          ?'IELTS 8.0: asosiy reja 3 soatlik yengil va 7 soatlik og‘ir kunlardan iborat. Yakshanba alohida. Tugallanmagan kun saqlanadi, keyingi bosqich ochilmaydi.'
          :minutes?'Kuniga kamida '+minutes+' daqiqa ajrating. Barcha vazifalar tugagach keyingi kun ochiladi.':'',
        isOwner
          ?'IELTS 8.0: alternate 3-hour light and 7-hour heavy study steps. Sundays are separate; missed work never disappears.'
          :minutes?'Allocate at least '+minutes+' minutes each day. The next day unlocks after all tasks are completed.':''));
    const ownerBands=isOwner&&data?.baselineBands
      ?h('p',{class:'sequence-subtitle','data-owner-ielts-target':''},
        'L '+data.baselineBands.listening+' → 8.5 · R '+data.baselineBands.reading+
        ' → 8.5 · W '+data.baselineBands.writing+' → 7.0 · S '+
        data.baselineBands.speaking+' → 7.0 · Overall target 8.0')
      :null;
    const toolbar=h('div',{class:'sequence-heading'},h('div',{},title,lead,ownerBands));
    if (state.pending && !data) {
      panel.replaceChildren(toolbar,h('p',{role:'status'},ctx.dict.common.loading));return;
    }
    if (state.error && !data) {
      panel.replaceChildren(toolbar,errorNotice(ctx,()=>void load(),state.error));return;
    }
    if (!data) {panel.replaceChildren(toolbar);return;}
    if (data.state==='level_required') {
      panel.replaceChildren(toolbar,
        h('div',{class:'sequence-notice',role:'group','data-plan-level-prompt':''},
          h('p',{},text(ctx,
            'Darajangiz hali belgilanmagan. Reja tuzishdan oldin darajani aniqlashingiz mumkin.',
            'Your level is not set. Take the level check before creating your plan.')),
          h('div',{class:'sequence-controls'},
            h('a',{href:'/app/plan/level-check',class:'btn-primary',
              'data-plan-level-test':''},
              actionLabel(text(ctx,'Darajani aniqlash','Take level check'),'forward')),
            h('a',{href:'/app/profile?edit=level',class:'btn-secondary',
              'data-plan-level-profile':''},
              text(ctx,'Yo‘q, profilda belgilayman','No, set it in profile')))));
      return;
    }
    if (data.state==='available') {
      const launch=h('button',{type:'button',class:'btn-primary',
        disabled:state.pending,onClick:()=>void change('start')},
        state.pending?ctx.dict.common.loading:actionLabel(text(ctx,'Rejani yaratish','Create plan'),'forward'));
      panel.replaceChildren(toolbar,h('div',{class:'sequence-empty'},
        durationPicker(ctx,state.selectedDuration,days=>{state.selectedDuration=days;paint();},1,state.pending),
        metric(text(ctx,'Kun','Days'),state.selectedDuration),metric(text(ctx,'Kunlik minimum ajratishingiz kerak bo‘lgan vaqt',
          'Minimum daily study time to allocate'),String(data.dailyMinutes)+' min'),
        h('p',{},text(ctx,'Boshlang‘ich daraja — ','Starting level — ')+data.level),
        h('p',{},text(ctx,
          'Reja darajangiz va saytda tekshirilgan mashqlar natijasiga qarab tuziladi.',
          'Your plan uses your starting level and graded work on the site.')),
        launch),...(state.error?[h('p',{role:'alert'},state.error)]:[]));
      return;
    }
    const buttons=h('div',{class:'sequence-controls'},
      h('button',{type:'button',class:'btn-secondary',disabled:state.pending,
        onClick:()=>void load()},
        text(ctx,'Yangilash','Refresh')),
      data.state==='active'?h('button',{type:'button',class:'btn-secondary',
        disabled:state.pending,onClick:()=>{state.confirming=!state.confirming;state.selectedDuration=data.totalDays;paint();}},
        text(ctx,'Rejani qayta tuzish','Regenerate plan')):null);
    toolbar.append(buttons);
    const sunday=data.sundayProgramme;
    const sundayPanel=isOwner&&sunday&&sunday.active?
      h('section',{class:'sequence-confirm','data-owner-sunday-programme':'',role:'region',
        'aria-label':text(ctx,'Yakshanba dasturi','Sunday programme')},
        h('h3',{},sunday.title),
        h('p',{class:'sequence-subtitle'},text(ctx,
          'Yakshanba 30 kunlik asosiy navbatdan mustaqil. Shanbadagi tugallanmagan vazifalar dushanba kuni davom etadi.',
          'Sunday is separate. Incomplete Saturday work resumes on Monday.')),
        h('p',{class:'sequence-subtitle'},text(ctx,
          'Katalogda mos mock bo‘lmasa, bo‘limlarni alohida ishlang. Writing vazifasini quyidagi bosqich bo‘yicha bajaring.',
          'If the catalogue has no suitable mock, take the sections separately. Use the Writing stage below.'),' ',
          h('a',{href:'/app/listening/tests',class:'underline'},'Listening'),' · ',
          h('a',{href:'/app/reading/academic',class:'underline'},'Academic Reading')),
        h('ul',{class:'sequence-task-list'},sunday.tasks.map(task=>
          h('li',{class:'sequence-task sequence-sunday-task'},h('div',{class:'sequence-task-description'},
            h('strong',{},task.title),h('span',{class:'sequence-subtitle'},task.minutes+' min')),
            h('a',{href:task.href,class:'btn-secondary sequence-task-action'},
              text(ctx,'Mashqni ochish','Open practice')))))):null;
    const current=data.days[data.currentDay-1];
    const summary=h('div',{class:'sequence-metrics'},
      metric(text(ctx,'Jami kun','Days'),data.totalDays),
      metric(text(ctx,'Yakunlangan kun','Completed days'),data.completedDays),
      metric(text(ctx,'Joriy kun','Current day'),data.currentDay),
      metric(text(ctx,'Kunlik minimum ajratishingiz kerak bo‘lgan vaqt',
        'Minimum daily study time to allocate'),current.minutes+' min'));
    const readiness=isOwner&&(data.currentDay===30||data.state==='completed')?
      h('p',{class:'sequence-subtitle'},text(ctx,
        '8.0 ga tayyorgarlikni ikki yangi to‘liq sinov bilan tekshiring. Writing va Speaking bahosini alohida tasdiqlang.',
        'Check 8.0 readiness with two fresh full simulations. Verify Writing and Speaking scores separately.'),' ',
        h('a',{href:'/app/progress',class:'underline'},text(ctx,'Natijalarim','My Progress'))):null;
    const confirm=state.confirming&&data.state==='active'?
      h('div',{class:'sequence-confirm',role:'group',
        'aria-label':text(ctx,'Rejani qayta tuzishni tasdiqlash','Confirm regeneration')},
        durationPicker(ctx,state.selectedDuration,days=>{state.selectedDuration=days;paint();},
          data.currentDay,state.pending),
        h('p',{},text(ctx,
          'Faqat kelajakdagi vazifalar almashtiriladi. Oldingi kunlar va joriy mashqlar saqlanadi.',
          'Only future tasks change. Completed days and the current day are preserved.')),
        h('div',{class:'sequence-controls'},
          h('button',{type:'button',class:'btn-secondary',disabled:state.pending,
            onClick:()=>{state.confirming=false;paint();}},text(ctx,'Bekor qilish','Cancel')),
          h('button',{type:'button',class:'btn-primary',disabled:state.pending,
            onClick:()=>void change('regenerate')},
            text(ctx,'Tasdiqlash','Confirm')))):null;
    panel.replaceChildren(...[
      toolbar,summary,readiness,confirm,sundayPanel,
      data.state==='completed'?h('section',{class:'sequence-confirm','data-plan-restart':''},
        h('strong',{role:'status'},ctx.uiLocale==='ru'?'План завершён':
          text(ctx,data.totalDays+' kunlik reja yakunlandi.',data.totalDays+'-day plan completed.')),
        h('p',{},ctx.uiLocale==='ru'?'Результаты сохранятся в архиве.':
          text(ctx,'Natijalaringiz arxivda saqlanadi.','Your results will stay in the archive.')),
        durationPicker(ctx,state.selectedDuration,days=>{state.selectedDuration=days;paint();},1,state.pending),
        h('button',{type:'button',class:'btn-primary',disabled:state.pending,
          'data-plan-start-next':'',onClick:()=>void change('start')},
          ctx.uiLocale==='ru'?'Начать новый план':text(ctx,'Yangi reja boshlash','Start a new plan'))):null,
      calendar(ctx,data,state,saveWritingAnswer),
      state.error?h('p',{role:'alert',class:'sequence-error'},state.error):null,
    ].filter(Boolean));
  }

  async function saveWritingAnswer(day, exercise, answer) {
    const next=validateSequence(await api.request(SEQUENCE_API+'/writing/answer',{
      method:'POST',signal:ctx.signal,body:{day,exercise,answer},
    }));
    if (ctx.signal.aborted) return;
    state.data=next;
    const key=day+':'+exercise;
    if(state.writingDrafts.get(key)===answer)state.writingDrafts.delete(key);
    state.selectedDay=day;
    paint();
  }

  async function load() {
    if (state.pending || ctx.signal.aborted) return;
    state.pending=true;state.error=null;paint();
    try {
      const next=validateSequence(await loadSequence(ctx.signal));
      if (ctx.signal.aborted) return;
      const requested=!state.data && next.days?.find(day=>day.day===requestedDay&&day.status!=='locked');
      state.data=next;
      state.selectedDay=state.writingDrafts.size&&state.selectedDay?state.selectedDay:
        requested?.day??next.currentDay??null;
      if (next.state==='active' || next.state==='completed') state.selectedDuration=next.totalDays;
      state.confirming=false;
    } catch (error) {
      if (ctx.signal.aborted) return;
      state.error=text(ctx,'Rejani olishda xatolik yuz berdi. Qayta urining.',
        'The plan could not be loaded. Please retry.');
    } finally {
      state.pending=false;paint();
    }
  }

  async function change(type) {
    if (state.pending || ctx.signal.aborted) return;
    state.pending=true;state.error=null;paint();
    try {
      const options={method:'POST',signal:ctx.signal};
      options.body=type==='regenerate'?
        {confirmed:true,days:state.selectedDuration}:{days:state.selectedDuration};
      const next=validateSequence(await api.request(SEQUENCE_API+'/'+type,options));
      if (ctx.signal.aborted) return;
      if(type==='start')state.writingDrafts.clear();
      state.data=next;state.selectedDay=next.currentDay??null;
      if (next.state==='active' || next.state==='completed') state.selectedDuration=next.totalDays;
      state.confirming=false;
    } catch (error) {
      if (ctx.signal.aborted) return;
      state.error=error?.code==='level_required'?
        text(ctx,'Darajani belgilang, so‘ng rejani yarating.',
          'Set your level before generating the plan.'):
        text(ctx,'Amal bajarilmadi. Qayta urinib ko‘ring.',
          'The action failed. Please retry.');
    } finally {
      state.pending=false;paint();
    }
  }

  paint();
  void load();
  if (ctx.url?.hash === '#study-plan-30' || requestedDay) {
    const reveal = () => {
      if (!ctx.signal.aborted && panel.isConnected) panel.scrollIntoView?.({block:'start'});
    };
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(reveal);
    else queueMicrotask(reveal);
  }
  const refreshQuietly=()=>{if(!state.writingDrafts.size)void load();};
  const onVisibility = () => {if (!document.hidden) refreshQuietly();};
  document.addEventListener('visibilitychange', onVisibility);
  ctx.signal.addEventListener('abort', () =>
    document.removeEventListener('visibilitychange', onVisibility), {once:true});
  ctx.onResume?.(refreshQuietly);
  return {refresh:()=>void load()};
}

// The dial shows the current day in its center. The arc and native progress
// both count only days completed on the server, including rescheduled days.
function dashboardMeter(ctx,data) {
  const current=data.state==='completed'?data.totalDays:data.currentDay;
  const fraction=data.completedDays/data.totalDays;
  const arc=104*Math.PI;
  const circle={cx:62,cy:62,r:52,fill:'none','stroke-width':10};
  const label=text(ctx,'Yakunlangan kunlar','Completed days');
  return h('div',{class:'sequence-meter',title:label+' · '+data.completedDays+' / '+data.totalDays},
    h('progress',{class:'sr-only',max:data.totalDays,value:data.completedDays,'aria-label':label}),
    h('svg',{viewBox:'0 0 124 124','aria-hidden':'true'},
      h('defs',{},h('linearGradient',{id:'sequence-tint',x1:0,y1:0,x2:1,y2:.8},
        h('stop',{'stop-color':'#38c5fc'}),h('stop',{offset:.65,'stop-color':'#445cfb'}),
        h('stop',{offset:1,'stop-color':'#8466ff'}))),
      h('circle',{...circle,stroke:'currentColor',opacity:.12}),
      h('circle',{...circle,transform:'rotate(-90 62 62)',stroke:'url(#sequence-tint)',
        'stroke-linecap':'round','stroke-dasharray':arc,'stroke-dashoffset':arc*(1-fraction)}),
      h('g',{stroke:'currentColor','stroke-width':.9,opacity:.29},
        Array.from({length:60},(_,i)=>h('path',{transform:'rotate('+i*6+' 62 62)',d:i%5?'M62 19v2':'M62 19v4'}))),
      h('circle',{cx:62,cy:10,r:3,transform:'rotate('+360*fraction+' 62 62)',fill:'white'})),
    h('div',{},h('span',{class:'sr-only'},text(ctx,'Kun ','Day ')),h('strong',{},current),
      h('small',{},' / '+data.totalDays,h('span',{'aria-hidden':'true'},text(ctx,' kun',' days')))));
}

/** Active time is server-owned. Owner cycles do not collect a study timer.
 * A clearly labelled allocation is also useful if the timer is unavailable. */
export function dailyMeter(ctx,day,seconds) {
  const tracked=Number.isFinite(seconds)&&seconds>=0;
  const minutes=tracked?Math.floor(seconds/60):
    day.tasks.reduce((n,t)=>n+(t.status==='completed'?t.minutes:0),0);
  const max=day.minutes;
  const pct=Math.min(100,Math.floor(minutes*100/max));
  const ru=ctx.uiLocale==='ru';
  const unit=ru?'мин':text(ctx,'daq','min');
  const label=tracked?(ru?'Сегодня':text(ctx,'Bugun','Today')):
    (ru?'По плану':text(ctx,'Reja bo‘yicha','Planned'));
  const left=ru?'Осталось':text(ctx,'Qoldi','Left');
  const summary=label+' · '+minutes+' / '+max+' '+unit+' · '+left+' '+Math.max(0,max-minutes)+' '+unit;
  return h('div',{class:'sequence-time','data-time-source':tracked?'timer':'tasks',title:summary},
    h('div',{class:'sequence-meter'},
      h('progress',{class:'sr-only',max,value:Math.min(max,minutes),'aria-label':summary}),
      h('svg',{viewBox:'0 0 124 124','aria-hidden':'true'},
        h('circle',{cx:62,cy:62,r:52,fill:'none',stroke:'currentColor','stroke-width':10,opacity:.13}),
        h('circle',{cx:62,cy:62,r:52,fill:'none',stroke:'var(--daily-time-ink)','stroke-width':10,
          'stroke-linecap':pct?'round':'butt',pathLength:100,'stroke-dasharray':pct+' 100',transform:'rotate(-90 62 62)'})),
      h('div',{},h('strong',{},pct+'%'),h('small',{},minutes+' '+unit))),
    h('span',{class:'sequence-time-caption'},label+' · '+max+' '+unit));
}


function dashboardWeek(ctx,data) {
  const monday=new Date((data.today||data.days[data.currentDay-1].date)+'T00:00:00Z');
  if(!Number.isFinite(monday.getTime()))return null;
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  return h('div',{class:'sequence-week'},weekdays(ctx).map((label,i)=>{
    const date=new Date(monday);
    date.setUTCDate(date.getUTCDate()+i);
    const key=date.toISOString().slice(0,10);
    const day=data.days.find(row=>row.date===key);
    const completed=day?.status==='completed';
    const open=completed||day?.status==='active';
    const status=day?' · '+statusLabel(ctx,open&&!completed?'ready':day.status):'';
    const description=dateLabel(ctx,key)+status;
    return h(open?'a':'span',{href:open?ASSIGNMENTS_PATH+'-day-'+day.day:null,
      'aria-label':description,title:description,'data-plan-state':day?.status,
      'aria-current':key===data.today?'date':null},
      label,h('i',{'aria-hidden':'true'},completed?h('svg',{viewBox:'0 0 16 16',width:14,height:14},
        h('path',{d:'m3 8 3 3 7-7',fill:'none',stroke:'currentColor','stroke-width':2.4,
          'stroke-linejoin':'round','stroke-linecap':'round'})):null));
  }));
}

export function mountSequenceDashboard(ctx, root, dailyHost=null) {
  if (!['student','owner'].includes(ctx.session?.user?.role)) return;
  stylesheet();
  const panel=h('section',{class:'sequence-dashboard-card',
    'data-dashboard-30-plan':'','aria-label':text(ctx,'O‘quv rejasi','Learning plan')});
  root.append(panel);
  let generation=0;

  function dailyTasks(data){
    const day=data.days?.find(row=>row.day===data.currentDay);
    if(!day)return null;
    const completed=day.tasks.filter(task=>task.status==='completed').length;
    return h('div',{class:'riwi-daily','data-daily-evidence':''},
      h('strong',{},text(ctx,'Bugungi reja','Today’s plan')+' · '+completed+' / '+day.tasks.length),
      h('ul',{},day.tasks.map(task=>{
        const ready=task.status==='ready'&&!task.exercises&&task.href;
        const href=ready&&task.href.startsWith('/app/grammar')?grammarPracticeHref(task.href,{fromPlan:true,taskKind:task.kind}):task.href;
        return h('li',{'data-evidence':task.status},
          h(ready?'a':'span',ready?{href}:{},h('i',{'aria-label':statusLabel(ctx,task.status)},task.status==='completed'?'✓':task.status==='locked'?'–':''),
            h('span',{},task.title||text(ctx,...KIND_LABELS[task.kind])),h('small',{},task.minutes+' '+text(ctx,'daq','min'))));
      })),readingGoal(ctx,day,true));
  }

  function draw(data,error) {
    if (ctx.signal.aborted) return;
    if(dailyHost){dailyHost.hidden=true;dailyHost.replaceChildren();}
    if (error) {
      panel.replaceChildren(h('h2',{},text(ctx,'O‘quv rejasi','Learning plan')),
        errorNotice(ctx,()=>void load()));
      return;
    }
    if (!data) {
      panel.replaceChildren(h('h2',{},text(ctx,'O‘quv rejasi','Learning plan')),
        h('p',{role:'status',class:'sequence-subtitle'},ctx.dict.common.loading));
      return;
    }
    if (data.state==='available'||data.state==='level_required') {
      panel.replaceChildren(
        h('h2',{},text(ctx,'7 yoki 30 kunlik reja','7- or 30-day plan')),
        h('p',{class:'sequence-subtitle'},data.state==='level_required'
          ? text(ctx,'Avval darajani belgilang','Set your level first')
          : text(ctx,'Reja yaratishga tayyor','Ready to create your plan')),
        h('a',{href:ASSIGNMENTS_PATH,class:'btn-primary sequence-dashboard-link',
          'data-dashboard-plan-open':''},actionLabel(text(ctx,'Reja tuzish','Create plan'),'forward')));
      return;
    }
    const tasks=dailyTasks(data);
    if(dailyHost&&tasks){dailyHost.replaceChildren(tasks);dailyHost.hidden=false;}
    const open=text(ctx,'Bugungi rejani ochish','Open today’s plan');
    panel.replaceChildren(
      h('div',{class:'sequence-dashboard-heading'},
        h('h2',{},text(ctx,data.totalDays+' kunlik reja',data.totalDays+'-day plan'),
          data.state==='completed'?h('span',{'aria-label':text(ctx,'Yakunlangan','Completed')},' ✓'):null),
        h('a',{href:ASSIGNMENTS_PATH,class:'btn-primary sequence-open','data-dashboard-plan-open':'',
          title:open,'aria-label':open},h('span',{class:'sr-only'},open+' →'),
          h('svg',{width:18,height:18,viewBox:'0 0 24 24','aria-hidden':'true'},
          h('path',{d:'M5 12h14m-6-6 6 6-6 6',stroke:'currentColor',fill:'none',
            'stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round'})))),
      h('div',{class:'sequence-dials'},dashboardMeter(ctx,data)));
    const day=data.days[data.currentDay-1];
    const dials=panel.querySelector('.sequence-dials');
    const time=dailyMeter(ctx,day);
    dials.append(time);
    if(ctx.session.user.role==='student'){
      const ticket=generation;
      api.request('/api/study-time/today',{signal:ctx.signal,fresh:true}).then(value=>{
        if(ctx.signal.aborted||generation!==ticket||value?.studentId!==String(ctx.session.user.id))return;
        if(Number.isFinite(value.seconds)&&value.seconds>=0)time.replaceWith(dailyMeter(ctx,day,value.seconds));
      }).catch(()=>{/* Keep labelled plan time if the independent timer is offline. */});
    }
    const week=dashboardWeek(ctx,data);
    if(week)panel.append(week);
    if(!dailyHost&&tasks)panel.append(tasks);
  }
  async function load() {
    const ticket=++generation;
    draw(null,false);
    try {
      const data=validateSequence(await loadSequence(ctx.signal));
      if (!ctx.signal.aborted && ticket===generation)draw(data,false);
    } catch {
      if (!ctx.signal.aborted && ticket===generation)draw(null,true);
    }
  }
  void load();
  ctx.onResume?.(()=>void load());
  const onComplete=()=>{if(panel.isConnected)void load();};
  window.addEventListener('la:exercise-complete',onComplete);
  ctx.signal.addEventListener('abort',()=>window.removeEventListener('la:exercise-complete',onComplete),{once:true});
  return {refresh:()=>void load()};
}
