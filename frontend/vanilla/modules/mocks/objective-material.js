import {el, listen} from '../../js/dom.js';

const CSS = `
.mock-native{color:#17212d;background:#fff;border:1px solid #cad3dd;border-radius:10px;overflow:hidden;font:16px/1.55 Arial,sans-serif;color-scheme:light}
.mock-native *{box-sizing:border-box}.mock-native button,.mock-native input,.mock-native select{font:inherit;color:inherit}
.mock-native-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 22px;background:#f5f7f9;border-bottom:1px solid #cad3dd}
.mock-native-tabs,.mock-native-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mock-native button{background:white;border:1px solid #aab8c7;border-radius:5px;padding:6px 11px;cursor:pointer}
.mock-native button[aria-selected=true]{background:#dfedfb;border-color:#155a9f;color:#124777}.mock-native-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));min-height:430px}
.mock-native-pane{min-width:0;padding:clamp(12px,2.4vw,24px);max-height:66vh;overflow:auto}.mock-native-pane:first-child{border-right:1px solid #cad3dd}.mock-native h3{font-size:21px;margin:0 0 18px}.mock-native h4{font-size:18px;margin:0 0 12px}
[data-mock-native="listening"] .mock-native-grid{grid-template-columns:minmax(0,1fr);min-height:0}
[data-mock-native="listening"] .mock-native-pane{max-height:none;overflow:visible}
[data-mock-native="listening"] .mock-native-pane:first-child{border-right:0;border-bottom:1px solid #cad3dd;background:#f5f7f9}
[data-mock-native="listening"] .mock-native-pane>div,[data-mock-native="listening"] .mock-native-audio{width:min(100%,52rem);margin-inline:auto}
.mock-native-audio audio{width:100%;display:block}
.mock-native-audio p{margin:8px 0 0}
.mock-native p{margin:0 0 14px;white-space:pre-wrap}.mock-native-group{margin-bottom:30px}.mock-native-question{padding:14px 0;border-bottom:1px solid #e1e7ed;scroll-margin-top:20px}
.mock-native :is(input,select){color-scheme:light!important}
.mock-native:is([data-mock-native]) :is(input[type=text],select){border:1px solid #8c9eaf!important;border-radius:4px;background:#fff!important;color:#17212d!important;min-width:0;max-width:100%;padding:7px 9px}
.mock-native input[type=text]{width:min(100%,13rem)}
.mock-native input::placeholder{color:#526378!important}
.mock-native-gap{display:inline-flex;align-items:baseline;gap:.4rem;vertical-align:baseline;max-width:100%;margin:.2rem .3rem}
.mock-native-gap input[type=text]{width:min(24vw,10rem);min-width:min(23vw,5.5rem)}
.mock-native input:focus,.mock-native select:focus{outline:2px solid #287dbd;outline-offset:1px}.mock-native-choice{display:flex;align-items:flex-start;gap:10px;margin:7px 0;padding:8px;border:1px solid #d9e1ea;border-radius:5px;cursor:pointer}
.mock-native-choice input{margin-top:5px;accent-color:#155a9f}.mock-native-stimulus{white-space:pre-wrap;background:#f7f9fb;border:1px solid #d4dee8;padding:16px;border-radius:6px}
.mock-native-legend{padding:14px 18px;background:#f7f9fb;border:1px solid #d4dee8;border-radius:6px;margin:12px 0;list-style:none}.mock-native-legend li{padding:4px 0}
.mock-native-nav{padding:12px 18px;border-top:1px solid #cad3dd;background:#f8fafc}.mock-native-nav button{padding:3px 7px;font-size:13px}.mock-native-nav button[data-answered=true]{background:#dff0e8;border-color:#63a687}
.mock-review{grid-column:1/-1}.mock-review details{border:1px solid #cbd5e1;border-radius:7px;padding:12px;margin-top:10px}.mock-review summary{cursor:pointer}.mock-review blockquote{white-space:pre-wrap;border-left:3px solid #3278ac;padding:10px 16px;margin:12px 0;background:#f4f8fb}
@media(max-width:760px){.mock-native-grid{grid-template-columns:minmax(0,1fr);min-height:0}.mock-native-pane{max-height:55vh}.mock-native-pane:first-child{border-right:0;border-bottom:1px solid #cad3dd}.mock-native-head{align-items:flex-start;flex-direction:column;padding:12px}.mock-native-nav{padding:10px 12px}}
`;

