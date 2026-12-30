import {el} from '../../js/dom.js';
import {h} from '../../js/native.js';

const labels={
 mcq_single:['choice','Bitta javob tanlash','Multiple choice','Один вариант ответа'],
 mcq_multi:['multi','Bir nechta javob tanlash','Multiple answers','Несколько вариантов'],
 true_false_not_given:['check','True / False / Not Given','True / False / Not Given','True / False / Not Given'],
 yes_no_not_given:['check','Yes / No / Not Given','Yes / No / Not Given','Yes / No / Not Given'],
 matching:['match','Moslashtirish','Matching','Сопоставление'],
 matching_headings:['match','Sarlavhalarni moslash','Matching headings','Подбор заголовков'],
 matching_information:['match','Ma’lumotni moslash','Matching information','Сопоставление информации'],
 matching_features:['match','Xususiyatlarni moslash','Matching features','Сопоставление признаков'],
 matching_sentence_endings:['match','Gap oxirini moslash','Matching sentence endings','Подбор окончаний предложений'],
 classification:['grid','Tasniflash','Classification','Классификация'],
 form_completion:['note','Shaklni to‘ldirish','Form completion','Заполнение формы'],
 note_completion:['note','Qaydlarni to‘ldirish','Note completion','Заполнение заметок'],
 table_completion:['grid','Jadvalni to‘ldirish','Table completion','Заполнение таблицы'],
 flow_chart_completion:['grid','Sxemani to‘ldirish','Flow-chart completion','Заполнение блок-схемы'],
 summary_completion:['note','Xulosani to‘ldirish','Summary completion','Заполнение резюме'],
 sentence_completion:['write','Gapni tugatish','Sentence completion','Завершение предложений'],
 short_answer:['write','Qisqa javob','Short answer','Краткий ответ'],
 plan_labeling:['map','Rejada belgilash','Plan labelling','Обозначения на плане'],
 map_labeling:['map','Xaritada belgilash','Map labelling','Обозначения на карте'],
 diagram_labeling:['map','Diagrammada belgilash','Diagram labelling','Подписи к диаграмме'],
 diagram_label_completion:['map','Diagrammani to‘ldirish','Diagram completion','Заполнение диаграммы']
};
labels.multiple_choice=labels.mcq_single;
labels.multiple_choice_multi=labels.mcq_multi;

const paths={
 choice:'M9 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M13 7h8M13 17h6M6 7h.1',
 multi:'m3 6 2 2 4-4M13 6h8m-18 10 2 2 4-4m4 2h6',
 check:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
 match:'M3 6h4c5 0 5 12 10 12h4m-3-3 3 3-3 3M3 18h4c2 0 3-1 4-3m3-6c1-2 2-3 4-3h3m-3-3 3 3-3 3',
 note:'M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM8 8h8m-8 4h8m-8 4h5',
 grid:'M3 4h18v16H3zM3 10h18M3 15h18M10 4v16',
 write:'m4 15 12-12 5 5L9 20l-6 1zM14 5l5 5m-6 11h8',
 map:'m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15',
 trend:'M3 17l6-7 4 4 8-10m-7 0h7v7',
 types:'M4 3v18M8 6h12M8 12h7M8 18h10',
 expand:'m6 9 6 6 6-6'
};
const icon=key=>h('svg',{viewBox:'0 0 24 24',width:18,height:18,fill:'none',stroke:'currentColor',strokeWidth:1.8,
 strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[key]}));

// Older scores may have no item-level verdicts. Retain the trend in that case.
export function typeBreakdown(t,rows,summary){
 if(!Array.isArray(rows)||!rows.length||rows.length>Object.keys(labels).length)return null;
 const list=el('ul',{class:'la-types-list'}),seen=new Set();
 let total=0,correct=0;
 for(const row of rows){
  if(!row||typeof row.type!=='string'||!Object.hasOwn(labels,row.type)||seen.has(row.type)||
    !Number.isSafeInteger(row.total)||!Number.isSafeInteger(row.correct)||
    row.total<1||row.correct<0||row.correct>row.total)return null;
  total+=row.total;correct+=row.correct;seen.add(row.type);
  const [symbol,...title]=labels[row.type],rate=100*row.correct/row.total;
  const fill=el('i',{style:{width:rate+'%'}});
  list.append(el('li',{'data-format':row.type,'data-symbol':symbol},
   el('span',{class:'la-types-icon'},icon(symbol)),
   el('div',{class:'la-types-main'},
    el('div',{class:'la-types-caption'},el('span',{},t(...title)),el('small',{},row.correct+' / '+row.total)),
    el('div',{class:'la-types-track','aria-hidden':'true'},fill)),
   el('strong',{},Math.round(rate)+'%')));
 }
 if(total>summary.possible||correct>summary.earned||total-correct>summary.possible-summary.earned)return null;
 const body=el('div',{class:'la-types-body'},list);
 if(total<summary.possible)body.append(el('small',{class:'la-types-note'},
  t('Savol turi aniqlangan javoblar','Answers with type data','Ответы с известным типом')+' · '+total+' / '+summary.possible));
 if(rows.length>5){
  const more=el('button',{type:'button',class:'la-types-more'});
  function expand(open){
   list.classList.toggle('la-types-compact',!open);
   more.setAttribute('aria-expanded',String(open));
   more.replaceChildren(open?t('Yig‘ish','Show less','Свернуть'):
    t('Barchasini ko‘rish','Show all','Показать все')+' ('+rows.length+')',icon('expand'));
  }
  more.addEventListener('click',()=>expand(more.getAttribute('aria-expanded')==='false'));
  expand(false);body.append(more);
 }
 const title=t('Savol turlari bo‘yicha natija','Accuracy by question type','Точность по типам заданий');
 list.setAttribute('aria-label',title);
 const detail=t('To‘g‘ri javoblar','Correct answers','Верные ответы')+' · '+correct+' / '+total+' · '+Math.round(100*correct/total)+'%';
 return {title,detail,body};
}

/** Both views use the current response. Changing views never re-fetches the history. */
export function enableTypeView(t,trend,breakdown){
 const [header,...chart]=trend.children;
 const [heading,arrows]=header.children;
 const typesHeading=el('div',{},el('h2',{},breakdown.title),el('p',{},breakdown.detail));
 const toggle=el('button',{class:'la-types-toggle',type:'button'});
 function render(types){
  trend.dataset.view=types?'types':'trend';
  toggle.replaceChildren(icon(types?'trend':'types'),types?t('Dinamika','Trend','Динамика'):t('Savol turlari','Question types','Типы заданий'));
  header.replaceChildren(types?typesHeading:heading,types?toggle:el('div',{class:'la-types-actions'},arrows,toggle));
  trend.replaceChildren(header,...(types?[breakdown.body]:chart));
 }
 toggle.addEventListener('click',()=>{
  render(trend.dataset.view!=='types');
  toggle.focus({preventScroll:true});
 });
 render(true);
}
