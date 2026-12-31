import {h} from '../../js/native.js';
import {titles,uzTitles,ruTitles} from '../reading/practice-names.js';

export const stagesPerExtract=5;
export const rounds=4;
export function goalFor(day){
  const goal=day?.questionTypes;
  if(!goal||!['active','completed'].includes(day.status)||!Number.isInteger(day.day)||day.day<1||day.day>30)return null;
  const {types,first,marks}=goal;
  if(!Array.isArray(types)||![2,3].includes(types.length)||new Set(types).size!==types.length||
     !types.every(t=>Number.isInteger(t)&&t>=0&&t<titles.length)||
     first!==Math.floor((day.day-1)/6)*rounds||
     typeof marks!=='string'||marks.length!==types.length*rounds*stagesPerExtract||/[^01-]/.test(marks))return null;
  return {day:day.day,types,first,marks,size:types.length*stagesPerExtract};
}

export function goalStats(goal,round=0){
  const marks=goal.marks.slice(round*goal.size,(round+1)*goal.size);
  const done=marks.replaceAll('-','').length;
  return {done,correct:marks.replace(/[^1]/g,'').length,total:goal.size,marks};
}

export function readingGoal(ctx,day,compact=false){
  const goal=goalFor(day);
  if(!goal)return null;
  const locale=ctx.uiLocale??ctx.locale;
  const tr=(uz,en,ru)=>locale==='ru'?ru:locale==='uz'?uz:en;
  const names=tr(uzTitles,titles,ruTitles);
  const {done,total,correct,marks}=goalStats(goal);
  const title=tr('Savol turlari','Question Types','Типы заданий');
  const action=done===total?tr('Natijalar','Results','Результаты'):done?
    tr('Davom etish','Continue','Продолжить'):tr('Boshlash','Start','Начать');
  const href='/app/reading/question-types?planDay='+day.day;
  const count=done+' / '+total;
  const time=Math.ceil(total/2)+' '+tr('daq','min','мин');
  const heading=h('div',{class:'rq-line'},h('strong',{},title),
    h('span',{},done===total?'✓ '+count:count));
  if(compact)return h('a',{class:'rq-shortcut',href,'data-question-day':day.day},
    heading,h('small',{},names[goal.types[Math.floor(marks.indexOf('-')/5)]??goal.types[0]]+' · '+action+' →'));
  return h('div',{class:'rq-card','data-question-day':day.day},
    heading,
    h('progress',{max:total,value:done,'aria-label':title}),
    h('div',{class:'rq-groups'},goal.types.map((t,i)=>{
      const num=marks.slice(i*5,i*5+5).replaceAll('-','').length;
      return h('span',{'data-finished':num===5},h('b',{},num===5?'✓':String(i+1)),names[t]);
    })),
    h('div',{class:'rq-line'},h('small',{},done===total?
      tr('To‘g‘ri','Correct','Верно')+' · '+correct+' / '+total:
      tr('Ixtiyoriy tayyorgarlik','Optional warm-up','Разминка по желанию')+' · ~'+time),
      h('a',{href,class:'btn-secondary','aria-label':title+' · '+action},action+' →')));
}

