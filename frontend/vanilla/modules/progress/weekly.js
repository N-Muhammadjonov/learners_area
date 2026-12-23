import {h} from '../../js/native.js';
import {bandAxis} from '../shared/band-axis.js';

export function completedMocks(attempts){
  return attempts.filter(a=>a?.kind==='full'&&a.status!=='in_progress'&&a.finishedAt&&
    Number.isFinite(Date.parse(a.finishedAt))&&Number.isFinite(a.estimatedBand)&&a.estimatedBand>=0&&a.estimatedBand<=9)
    .sort((a,b)=>Date.parse(a.finishedAt)-Date.parse(b.finishedAt)).slice(-6);
}

const dateLabel=(date,uz)=>new Date(date).toLocaleDateString(uz?'uz-UZ':'en-GB',
  {timeZone:'Asia/Tashkent',day:'numeric',month:'short'});
const title=(label,detail)=>h('header',{},h('h2',{},label),h('small',{},detail));

export function mockTrend(attempts,uz){
  const items=completedMocks(attempts);
  const axis=bandAxis(items.map(a=>a.estimatedBand),{top:24,bottom:194});
  const x=i=>items.length===1?244:52+i*388/(items.length-1);
  const desc=items.map(a=>dateLabel(a.finishedAt,uz)+' · '+a.estimatedBand.toFixed(1)).join(', ');
  const line=items.map((a,i)=>x(i)+','+axis.y(a.estimatedBand)).join(' ');
  const empty=uz?'Hali baholangan to‘liq mock yo‘q.':'No graded full mocks yet.';
  return h('section',{class:'card practice-score mock-curve'},
    title(uz?'Mock natijalari':'Mock results',uz?'To‘liq testlar':'Full tests'),
    h('svg',{viewBox:'0 0 478 227',role:'img','aria-label':desc||empty},
      axis.ticks.map(n=>h('g',{},
        h('line',{x1:39,x2:460,y1:axis.y(n),y2:axis.y(n),stroke:'currentColor',opacity:.14,strokeDasharray:'4 5'}),
        h('text',{x:0,y:axis.y(n)+5,fill:'currentColor',fontSize:15},n.toFixed(1)))),
      items.length>1?h('polyline',{points:line,fill:'none',stroke:'var(--curve)',strokeWidth:3.5,strokeLinejoin:'round'}):null,
      items.map((a,i)=>h('g',{},
        h('circle',{cx:x(i),cy:axis.y(a.estimatedBand),r:5,stroke:'var(--curve)',strokeWidth:3,fill:'rgb(var(--workspace-raised))'}),
        h('text',{x:x(i),y:axis.y(a.estimatedBand)-11,textAnchor:'middle',fill:'currentColor',fontSize:16,'font-weight':700},
          (axis.below(a.estimatedBand)?'↓ ':'')+a.estimatedBand.toFixed(1)),
        h('text',{x:x(i),y:220,textAnchor:'middle',fill:'currentColor',fontSize:13},dateLabel(a.finishedAt,uz))))),
    !items.length?h('p',{},empty):null);
}

export function practiceWeek(data,uz){
  const range=data?dateLabel(data.weekStart,uz)+' – '+dateLabel(Date.parse(data.weekStart)+6*86400000,uz):'';
  return h('section',{class:'card practice-score'},
    title(uz?'Haftalik o‘rtacha':'Weekly average',range),
    data?['Listening','Reading','Writing','Speaking'].map(name=>{
      const {value,count}=data[name.toLowerCase()];
      return h('div',{class:'practice-row'},
        h('span',{},name),h('small',{},count+(uz?' ta':count===1?' task':' tasks')),
        h('strong',{},value==null?'—':value.toFixed(1)),
        h('div',{'aria-hidden':'true'},h('i',{style:{width:((value??0)/9*100)+'%'}})));
    }):h('p',{},uz?'Ma’lumotni yuklab bo‘lmadi.':'Could not load practice scores.'),
    h('small',{},uz?'Faqat shu haftadagi baholangan mashqlar. Mocklar kirmaydi.':'Graded practice this week, excluding mocks.'));
}

// Tashkent (UTC+5) has no seasonal offset. Keep an open tab fresh at midnight on Monday.
export function weekDelay(now=Date.now()){
  const local=new Date(now+5*3600000);
  const days=7-(local.getUTCDay()+6)%7;
  return local.setUTCHours(24*days,0,1,0)-now-5*3600000;
}