export function renderObjectiveMaterial({material, skill, answers, onAnswer, signal, audioWidget=null}) {
  const questions = Array.isArray(material.questions) ? material.questions : [];
  const groups = Array.isArray(material.groups) ? material.groups : [];
  const passages = Array.isArray(material.passages) ? material.passages : [];
  const parts = [...new Set(questions.map(q => Number(q.part || 1)))].sort((a,b) => a-b);
  const left = el('section', {class:'mock-native-pane', 'aria-label':skill==='reading'?'Reading passage':'Listening audio'},
    skill==='listening'?el('div',{class:'mock-native-audio'},audioWidget,
      el('p',{},'Answer the questions while listening.')):null);
  const right = el('section', {class:'mock-native-pane', 'aria-label':'Questions'});
  const tabs = el('div', {class:'mock-native-tabs', role:'tablist', 'aria-label':'Exam parts'});
  const navigation = el('nav', {class:'mock-native-nav', 'aria-label':'Question navigation'});
  const root = el('section', {class:'mock-native', 'data-mock-native':skill},
    el('style',{},CSS),
    el('header',{class:'mock-native-head'},el('strong',{},`Learners Area · ${skill==='reading'?'Reading':'Listening'}`),tabs),
    el('div',{class:'mock-native-grid'},left,right),navigation);
  const panels=[];
  const buttons=[];
  const navButtons=new Map();
  const save=(qid,value)=>{
    answers[qid]=value;
    navButtons.get(qid)?.setAttribute('data-answered',String(Boolean(value.trim())));
    onAnswer(qid,value);
  };
  const inputFor=(qid)=>{
    const input=el('input',{type:'text',value:answers[qid]||'',
      'aria-label':`Question ${qid}`,'data-native-question':qid,'data-mock-question-input':qid,
      'data-focus-key':`${skill}-q-${qid}`,autocomplete:'off',spellcheck:'false'});
    listen(input,'input',()=>save(qid,input.value),signal);
    return input;
  };
  const tokens=(text,host,allowed)=>{
    const seen=new Set();
    for(const piece of String(text).split(/(\{\{\d+\}\})/g)){
      const hit=piece.match(/^\{\{(\d+)\}\}$/);
      if(hit&&allowed.has(hit[1])&&!seen.has(hit[1])){
        seen.add(hit[1]);host.append(el('label',{class:'mock-native-gap'},el('strong',{},hit[1]),inputFor(hit[1])));
      }else host.append(document.createTextNode(hit?`[Question ${hit[1]}]`:piece));
    }
    return seen;
  };
  const choicesFor=items=>Array.from(items??[],(item,index)=>{
    if(typeof item!=='string')return item;
    if(/^(?:[A-Z]|[ivx]+)$/i.test(item.trim()))return {label:item.trim(),text:item.trim()};
    const match=item.match(/^([A-Z]|[ivx]+)\s*[)—–.:\-]\s*(.+)$/i);
    return match?{label:match[1],text:match[2]}:{label:String.fromCharCode(65+index),text:item};
  });
  const questionNode=(q,group)=>{
    const qid=String(q.id);const row=el('div',{class:'mock-native-question','data-native-row':qid,'data-mock-question-row':qid});
    const text=String(q.questionText||q.question_text||'');
    if(text.includes(`{{${qid}}}`)){
      tokens(text,row,new Set([qid]));
      return row;
    }
    if(q.instruction&&q.instruction!=='Answer the question.')row.append(el('p',{},q.instruction));
    if(q.stimulusText)row.append(el('p',{class:'mock-native-stimulus'},q.stimulusText));
    row.append(el('p',{},el('strong',{},`${q.order||qid}. `),text));
    const type=String(q.type_code||q.typeCode||q.type||q.kind||'completion').toLowerCase();
    const constraints=q.answer_constraint??q.answerConstraint??{};
    const allowed=constraints.allowed_values??constraints.allowedValues;
    const binary=['true_false_not_given','yes_no_not_given','tfng','ynng'].includes(type);
    const binaryOptions=binary?Array.from(allowed??(type.startsWith('yes')||type==='ynng'?['YES','NO','NOT GIVEN']:['TRUE','FALSE','NOT GIVEN']),
      value=>({label:String(value).replaceAll('_',' '),text:String(value).replaceAll('_',' ')})):[];
    const options=binary?binaryOptions:choicesFor(q.options?.length?q.options:group.sharedChoices);
    const chooseMany=['multiple_choice_multi','mcq_multi'].includes(type)||/choose_(two|three)$/.test(type);
    if(chooseMany&&options.length){
      const count=constraints.selection_count??(type.endsWith('three')?3:2);
      const selected=new Set(String(answers[qid]||'').split(/[,;]|\s+and\s+/i).map(value=>value.trim()).filter(Boolean));
      for(const option of options){
        const label=String(option.label??option.value??'');
        const input=el('input',{type:'checkbox',value:label,'data-mock-question-input':qid,
          'data-native-question':qid,'aria-label':`Question ${qid}: ${label}`});
        input.checked=selected.has(label);
        listen(input,'change',()=>{
          if(input.checked&&selected.size>=count){input.checked=false;return;}
          if(input.checked)selected.add(label);else selected.delete(label);
          save(qid,[...selected].join(', '));
        },signal);
        row.append(el('label',{class:'mock-native-choice'},input,`${label}. ${option.text||label}`));
      }
    }else if((binary||['multiple_choice','multiple_choice_single','mcq_single','mcq'].includes(type))&&options.length){
      for(const option of options){
        const label=String(option.label??option.value??'');
        const input=el('input',{type:'radio',name:`${skill}-q${qid}`,value:label,
          'aria-label':`Question ${qid}: ${label}`,'data-mock-question-input':qid,'data-native-question':qid,
          'data-focus-key':`${skill}-q-${qid}-${label}`});
        input.checked=answers[qid]===label;
        listen(input,'change',()=>{if(input.checked)save(qid,label);},signal);
        const title=String(option.text||label);
        row.append(el('label',{class:'mock-native-choice'},input,el('span',{},title===label?label:`${label}. ${title}`)));
      }
    }else if((type.startsWith('matching')||['classification','map','map_labelling','diagram_labelling'].includes(type))&&options.length){
      const select=el('select',{'aria-label':`Question ${qid}`,'data-mock-question-input':qid,
        'data-native-question':qid,'data-focus-key':`${skill}-q-${qid}`},
        el('option',{value:''},'Select…'),...options.map(o=>{
          const label=String(o.label??o.value??'');
          const title=String(o.text||label);
          return el('option',{value:label},title===label||group.sharedChoices?.length?label:`${label}. ${title}`);
        }));
      select.value=answers[qid]||'';
      listen(select,'change',()=>save(qid,select.value),signal);row.append(select);
    }else row.append(inputFor(qid));
    return row;
  };
  const activate=(part)=>{
    for(const item of panels)item.node.hidden=item.part!==part;
    for(const item of buttons)item.node.setAttribute('aria-selected',String(item.part===part));
  };
  for(const part of parts){
    const tab=el('button',{type:'button',role:'tab','aria-selected':String(part===parts[0])},`${skill==='reading'?'Passage':'Part'} ${part}`);
    listen(tab,'click',()=>activate(part),signal);tabs.append(tab);buttons.push({part,node:tab});
    if(skill==='reading'){
      const passage=passages.find(p=>Number(p.passageNo||String(p.id).replace(/\D/g,''))===part);
      const pane=el('article',{},el('h3',{},passage?.title||`Passage ${part}`),el('p',{},passage?.bodyText||''));
      left.append(pane);panels.push({part,node:pane});
    }
    const pane=el('div',{'data-native-part':part});
    const partQuestions=questions.filter(q=>Number(q.part||1)===part);
    const remaining=new Map(partQuestions.map(q=>[String(q.id),q]));
    for(const group of groups.filter(g=>Number(g.part||1)===part)){
      const section=el('section',{class:'mock-native-group'},el('h4',{},group.title||'Questions'),
        group.instructions?el('p',{},group.instructions):null);
      if(group.sharedChoices?.length)section.append(el('ul',{class:'mock-native-legend'},...choicesFor(group.sharedChoices).map(o=>el('li',{},el('strong',{},`${o.label} `),o.text))));
      const groupQuestions=[...new Set((group.questionIds||[]).map(String))]
        .map(id=>remaining.get(id)).filter(Boolean);
      if(!groupQuestions.length)continue;
      groupQuestions.forEach(q=>remaining.delete(String(q.id)));
      if(group.type==='multiple_choice_multi'){
        if(group.prompt)section.append(el('p',{},group.prompt));
        const selected=new Set(groupQuestions.map(q=>answers[String(q.id)]).filter(Boolean));
        const counter=el('p',{'aria-live':'polite'},`${selected.size} / ${group.selectionCount} selected`);
        for(const option of choicesFor(group.options)){
          const value=String(option.label??option.value);const input=el('input',{type:'checkbox',value,
            'aria-label':`${group.title}: ${value}`,'data-native-question':String(groupQuestions[0]?.id||''),
            'data-focus-key':`${skill}-${group.id}-${value}`});
          input.checked=selected.has(value);
          listen(input,'change',()=>{
            if(input.checked&&selected.size>=group.selectionCount){input.checked=false;return;}
            if(input.checked)selected.add(value);else selected.delete(value);
            const values=[...selected];groupQuestions.forEach((q,index)=>save(String(q.id),values[index]||''));
            counter.textContent=`${selected.size} / ${group.selectionCount} selected`;
          },signal);
          section.append(el('label',{class:'mock-native-choice'},input,`${value}. ${option.text||value}`));
        }
        section.append(counter);
      }else{
        let inline=new Set();
        if(group.stimulusText){
          const stimulus=el('div',{class:'mock-native-stimulus'});
          inline=tokens(group.stimulusText,stimulus,new Set(groupQuestions.map(q=>String(q.id))));
          section.append(stimulus);
        }
        groupQuestions.filter(q=>!inline.has(String(q.id))).forEach(q=>section.append(questionNode(q,group)));
      }
      pane.append(section);
    }
    for(const q of remaining.values())pane.append(questionNode(q,{}));
    right.append(pane);panels.push({part,node:pane});
  }
  for(const q of questions){
    const qid=String(q.id);const button=el('button',{type:'button','data-answered':String(Boolean(answers[qid])),'aria-label':`Go to question ${qid}`},q.order||qid);
    navButtons.set(qid,button);
    listen(button,'click',()=>{
      activate(Number(q.part||1));
      const group=groups.find(item=>item.type==='multiple_choice_multi'&&item.questionIds.includes(qid));
      const targetId=String(group?.questionIds[0]||qid);
      const target=[...root.querySelectorAll('[data-native-question]')].find(n=>n.getAttribute('data-native-question')===targetId);
      target?.scrollIntoView({block:'center'});target?.focus();
    },signal);navigation.append(button);
  }
  activate(parts[0]);return root;
}

