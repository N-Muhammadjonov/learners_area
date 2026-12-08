import {el, listen} from '../../js/dom.js';

const CSS = `
.mock-native{color:#17212d;background:#fff;border:1px solid #cad3dd;border-radius:10px;overflow:hidden;font:16px/1.55 Arial,sans-serif;color-scheme:light}
.mock-native *{box-sizing:border-box}.mock-native button,.mock-native input,.mock-native select{font:inherit;color:inherit}
.mock-native-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 22px;background:#f5f7f9;border-bottom:1px solid #cad3dd}
.mock-native-tabs,.mock-native-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mock-native button{background:white;border:1px solid #aab8c7;border-radius:5px;padding:6px 11px;cursor:pointer}
html[data-theme] #root .mock-native[data-mock-native] :is(.mock-native-tabs,.mock-native-nav) button:hover,
.mock-native[data-mock-native] :is(.mock-native-tabs,.mock-native-nav) button:focus-visible{background:#e5f1ff!important;border-color:#476d95!important;color:#173f6b!important}
.mock-native[data-mock-native] :is(.mock-native-tabs,.mock-native-nav) button:focus-visible{outline:2px solid #287dbd;outline-offset:2px}
html[data-theme] #root .mock-native[data-mock-native] :is(input[type=text],select):is(:focus,:focus-visible,:hover){background:#f5faff!important;color:#17212d!important;border-color:#476d95!important}
.mock-native button[aria-selected=true]{background:#dfedfb;border-color:#155a9f;color:#124777}.mock-native-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));min-height:430px}
.mock-native-pane{min-width:0;padding:clamp(12px,2.4vw,24px);max-height:66vh;overflow:auto}.mock-native-pane:first-child{border-right:1px solid #cad3dd}.mock-native h3{font-size:21px;margin:0 0 18px}.mock-native h4{font-size:18px;margin:0 0 12px}
[data-mock-native="listening"] .mock-native-grid{grid-template-columns:minmax(0,1fr);min-height:0}
[data-mock-native="listening"] .mock-native-pane{max-height:none;overflow:visible}
[data-mock-native="listening"] .mock-native-pane:first-child{border-right:0;border-bottom:1px solid #cad3dd;background:#f5f7f9}
[data-mock-native="listening"] .mock-native-pane>div,[data-mock-native="listening"] .mock-native-audio{width:min(100%,52rem);margin-inline:auto}
.mock-native-audio audio:not([hidden]){width:100%;display:block}
.mock-native-audio p{margin:8px 0 0}
html[data-theme] #root .mock-native[data-mock-native] [data-mock-listening-status],
.mock-native[data-mock-native] [data-mock-listening-status]{color:#334155!important;opacity:1!important}
.mock-native [data-mock-listening-play][hidden]{display:none!important}
html[data-theme] #root .mock-native[data-mock-native] [data-mock-listening-play]:not([hidden]),
.mock-native [data-mock-listening-play]:not([hidden]){color:#173f6b!important;background:#e5f1ff!important;border-color:#476d95!important}
.mock-native p{margin:0 0 14px;white-space:pre-wrap}.mock-native-paragraph-label{font-weight:700}.mock-native-highlight-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 18px;border-bottom:1px solid #cad3dd;background:#fff}.mock-native-highlight-tools button:disabled{opacity:.48;cursor:default}.mock-native-highlight-hint{font-size:13px;color:#526378}.mock-native-mark{background:#ffe66d!important;color:#17212d!important;border-radius:2px}.mock-native-passage-paragraph{user-select:text;-webkit-user-select:text}.mock-native-group{margin-bottom:30px}.mock-native-question{padding:14px 0;border-bottom:1px solid #e1e7ed;scroll-margin-top:20px}
.mock-native :is(input,select){color-scheme:light!important}
html[data-theme] #root .mock-native[data-mock-native] :is(input[type=text],select),
.mock-native[data-mock-native] :is(input[type=text],select){border:1px solid #8c9eaf!important;border-radius:4px;background:#fff!important;color:#17212d!important;min-width:0;max-width:100%;padding:7px 9px}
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

// A passage can contain numbered sections without punctuation in imported content.
export function passageParagraphs(bodyText) {
  const lines=String(bodyText||'').split(/\r?\n/).filter(line=>line.trim());
  const labels=lines.map(line=>line.match(/^\s*([A-Z])(?:\.\s+|\s+)(\S[\s\S]*)$/));
  // Do not turn an ordinary sentence beginning with "A" into a section label.
  const labelled=labels.length>1&&labels.every((match,index)=>match&&match[1]===String.fromCharCode(65+index));
  return lines.map((line,index)=>labelled
    ? el('p',{class:'mock-native-passage-paragraph'},el('strong',{class:'mock-native-paragraph-label'},labels[index][1]+'. '),labels[index][2])
    : el('p',{class:'mock-native-passage-paragraph'},line.trim()));
}

function mergeHighlightRanges(ranges){
  const sorted=ranges.filter(r=>Number.isSafeInteger(r[0])&&Number.isSafeInteger(r[1])&&r[0]>=0&&r[1]>r[0]).sort((a,b)=>a[0]-b[0]);
  const merged=[];
  for(const [start,end] of sorted){
    const last=merged.at(-1);
    if(last&&start<=last[1])last[1]=Math.max(last[1],end);
    else merged.push([start,end]);
  }
  return merged;
}

function attachExamHighlights(root,toolbar,signal,storageKey){
  const doc=root.ownerDocument;
  const win=doc.defaultView;
  const blocks=[...root.querySelectorAll('.mock-native-passage-paragraph,.mock-native-group > p,.mock-native-group > h4,.mock-native-question > p,.mock-native-question[data-highlight-inline],.mock-native-stimulus,.mock-native-legend li,.mock-native-choice')].filter(block=>!block.closest('select'));
  const state=Object.create(null);
  let pending=[];
  if(storageKey){
    try{
      const saved=JSON.parse(win.sessionStorage.getItem(storageKey)||'{}');
      blocks.forEach((block,index)=>{
        if(Array.isArray(saved[index]))state[index]=mergeHighlightRanges(saved[index].filter(r=>Array.isArray(r)&&r[1]<=block.textContent.length));
      });
    }catch{}
  }
  function persist(){
    if(storageKey)try{win.sessionStorage.setItem(storageKey,JSON.stringify(state));}catch{}
  }
  function paint(index){
    const block=blocks[index];
    for(const mark of block.querySelectorAll('mark.mock-native-mark'))mark.replaceWith(doc.createTextNode(mark.textContent));
    block.normalize();
    const walker=doc.createTreeWalker(block,4);
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    let offset=0;
    for(const node of nodes){
      const text=node.data,start=offset,end=start+text.length;offset=end;
      if(node.parentElement?.closest('select,textarea,button,option'))continue;
      const ranges=(state[index]||[]).filter(r=>r[0]<end&&r[1]>start);
      if(!ranges.length)continue;
      let cursor=0;const fragment=doc.createDocumentFragment();
      for(const range of ranges){
        const a=Math.max(0,range[0]-start),b=Math.min(text.length,range[1]-start);
        if(a>cursor)fragment.append(doc.createTextNode(text.slice(cursor,a)));
        fragment.append(el('mark',{class:'mock-native-mark'},text.slice(a,b)));cursor=b;
      }
      if(cursor<text.length)fragment.append(doc.createTextNode(text.slice(cursor)));
      node.replaceWith(fragment);
    }
  }
  const add=el('button',{type:'button',disabled:true,'data-mock-highlight-add':'','aria-label':'Highlight selected text'},'Highlight');
  const remove=el('button',{type:'button',disabled:true,'data-mock-highlight-remove':'','aria-label':'Remove highlight from selected text'},'Remove highlight');
  const clear=el('button',{type:'button',disabled:true,'data-mock-highlight-clear':'','aria-label':'Clear all highlights'},'Clear all');
  const message=el('span',{class:'mock-native-highlight-hint','aria-live':'polite'},'Select text to highlight');
  toolbar.append(add,remove,clear,message);
  function refresh(){
    add.disabled=!pending.length;
    remove.disabled=!pending.some(({index,start,end})=>(state[index]||[]).some(([a,b])=>a<end&&b>start));
    clear.disabled=!Object.values(state).some(r=>r.length);
    message.textContent=pending.length?'Text selected':'Select text to highlight';
  }
  function capture(){
    const selection=win.getSelection();
    pending=[];
    if(selection?.rangeCount&&!selection.isCollapsed){
      const range=selection.getRangeAt(0);
      if(root.contains(range.startContainer)&&root.contains(range.endContainer)){
        const isControl=node=>(node.nodeType===1?node:node.parentElement)?.closest('input,select,textarea,button,option');
        if(!isControl(range.startContainer)&&!isControl(range.endContainer)){
          blocks.forEach((block,index)=>{
            if(block.closest('[hidden]')||!range.intersectsNode(block))return;
            const prefix=doc.createRange();prefix.selectNodeContents(block);
            let start=0,end=block.textContent.length;
            if(block.contains(range.startContainer)){prefix.setEnd(range.startContainer,range.startOffset);start=prefix.toString().length;}
            if(block.contains(range.endContainer)){prefix.selectNodeContents(block);prefix.setEnd(range.endContainer,range.endOffset);end=prefix.toString().length;}
            if(end>start)pending.push({index,start,end});
          });
        }
      }
    }
    refresh();
  }
  function apply(mode){
    if(mode==='clear'){
      blocks.forEach((_,index)=>{if(state[index]?.length){delete state[index];paint(index);}});
    }else{
      for(const {index,start,end} of pending){
        const old=state[index]||[];
        state[index]=mode==='add'?mergeHighlightRanges([...old,[start,end]]):old.flatMap(([a,b])=>{
          if(b<=start||a>=end)return [[a,b]];
          return [[a,Math.min(b,start)],[Math.max(a,end),b]].filter(([x,y])=>y>x);
        });
        paint(index);
      }
    }
    win.getSelection()?.removeAllRanges();pending=[];persist();refresh();
  }
  // Keep the selection intact when the user presses the toolbar with a mouse.
  for(const button of [add,remove])listen(button,'mousedown',event=>event.preventDefault(),signal);
  listen(add,'click',()=>apply('add'),signal);
  listen(remove,'click',()=>apply('remove'),signal);
  listen(clear,'click',()=>apply('clear'),signal);
  listen(root,'mouseup',capture,signal);
  listen(root,'keyup',capture,signal);
  listen(doc,'selectionchange',()=>{if(root.isConnected)capture();},signal);
  // Right click a selected passage or question and use the same toolbar.
  listen(root,'contextmenu',event=>{
    capture();
    if(pending.length){event.preventDefault();(remove.disabled?add:remove).focus({preventScroll:true});}
  },signal);
  for(const index of Object.keys(state))paint(Number(index));
  refresh();
}

export function renderObjectiveMaterial({material, skill, answers, onAnswer, signal, audioWidget=null, onPartChange=()=>{}, highlightStorageKey=null}) {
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
  const highlightToolbar=el('div',{class:'mock-native-highlight-tools',role:'toolbar','aria-label':'Text highlighting'});
  const root = el('section', {class:'mock-native', 'data-mock-native':skill},
    el('style',{},CSS),
    el('header',{class:'mock-native-head'},el('strong',{},`Learners Area · ${skill==='reading'?'Reading':'Listening'}`),tabs),
    highlightToolbar,el('div',{class:'mock-native-grid'},left,right),navigation);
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
      row.setAttribute('data-highlight-inline','');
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
  let activePart=parts[0];
  const activate=(part)=>{
    if(!parts.includes(part))return;
    activePart=part;
    for(const item of panels)item.node.hidden=item.part!==part;
    for(const item of buttons)item.node.setAttribute('aria-selected',String(item.part===part));
    root.dataset.activePart=String(part);
    onPartChange({part,hasNext:parts.indexOf(part)<parts.length-1});
  };
  // Navigate within this mounted exam; never recreate its audio or answer inputs.
  root.advancePart=()=>{
    const next=parts[parts.indexOf(activePart)+1];
    if(next===undefined)return false;
    activate(next);
    right.scrollTop=0;
    left.scrollTop=0;
    return true;
  };
  for(const part of parts){
    const tab=el('button',{type:'button',role:'tab','aria-selected':String(part===parts[0])},`${skill==='reading'?'Passage':'Part'} ${part}`);
    listen(tab,'click',()=>activate(part),signal);tabs.append(tab);buttons.push({part,node:tab});
    if(skill==='reading'){
      const passage=passages.find(p=>Number(p.passageNo||String(p.id).replace(/\D/g,''))===part);
      const pane=el('article',{},el('h3',{},passage?.title||`Passage ${part}`),...passageParagraphs(passage?.bodyText));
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
  attachExamHighlights(root,highlightToolbar,signal,highlightStorageKey);
  activate(parts[0]);return root;
}

export function renderObjectiveReview(items,locale='en'){
  const uz=locale==='uz';
  const labels=uz
    ? {title:'Javoblar va izohlar',correct:'To‘g‘ri',incorrect:'Noto‘g‘ri',empty:'Javobsiz',
       response:'Sizning javobingiz',expected:'To‘g‘ri javob',alternatives:'Qabul qilinadigan boshqa javoblar',paragraph:'Paragraf'}
    : {title:'Answers and explanations',correct:'Correct',incorrect:'Incorrect',empty:'Unanswered',
       response:'Your answer',expected:'Correct answer',alternatives:'Other accepted answers',paragraph:'Paragraph'};
  const entries=items.map(item=>{
    const response=String(item.studentAnswer??'').trim();
    const status=response?(typeof item.isCorrect==='boolean'?(item.isCorrect?'correct':'incorrect'):''): 'empty';
    const tone=status==='correct'?'text-band-good':status==='incorrect'?'text-band-bad':'text-ink-500';
    const alternatives=(item.acceptedAnswers??[]).filter(value=>value!==item.correctAnswer);
    return el('details',{'data-mock-review-question':item.questionId,'data-mock-review-outcome':status},
      el('summary',{},el('strong',{},'Q'+item.number+' '),status?el('span',{class:tone},labels[status]):null),
      item.questionText?el('p',{class:'mt-3 whitespace-pre-wrap'},item.questionText):null,
      response?el('p',{},labels.response+': ',el('strong',{class:tone},response)):null,
      response&&item.correctAnswer&&status==='incorrect'
        ?el('p',{},labels.expected+': ',el('strong',{},String(item.correctAnswer))):null,
      response&&alternatives.length?el('p',{},labels.alternatives+': '+alternatives.join(' · ')):null,
      response&&item.explanation?el('p',{class:'mt-2 whitespace-pre-wrap'},item.explanation):null,
      response&&item.evidenceQuote?el('blockquote',{class:'text-[#17212d]'},item.evidenceQuote):null,
      response&&item.evidence?.passageNo?el('p',{class:'text-xs text-ink-500'},`Passage ${item.evidence.passageNo} · ${labels.paragraph} ${item.evidence.paragraph||''}`):null);
  });
  return el('details',{class:'mock-review','data-mock-objective-review':''},
    el('summary',{class:'font-medium'},labels.title),el('style',{},CSS),...entries);
}
