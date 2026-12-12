// This function runs inside the gated authored document. Keep its dependencies
// explicit, since the parent and the paper have separate JS environments.
function install(token){
 document.addEventListener('DOMContentLoaded',()=>{
  if(typeof DATA==='undefined'||!DATA.practice)return;
  const rows=DATA.questions, byId=id=>document.getElementById(id);
  function make(tag,text,cls){
   const node=document.createElement(tag);
   if(text!=null)node.textContent=text;
   if(cls)node.className=cls;
   return node;
  }
  function btn(label,id,click){
   const b=make('button',label,'btn');
   b.type='button';if(id)b.id=id;b.onclick=click;return b;
  }
  const key=q=>rows[q].practiceKey||DATA.answers[q];
  const options=r=>r.reviewOptions||r.options||[];
  const members=q=>rows[q].reviewGroup||[q];
  const prompt=r=>r.reviewPrompt||r.prompt;
  const caption=qs=>'Q'+(qs.length===1?qs[0]:qs[0]+'–'+qs.at(-1))+'. '+prompt(rows[qs[0]]);
  const evidence=r=>r.reviewExcerpt||r.evidence;
  const count=r=>r.reviewSelectionCount||members(r.q).length;
  // The original papers have different markup for tables, diagrams and map
  // labels. Preserve that context without cloning interactive exam controls.
  const templates=new Map();
  function reference(row){
   if(!templates.has(row.part)){
    const temp=make('template');
    temp.innerHTML=PARTS[row.part];
    const body=temp.content;
    body.querySelectorAll('script,iframe,object,embed,style,link,audio,video,button').forEach(n=>n.remove());
    for(const field of body.querySelectorAll('input,select,textarea')){
     const num=field.closest('[data-q]')?.dataset.q||field.id.match(/^q(\d+)/)?.[1];
     field.replaceWith(document.createTextNode(field.type==='radio'||field.type==='checkbox'?'':(' ___ '+(num?'('+num+') ':''))));
    }
    for(const el of body.querySelectorAll('*')){
     for(const attr of [...el.attributes]){
      if(/^on|^for$|^autofocus$|^tabindex$|^contenteditable$/i.test(attr.name)||
        (attr.name==='id'&&!el.closest('svg'))||attr.name.startsWith('data-'))el.removeAttribute(attr.name);
     }
     if(el.matches('img,svg')){el.style.maxWidth='100%';el.style.height='auto';}
    }
    templates.set(row.part,body);
   }
   const source=templates.get(row.part);
   const ref=make('details');
   ref.dataset.paperReference=row.q;
   ref.style.cssText='margin:8px 0;overflow:auto;max-width:100%';
   ref.append(make('summary','Exam questions and instructions · Part '+row.part));
   // Build the larger reference only when opened.
   ref.ontoggle=()=>{if(ref.open&&ref.childElementCount===1)ref.append(source.cloneNode(true));};
   return {ref,visual:row.mapQuestion?source.querySelector('svg,img')?.cloneNode(true):null};
  }
  function context(r,showMap=true){
   const wrap=make('div');
   const instruction=make('p',r.instruction);
   instruction.dataset.answerLimit=r.q;
   instruction.style.fontWeight='600';
   const {ref,visual}=reference(r);
   if(visual&&showMap){
    const box=make('figure');box.style.cssText='margin:12px auto;text-align:center;overflow:auto';
    box.dataset.questionMap=r.q;box.append(visual);wrap.append(box);
   }
   wrap.append(instruction,ref);
   return wrap;
  }
  // One playback owner. Cancelling a clip must also cancel an outstanding seek
  // and pause the media element, even when its original button has disappeared.
  const player=byId('sharedAudio'),nativeStop=stopActiveClip;
  let clip=null;
  function stop(){
   if(!clip)return;
   const old=clip;clip=null;
   old.events.abort();clearTimeout(old.timer);
   player.pause();
   old.button.textContent=old.label;
   old.button.classList.remove('clip-playing');
   old.button.setAttribute('aria-pressed','false');
  }
  stopActiveClip=function(){stop();nativeStop();};
  function play(qs,button){
   if(clip?.button===button){stop();return;}
   stopActiveClip();player.pause();
   const ranges=qs.map(q=>rows[q].reviewClip||[rows[q].timeStart,rows[q].timeEnd]);
   const start=Math.min(...ranges.map(r=>r[0])),end=Math.max(...ranges.map(r=>r[1]));
   if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start)return toast('Clip unavailable');
   if(DATA.test_id==='listening-test-8')setAudioPart(rows[qs[0]].part,false);
   const owner=clip={button,label:button.textContent,events:new AbortController()};
   const listen=(event,handler)=>player.addEventListener(event,handler,{signal:owner.events.signal});
   const fail=()=>{if(clip===owner){stop();toast('Audio could not start. Please retry.');}};
   const check=()=>{
    if(clip!==owner)return;
    clearTimeout(owner.timer);
    if(!button.isConnected||player.ended)return stop();
    if(player.seeking||player.paused)return;
    const remaining=end-player.currentTime;
    if(remaining<=0.015){stop();return;}
    owner.timer=setTimeout(check,Math.min(200,Math.max(15,remaining*1000/player.playbackRate)));
   };
   listen('ended',check);listen('timeupdate',check);listen('seeked',check);listen('ratechange',check);
   listen('error',fail);
   listen('playing',()=>{
    if(clip!==owner)return;
    button.textContent='⏸ Pause';button.classList.add('clip-playing');
    button.setAttribute('aria-pressed','true');check();
   });
   listen('pause',()=>{if(clip===owner&&player.paused&&!player.seeking)stop();});
   const begin=()=>{
    if(clip!==owner||!button.isConnected)return;
    try{player.currentTime=start;player.play()?.catch(fail);}catch{fail();}
   };
   if(player.readyState>0)begin();
   else player.addEventListener('loadedmetadata',begin,{once:true,signal:owner.events.signal});
  }
  function listenButton(qs,label='▶ Listen to short clip'){
   const b=btn(label,null,()=>play(qs,b));b.dataset.questionClip=qs.join(',');return b;
  }
  addEventListener('pagehide',stop);
  document.addEventListener('click',e=>{
   if(e.target.closest?.('[data-back],[data-open],[data-rpart],[data-review-question],[data-retryq],#reviewAudio button'))stop();
  },true);
  const render=renderReview;
  renderReview=function(){
   stop();render();
   const seen=new Set(),checked=state.reviewChecked.has(reviewPart);
   for(let q=reviewPart*10-9;q<=reviewPart*10;q++){
    const card=byId('la-review-card-'+q),row=rows[q];
    if(!card)continue;
    const audio=card.querySelector('.evidence button');
    if(audio){
     const actual=Number(audio.dataset.evidenceQuestion)||q;
     audio.replaceWith(listenButton([actual],audio.textContent));
    }
    if(seen.has(q))continue;
    const qs=members(q),box=card.querySelector('.review-answer-box');
    if(!box)continue;
    const heading=card.querySelector('h3');
    heading.textContent=caption(qs);
    box.before(context(row));
    if(count(row)===1){
     for(const el of box.querySelectorAll('[data-review-radio]')){
      const text=el.nextElementSibling;
      if(text&&!text.textContent.startsWith(el.value+'. '))text.prepend(el.value+'. ');
     }
     continue;
    }
    const field=make('fieldset',null,'review-answer-options');
    field.dataset.reviewGroup=qs.join(',');
    field.append(make('legend','Your review answer'));
    const selected=new Set(qs.flatMap(n=>(state.reviewAnswers[n]||'').split(',')).map(s=>s.trim().toUpperCase()).filter(Boolean));
    const inputs=qs.map(n=>{
     const el=make('input');el.type='hidden';el.dataset.reviewInput=n;el.value=state.reviewAnswers[n]||'';return el;
    });
    for(const option of options(row)){
     const input=make('input'),label=make('label');
     input.type='checkbox';input.value=option.code;input.checked=selected.has(option.code);input.disabled=checked;
     input.onchange=()=>{
      if(input.checked&&selected.size>=count(row)){input.checked=false;return;}
      if(input.checked)selected.add(input.value);else selected.delete(input.value);
      const values=[...selected];
      qs.forEach((n,i)=>{state.reviewAnswers[n]=inputs[i].value=qs.length===1?values.sort().join(','):values[i]||'';});
      saveStored();
     };
     label.append(input,make('span',option.code+'. '+option.text));field.append(label);
    }
    box.replaceChildren(field,...inputs);
    for(const n of qs.slice(1)){
     seen.add(n);
     const other=byId('la-review-card-'+n);
     if(!other)continue;
     other.querySelector('.review-answer-box')?.remove();
     other.querySelector('h3')?.remove();
     other.classList.remove('review-card');
     if(other.classList.contains('bad-card'))card.classList.add('bad-card');
     if(checked)other.prepend(make('h4','Q'+n));
     card.append(other);
     const link=document.querySelector('[data-review-question="'+n+'"]');
     if(link)link.onclick=()=>{card.scrollIntoView({block:'nearest'});card.focus({preventScroll:true});};
    }
   }
  };
  // Use the published course identifiers for progress even when the visible
  // heading is corrected or several answer slots share one question.
  const positions={},drafts=new Map();
  const names={matching:'Matching',map:'Map',completion:'Completion',mcq:'MCQ',multi:'Multiple answers'};
  function drill(kind){
   stop();
   const list=DATA.practice[kind],index=positions[kind]||0;
   const {unit,questions:qs}=list[index],row=rows[qs[0]],limit=count(row);
   const host=byId(kind+'Host'),card=make('div',null,'practice-card');
   const group=make('div',null,'practice-options'),feedback=make('div');
   const nav=make('div');
   nav.style.cssText='display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:16px';
   feedback.setAttribute('role','status');
   host.replaceChildren(card);
   const main=host.closest('main');
   if(main?.querySelector('h1'))main.querySelector('h1').textContent=names[kind]+' Mastery';
   main?.querySelector(':scope > .muted')?.remove();
   card.append(make('div',names[kind]+' '+(index+1)+' / '+list.length,'muted'),
    make('h2',caption(qs)),context(row),listenButton(qs));
   const draft=drafts.get(unit)||{values:[],prediction:''};drafts.set(unit,draft);
   const selected=new Set(draft.values);
   const check=btn('Check',null,()=>{
    const entered=[...selected];
    const correct=limit>1?key(qs[0]).split(',').concat(qs.slice(1).map(key)):qs.map(key);
    const ok=limit>1?entered.length===limit&&correct.every(c=>selected.has(c)):
      answerOk(qs[0],entered[0]||'');
    const box=make('div',null,'feedback');
    box.append(make('b',ok?'Correct':'Incorrect',ok?'ok':'bad'),make('p','Correct answer · '+correct.join(' + ')));
    for(const n of qs){
     const r=rows[n];
     box.append(make('p',key(n)+' · '+evidence(r)));
     if(r.why&&!/no question|no precise|no individual|supplied recording|user-provided/i.test(r.why))box.append(make('p',r.why));
     if(kind==='mcq'&&r.trap)box.append(make('p',r.trap));
    }
    feedback.replaceChildren(box);window.laCourseWork?.(kind,{[unit]:entered.join(',')});
   });
   check.classList.add('primary');check.dataset.drillCheck=kind;
   const changed=()=>{draft.values=[...selected];check.disabled=selected.size!==limit;feedback.replaceChildren();};
   if(kind==='mcq'){
    const predict=make('textarea');predict.placeholder='Predict your answer before opening the choices';
    predict.setAttribute('aria-label','Your prediction');predict.value=draft.prediction;
    predict.style.cssText='display:block;width:100%;margin:12px 0;padding:10px';
    predict.oninput=()=>{draft.prediction=predict.value;};
    const reveal=btn('Show options',null,()=>{group.hidden=false;group.style.display='';reveal.remove();});
    if(!selected.size){group.hidden=true;group.style.display='none';card.append(predict,reveal);}
    else card.append(predict);
   }
   if(options(row).length){
    for(const option of options(row)){
     const b=btn(option.code+'. '+option.text,null,()=>{
      if(selected.has(option.code))selected.delete(option.code);
      else{
       if(limit===1)selected.clear();
       if(selected.size>=limit)return;
       selected.add(option.code);
      }
      for(const choice of group.children){
       const on=selected.has(choice.dataset.practiceChoice);
       choice.classList.toggle('selected',on);choice.setAttribute('aria-pressed',String(on));
      }
      changed();
     });
     b.dataset.practiceChoice=option.code;b.className='practice-option';
     b.classList.toggle('selected',selected.has(option.code));
     b.setAttribute('aria-pressed',String(selected.has(option.code)));group.append(b);
    }
   }else{
    const input=make('input');input.id='completionAnswer';input.className='review-answer-input';
    input.placeholder='Type your answer';input.autocomplete='off';input.value=draft.values[0]||'';
    input.setAttribute('aria-label',caption(qs));input.maxLength=500;
    input.oninput=()=>{selected.clear();if(input.value.trim())selected.add(input.value);changed();};
    input.onkeydown=e=>{if(e.key==='Enter')check.click();};group.append(input);
   }
   changed();
   function move(by){
    stop();positions[kind]=(index+by+list.length)%list.length;drill(kind);host.scrollIntoView({block:'start'});
   }
   nav.append(btn('← Previous',kind+'Prev',()=>move(-1)),btn('Next →',kind+'Next',()=>move(1)));
   card.append(group,check,feedback,nav);
  }
  if(typeof renderMapMastery==='function')renderMapMastery=()=>drill('map');
  if(typeof renderChooseTwo==='function')renderChooseTwo=()=>drill('multi');
  if(typeof renderMatching==='function')renderMatching=()=>drill('matching');
  if(typeof renderMap==='function')renderMap=()=>drill('map');
  if(typeof renderMCQ==='function')renderMCQ=()=>drill('mcq');
  if(typeof renderMulti==='function')renderMulti=()=>drill('multi');
  if(typeof renderCompletion==='function')renderCompletion=()=>drill('completion');
  if(DATA.practice.multi&&!ACTIVITIES.some(item=>item[0]==='multi')){
   ACTIVITIES.splice(ACTIVITIES.findIndex(item=>item[0]==='completion'),0,
    ['multi','','Multiple answers','Practise grouped questions in either order.']);
  }
  ACTIVITIES.forEach((item,i)=>{
   item[1]=String(i+1).padStart(2,'0');
   if(DATA.practice[item[0]]){
    const list=DATA.practice[item[0]];
    item[2]=names[item[0]]+' Mastery';
    const ranges=[];
    for(const q of list.flatMap(o=>o.questions)){
     if(ranges.at(-1)?.end===q-1)ranges.at(-1).end=q;
     else ranges.push({start:q,end:q});
    }
    item[3]=list.length+' exercises · '+ranges.map(r=>'Q'+r.start+(r.start===r.end?'':'–'+r.end)).join(', ');
   }
   if(item[0]==='vocab')item[3]=DATA.vocabulary.length+' words and expressions · Study and practise the complete list.';
  });
  renderHub();laCoursePaint(window.laInitialCourseStatus);

  const saved=new Set();
  const send=(op,data)=>parent.postMessage({channel:'learners-area-authored-v1',token,op,...data},'*');
  const study=renderVocabStudy;
  renderVocabStudy=function(){
   study();
   const cards=byId('vocabHost').querySelectorAll('.vocab-card');
   cards.forEach((card,i)=>{
    const v=DATA.vocabulary[i],button=card.querySelector('button[onclick*="saveWord"]')||card.querySelector('button:last-of-type');
    if(!button)return;
    for(const p of card.querySelectorAll('p'))if(/^(Collocations|Paraphrases):\s*$/.test(p.textContent))p.remove();
    button.removeAttribute('onclick');button.dataset.addWord=i;
    button.textContent=saved.has(i)?'Saved':'＋ Vocabulary';
    button.onclick=()=>{
     const pos=button.getBoundingClientRect();
     send('word',{mode:'vocab',word:v.headword,x:pos.left,y:pos.bottom,index:i});
    };
   });
  };
  addEventListener('message',e=>{
   const d=e.data;
   if(e.source!==parent||d?.token!==token||d.channel!=='learners-area-vocabulary-saved')return;
   if(DATA.vocabulary[d.index]?.headword!==d.word)return;
   saved.add(d.index);const b=document.querySelector('[data-add-word="'+d.index+'"]');
   if(b)b.textContent='Saved';
  });
  const list=renderRetry;
  renderRetry=function(){
   stop();list();
   const seen=new Set();
   for(const b of document.querySelectorAll('[data-retryq]')){
    const q=Number(b.dataset.retryq),qs=members(q);
    if(seen.has(qs[0])){b.closest('.retry-item')?.remove();continue;}
    seen.add(qs[0]);
    const label=b.closest('.retry-item')?.querySelector('span');
    if(label)label.textContent=caption(qs);
    b.dataset.retryMembers=qs.filter(n=>state.results.some(r=>r.q===n&&!r.ok)).join(',');
   }
   window.laPaintRetries?.();
  };
  window.laRetryMaterial=q=>{
   const qs=members(q),r=rows[qs[0]],root=byId('retryPractice');
   const card=make('div',null,'practice-card');
   card.append(make('h2',caption(qs)),context(r),listenButton(qs));
   if(options(r).length){
    const choices=make('div',null,'practice-options');
    for(const option of options(r)){
     const b=btn(option.code+'. '+option.text);
     b.className='practice-option';b.dataset[count(r)>1?'retryMulti':'rchoice']=option.code;
     choices.append(b);
    }
    card.append(choices);
    if(count(r)>1)card.append(btn('Check answers','retryMultiCheck'));
   }else{
    const input=make('input');input.id='retryInput';input.className='review-answer-input';
    card.append(input,btn('Check','retryCheck'));
   }
   const panel=make('div');panel.id='retryFeedback';card.append(panel);root.replaceChildren(card);
   return count(r)>1?qs:null;
  };
 });
}
export function practiceMaterial(token){return '('+install.toString()+')('+JSON.stringify(token)+');';}