export function renderObjectiveReview(items,locale='en'){
  const uz=locale==='uz';
  return el('section',{class:'mock-review','data-mock-objective-review':''},el('style',{},CSS),
    el('h3',{class:'font-display text-lg'},uz?'Javoblar va izohlar':'Answers and explanations'),
    ...items.map(item=>el('details',{'data-mock-review-question':item.questionId},
      el('summary',{},`${item.number}. ${typeof item.isCorrect==='boolean'?(item.isCorrect?(uz?'To‘g‘ri':'Correct'):(uz?'Noto‘g‘ri':'Incorrect'))+' · ':''}${item.correctAnswer}`),
      el('p',{class:'mt-3 whitespace-pre-wrap'},item.questionText),
      el('p',{},`${uz?'Sizning javobingiz':'Your answer'}: ${item.studentAnswer||'—'}`),
      el('p',{},`${uz?'To‘g‘ri javob':'Correct answer'}: ${item.correctAnswer}`),
      item.explanation?el('p',{class:'mt-2 whitespace-pre-wrap'},item.explanation):null,
      item.evidenceQuote?el('blockquote',{},item.evidenceQuote):null,
      item.evidence?.passageNo?el('p',{class:'text-xs text-ink-500'},`Passage ${item.evidence.passageNo} · ${uz?'Paragraf':'Paragraph'} ${item.evidence.paragraph||''}`):null)));
}
