import {reviewChoices} from './review-choices.js';
import {evidenceRange,reviewTranscriptMatch} from './review-evidence.js';
export {evidenceRange};

export function reviewMaterial(data,part){
 if(!Number.isInteger(part)||part<1||part>4)throw Error('Review part unavailable');
 const range=data?.part_audio_boundaries?.[part],transcript=data?.transcript?.[part];
 const incompleteSource=data?.test_id==='listening-test-10';
 if(!range||!Number.isFinite(range.start)||!Number.isFinite(range.end)||range.start<0||range.end<=range.start||typeof transcript!=='string'||!incompleteSource&&!transcript.trim())throw Error('Review transcript or audio mapping unavailable');
 for(let q=(part-1)*10+1;q<=part*10;q++){const d=data.questions?.[q];if(typeof data.answers?.[q]!=='string'||!data.answers[q].trim()||data.alternatives?.[q]!==undefined&&(!Array.isArray(data.alternatives[q])||data.alternatives[q].some(v=>typeof v!=='string'||!v.trim()))||!d||d.q!==q||d.part!==part||!['prompt','answer','evidence','why','trap'].every(k=>typeof d[k]==='string')||!['paraphrase','mistakeType'].every(k=>d[k]===undefined||typeof d[k]==='string')||!incompleteSource&&(!Number.isFinite(d.timeStart)||!Number.isFinite(d.timeEnd)||d.timeStart<range.start||d.timeEnd>range.end||d.timeEnd<=d.timeStart))throw Error('Review feedback or question mapping unavailable');}
 return {start:range.start,end:range.end,transcript,incompleteSource};
}
export function reviewProgress(value){
 const object=v=>v&&typeof v==='object'&&!Array.isArray(v),count=v=>Number.isSafeInteger(v)&&v>=0;
 if(!object(value)||Object.keys(value).some(k=>!['activities','completed','total','complete'].includes(k))||!object(value.activities)||!object(value.activities.review)||!count(value.completed)||!count(value.total)||value.completed>value.total||typeof value.complete!=='boolean'||value.complete!==(value.total>0&&value.completed===value.total))throw Error('Invalid Review progress');
 for(const [key,v]of Object.entries(value.activities)){if(!['exam','review','script','mcq','matching','map','multi','completion','vocab','retry'].includes(key)||!object(v)||!count(v.done)||!count(v.total)||v.done>v.total||typeof v.complete!=='boolean'||typeof v.available!=='boolean'||v.total>0&&v.complete!==(v.done===v.total))throw Error('Invalid Review progress');}
 if(value.complete&&Object.values(value.activities).some(v=>v.available&&!v.complete))throw Error('Inconsistent Review completion');
 return value;
}
/** Wrap original renderer/trainer; keep the original checker for single-answer questions. */
export function originalReviewV16(token){return `(()=>{document.addEventListener('DOMContentLoaded',()=>{
 if(typeof renderReview!=='function'||typeof DATA==='undefined')return;
 const material=${reviewMaterial.toString()},locate=${evidenceRange.toString()},
  transcriptMatch=${reviewTranscriptMatch.toString()},choiceResults=${reviewChoices.toString()},token=${JSON.stringify(token)};
 const feedbackFields=['answer','evidence','why','trap','paraphrase','mistakeType','timeStart','timeEnd'];
 const grade=answerOk;
 let choices=null;
 answerOk=function(question,value){return choices?.get(Number(question))?.correct??(grade(question,value)||Boolean(String(value??"").trim()&&String(DATA.answers?.[question]).trim().toLowerCase()===String(value).trim().toLowerCase()));};
 let disposed=false,paintedPart=null,rendering=false,lastView='';
 const reportView=()=>{const reviewActive=active(),part=reviewActive?reviewPart:null,key=reviewActive+':'+part;if(lastView===key)return;lastView=key;parent.postMessage({channel:'learners-area-authored-v1',token,op:'view',hub:document.getElementById('hub')?.style.display!=='none',reviewActive,reviewPart:part},'*');};
 const viewObserver=new MutationObserver(reportView);viewObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','style']});

 const audio=()=>document.getElementById('sharedAudio'),active=()=>document.getElementById('activity-review')?.classList.contains('active');
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 let trainerEvents,renderedTrainer;
 const cleanup=cleanupTrainer;
 cleanupTrainer=function(){trainerEvents?.abort();trainerEvents=null;renderedTrainer=null;return cleanup();};
 const train=renderTrainer;
 renderTrainer=function(el,start,end){
  if(el?.id==='reviewAudio'&&paintedPart===reviewPart&&trainerCtl&&renderedTrainer?.el===el&&
   renderedTrainer.start===start&&renderedTrainer.end===end)return;
  const result=train(el,start,end);
  const player=audio(),range=el?.querySelector('[data-arange],[data-audioseek],.trainer-range'),
   time=el?.querySelector('[data-atime],[data-audiotime],.trainer-time'),
   play=el?.querySelector('[data-aplay],[data-audioplay],.trainer-play');
  if(!player||!range||!time||!play)return result;
  const update=()=>{
   if(!el.isConnected)return;
   const finish=end>=9999?(Number.isFinite(player.duration)?Math.max(start,player.duration):start):end;
   const position=Math.max(start,Math.min(finish,player.currentTime));
   const relative=!range.hasAttribute('data-arange');
   const maximum=String(relative?finish-start:finish);
   if(finish>start&&range.max!==maximum)range.max=maximum;
   range.value=String(relative?position-start:position);
   const clock=fmt(position-start)+' / '+(finish>start?fmt(finish-start):'--:--');
   if(time.textContent!==clock)time.textContent=clock;
   const playing=!player.paused&&!player.ended&&position<finish;
   if(!play.hasAttribute('data-la-audio-pending'))play.textContent=playing?'⏸ Pause':'▶ Play';
   play.classList.toggle('clip-playing',playing);
   play.setAttribute('aria-pressed',String(playing));
  };
  renderedTrainer={el,start,end};
  if(range.matches('.trainer-range'))range.oninput=()=>{
   stopActiveClip();
   player.currentTime=start+Number(range.value);
   update();
  };
  trainerEvents=new AbortController();
  for(const event of ['playing','pause','timeupdate','seeked','loadedmetadata','durationchange','ended','error']){
   player.addEventListener(event,update,{signal:trainerEvents.signal});
  }
  range.addEventListener('input',update,{signal:trainerEvents.signal});
  update();
  return result;
 };
 const original=renderReview;renderReview=function(){if(disposed)return;reportView();let data;try{data=material(DATA,reviewPart);}catch(error){stopAllAudio();for(const tab of document.querySelectorAll('[data-rpart]')){const selected=Number(tab.dataset.rpart)===reviewPart;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;tab.classList.toggle('active',selected);}const host=document.getElementById('reviewHost');host.replaceChildren();const p=node('p',error.message);p.setAttribute('role','alert');const retry=node('button','Retry Review');retry.className='btn';retry.onclick=()=>renderReview();host.append(p,retry);return;}
 const groups=choiceResults(DATA,reviewPart,state.reviewAnswers),originalRows=new Map();
 for(let q=(reviewPart-1)*10+1;q<=reviewPart*10;q++){
  const row=DATA.questions[q],matched=groups.get(q)?.row??row;
  if(matched===row&&!row.reviewOptions&&!row.reviewPrompt&&!row.practiceKey)continue;
  originalRows.set(q,row);
  DATA.questions[q]={...row,prompt:row.reviewPrompt??row.prompt,options:row.reviewOptions??row.options,
   ...Object.fromEntries(feedbackFields.map(key=>[key,matched[key]])),answer:matched.practiceKey??matched.answer};
 }
 choices=groups;
 rendering=true;
 try{original();paintedPart=reviewPart;}
 finally{
  for(const [q,row] of originalRows)DATA.questions[q]=row;
  choices=null;rendering=false;
 }
 // Source clip buttons are replaced on Check/Retry; never retain a detached clip.
 if(activeClip?.button&&!activeClip.button.isConnected){audio().pause();stopActiveClip();}
 const host=document.getElementById('reviewHost');
 const status=node('p','Self-study checking is separate from server course progress.');status.dataset.reviewProgress='';status.setAttribute('role','status');status.setAttribute('aria-live','polite');host.prepend(status);
 const nav=node('nav');nav.setAttribute('aria-label','Review questions');nav.className='tabs';
 for(const card of host.querySelectorAll('.review-card')){const q=Number(card.querySelector('[data-review-input],[data-review-radio]')?.dataset.reviewInput||card.querySelector('[data-review-radio]')?.dataset.reviewRadio);if(!q)continue;card.id='la-review-card-'+q;card.tabIndex=-1;const jump=node('button','Q'+q);jump.type='button';jump.className='btn';jump.dataset.reviewQuestion=String(q);jump.setAttribute('aria-controls',card.id);jump.onclick=()=>{card.scrollIntoView({block:'nearest'});card.focus({preventScroll:true});};nav.append(jump);}
 for(const card of host.querySelectorAll('.review-card')){
  const q=Number(card.id.replace('la-review-card-',''));
  const row=DATA.questions[q],limit=row?.reviewSelectionCount;
  if(!limit)continue;
  const old=card.querySelector('[data-review-input]');
  if(!old)continue;
  const field=node('fieldset'),legend=node('legend','Choose '+limit+' answers');
  field.className='review-answer-options';field.append(legend);
  const selected=new Set((state.reviewAnswers[q]??'').split(',').map(value=>value.trim().toUpperCase()).filter(Boolean));
  for(const option of row.reviewOptions){
   const input=node('input'),label=node('label');
   input.type='checkbox';input.value=option.code;input.checked=selected.has(option.code);
   input.disabled=state.reviewChecked.has(reviewPart);
   input.onchange=()=>{
    if(input.checked&&selected.size>=limit){input.checked=false;return;}
    if(input.checked)selected.add(option.code);else selected.delete(option.code);
    state.reviewAnswers[q]=[...selected].sort().join(',');
    saveStored();
   };
   label.append(input,node('span',option.code+'. '+option.text));
   field.append(label);
  }
  old.replaceWith(field);
 }
 status.after(nav);
 if(!state.reviewChecked.has(reviewPart))return;
 const details=node('details'),summary=node('summary',(data.transcript.trim()?'Full transcript · Part ':'Verified transcript unavailable · Part ')+reviewPart),text=node('div',data.transcript||'The supplied text does not match these questions. No transcript has been verified for this Part.'),message=node('p');details.dataset.reviewTranscript='';text.className='transcript';text.tabIndex=0;text.setAttribute('role','region');text.setAttribute('aria-label','Full transcript for part '+reviewPart);message.setAttribute('role','status');details.append(summary,text,message);host.append(details);
 for(const card of host.querySelectorAll('.review-card')){
  const q=Number(card.id.replace('la-review-card-',''));
  const row=groups.get(q)?.row??DATA.questions[q];
  const alignedClip=row.reviewClip;
  const split=DATA.test_id==='listening-test-8';
  const authoredClip=!split&&!data.incompleteSource&&(row.timeStart!==data.start||row.timeEnd!==data.end);
  const hasClip=Boolean(alignedClip)||authoredClip;
  const clip=card.querySelector('.evidence button[onclick]');
  if(clip&&alignedClip){
   const [start,end]=alignedClip;
   const partStart=split?0:data.start;
   const fileOffset=split?(reviewPart-1)*1000:0;
   clip.dataset.evidenceQuestion=String(row.q);
   clip.removeAttribute('onclick');
   clip.textContent='▶ '+(row.reviewExcerptKind==='evidence'?'Play evidence':'Play related passage')+
    ' · '+fmt(start-partStart)+'–'+fmt(end-partStart);
   clip.onclick=()=>playWindow(start+fileOffset,end+fileOffset,clip,true);
  }else if(clip&&!hasClip){
   clip.removeAttribute('onclick');
   clip.textContent='▶ Listen to full Part audio';
   clip.setAttribute('aria-label','Listen to Part '+reviewPart+' audio. Individual clip unavailable.');
   clip.onclick=()=>{
    document.getElementById('reviewAudio')?.querySelector('[data-areplay],[data-audiorestart],.trainer-replay')?.click();
   };
  }
  const hit=transcriptMatch(data.transcript,row,locate);
  const label=hit?.kind==='evidence'?'Find Q'+q+' evidence in transcript':
   hit?.kind==='clip'?'Show Q'+q+' audio in transcript':
   hit?'Find Q'+q+' wording in transcript':'Open Part transcript for Q'+q;
  const button=node('button',label);
  button.type='button';button.className='btn';button.dataset.reviewEvidence=String(q);
  button.onclick=()=>{
   text.replaceChildren();details.open=true;
   if(hit){
    const mark=node('mark',data.transcript.slice(hit.start,hit.end));
    mark.tabIndex=-1;
    text.append(document.createTextNode(data.transcript.slice(0,hit.start)),mark,document.createTextNode(data.transcript.slice(hit.end)));
    mark.scrollIntoView({block:'nearest'});mark.focus({preventScroll:true});
    message.textContent=hit.kind==='evidence'?'Evidence selected for Q'+q:
     hit.kind==='clip'?'Selected the transcript for the Q'+q+' audio window.':'Related wording selected for Q'+q;
   }else{
    text.textContent=data.transcript;
    message.textContent=hasClip?'The full transcript is open. Play the question clip for the relevant audio.':
     'The full transcript is open. Use the Part audio to review this answer.';
    text.focus();
   }
  };
  card.append(button);
 }
 details.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();details.open=false;summary.focus();}});
 };
 const progress=event=>{const d=event.data;if(event.source!==parent||d?.token!==token||d.channel!=='learners-area-review-progress'||!active()||d.part!==reviewPart||disposed)return;const status=document.querySelector('[data-review-progress]');if(!status)return;status.replaceChildren(document.createTextNode(d.phase==='saved'?'Server confirmed course progress. Self-study results are not exam grades.':d.phase==='saving'?'Saving course work. Waiting for server confirmation.':'Course save not confirmed. Own revisions are retained.'));
 if(d.phase==='error'){status.setAttribute('role','alert');const retry=node('button','Retry saving Review');retry.type='button';retry.className='btn';retry.dataset.reviewSaveRetry='';retry.onclick=()=>{const answers={};for(let q=(reviewPart-1)*10+1;q<=reviewPart*10;q++)if(state.reviewAnswers[q]?.trim())answers[q]=state.reviewAnswers[q];parent.postMessage({channel:'learners-area-authored-v1',token,op:'course',activity:'review',answers,manualRetry:true},'*');};status.append(retry);}else status.setAttribute('role','status');};
 addEventListener('message',progress);
 addEventListener('pagehide',()=>{disposed=true;trainerEvents?.abort();viewObserver.disconnect();removeEventListener('message',progress);});
 });})();`;}
