import {h} from '../../js/native.js';

export function completedMocks(attempts, limit=6){
  return attempts.filter(a=>a?.kind==='full'&&a.status!=='in_progress'&&a.finishedAt&&
    Number.isFinite(Date.parse(a.finishedAt))&&Number.isFinite(a.estimatedBand)&&a.estimatedBand>=0&&a.estimatedBand<=9)
    .sort((a,b)=>Date.parse(a.finishedAt)-Date.parse(b.finishedAt)).slice(-limit);
}

const MONTHS_UZ=['yan','fev','mar','apr','may','iyun','iyul','avg','sen','okt','noy','dek'];
const dateLabel=(date,uz)=>{
  const instant=new Date(date);
  if(!uz)return instant.toLocaleDateString('en-GB',{timeZone:'Asia/Tashkent',day:'numeric',month:'short'});
  const local=new Date(instant.getTime()+5*3600000);
  return local.getUTCDate()+' '+MONTHS_UZ[local.getUTCMonth()];
};
const title=(label,detail)=>h('header',{},h('h2',{},label),h('small',{},detail));

export function practiceWeek(data,uz){
  const range=data?dateLabel(data.weekStart,uz)+' – '+dateLabel(Date.parse(data.weekStart)+6*86400000,uz):'';
  return h('section',{class:'card practice-score'},
    title(uz?'Haftalik o‘rtacha':'Weekly average',range),
    data?['Listening','Reading','Writing','Speaking'].map(name=>{
      const {value,count,unit}=data[name.toLowerCase()];
      const percent=unit==='percent';
      return h('div',{class:'practice-row'},
        h('span',{},name),h('small',{},count+(uz?' ta':count===1?' task':' tasks')),
        h('strong',{'data-practice-unit':unit},value==null?'—':value.toFixed(1)+(percent?'%':'')),
        h('div',{'aria-hidden':'true'},h('i',{style:{width:((value??0)/(percent?100:9)*100)+'%'}})));
    }):h('p',{},uz?'Ma’lumotni yuklab bo‘lmadi.':'Could not load practice scores.'),
    h('small',{},uz?'Bu haftadagi baholangan test va mashqlar: Reading/Listening aniqlik foizi, Writing/Speaking baholangan band. Mocklar kirmaydi.':'Graded tests and exercises this week: Reading/Listening accuracy %, Writing/Speaking assessed bands. Excludes mocks.'));
}

// Tashkent (UTC+5) has no seasonal offset. Keep an open tab fresh at midnight on Monday.
export function weekDelay(now=Date.now()){
  const local=new Date(now+5*3600000);
  const days=7-(local.getUTCDay()+6)%7;
  return local.setUTCHours(24*days,0,1,0)-now-5*3600000;
}
