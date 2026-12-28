import {h,shuffle,gameButton,gameFrame,gameTimers,pronounceButton} from './game-common.js';
import {collocations} from './shared.js';
import {vocabularyCopy,fillCopy} from './copy.js';

/** Stable DOM faces let CSS animate the turn without replacing the painted card. */
export function flashcards(ctx,host,{words,source,marks:initial={},answer,batches=[],batchIndex=0,onBatch,progress={},save=async()=>true,ordered=false}){
 const g=ctx.dict.vocabulary.games,copy=vocabularyCopy(ctx),timers=gameTimers(ctx),marks={...initial},groups=batches.map(b=>({...b}));
 const skipped=new Set(Array.isArray(progress._handoff?.completed)?progress._handoff.completed:[]);
 let deck=Array.isArray(progress.deck)&&progress.deck.length
  ?progress.deck.map(key=>words.find(w=>w.id===key)).filter(Boolean)
  :ordered?[...words]:shuffle(words);
 let index=Number.isSafeInteger(progress.index)?Math.max(0,Math.min(progress.index,deck.length)):0;
 let pass=Number.isSafeInteger(progress.pass)?Math.max(1,progress.pass):1;
 let flipped=false,marking=null,article,announcement,flipButton,front,back,saveError='';

 // Deferred cards cycle in FIFO order once the main deck has been shown.
 let repeats=[];
 if(Array.isArray(progress.repeats)&&progress.deck?.length===deck.length){
  const restored=new Map();
  for(const item of progress.repeats){
   if(!Array.isArray(item))continue;
   const [card]=item;
   if(Number.isInteger(card)&&card>=0&&card<index){
    restored.set(card,deck.length);
   }
  }
  repeats=[...restored];
 }
 // Keep the first misses for the final review, even after their in-pass retry is resolved.
 const savedMisses=Array.isArray(progress.notYetThisPass)?new Set(progress.notYetThisPass):null;
 let notYetThisPass=new Set(deck.slice(0,index)
  .filter(word=>savedMisses?savedMisses.has(word.id):marks[word.id]==='notYet')
  .map(word=>word.id));
 for(const [position] of repeats)notYetThisPass.add(deck[position].id);
 const checkpoint=(nextIndex=index,pendingRepeats=repeats,misses=notYetThisPass)=>({
  deck:deck.map(word=>word.id),index:nextIndex,pass,notYetThisPass:[...misses],
  ...(pendingRepeats.length?{repeats:pendingRepeats}:{})
 });
 const skipConsumed=()=>{while(index<deck.length&&skipped.has(deck[index].id))index++;};
 const activePosition=()=>repeats[0]?.[1]<=index?repeats[0][0]:index;
 function* remainingPositions(){
  let repeat=0;
  for(let position=index;position<=deck.length;position++){
   while(repeats[repeat]?.[1]<=position)yield repeats[repeat++][0];
   if(position<deck.length&&!skipped.has(deck[position].id))yield position;
  }
 }
 function groupPanel(){if(!groups.length)return null;let unlocked=true;const panel=h('aside',{class:'flashcard-batches','data-flashcard-batches':'','aria-label':copy.batches},h('h3',{},copy.batches)),list=h('ol',{class:'flashcard-batch-list'});for(const group of groups){if(group.index===batchIndex){group.known=words.filter(w=>marks[w.id]==='known').length;group.complete=group.known===group.count;}group.unlocked=unlocked;unlocked=unlocked&&group.complete;list.append(h('li',{},gameButton('',()=>{if(group.unlocked&&!marking)onBatch?.(group.index);},{class:'flashcard-batch-button','data-flashcard-batch':group.index,'aria-current':group.index===batchIndex?'step':null,disabled:!group.unlocked||!!marking}),));const b=list.lastChild.firstChild;b.append(h('strong',{},group.label||fillCopy(copy.batch,{n:group.index+1})),h('span',{},fillCopy(copy.learned,{n:group.known,total:group.count})),!group.unlocked?h('span',{},copy.locked):h('span',{'aria-hidden':'true'},group.complete?'✓':'→'));}panel.append(list);return panel;}
 function completeView(){const current=groups.find(b=>b.index===batchIndex),next=groups.find(b=>b.index===batchIndex+1),panel=groupPanel();return h('div',{class:'flashcard-layout flashcard-completion-layout'},panel,gameFrame(ctx,'cards',`${count('known')}/${deck.length}`,h('section',{class:'flex flex-col items-center gap-4 py-6 text-center','data-flashcard-complete':'',role:'status','aria-live':'polite'},h('h2',{class:'font-display text-xl text-ink-900'},current?.complete&&!next?copy.allDone:g.passDone),h('p',{class:'text-sm text-ink-500'},`${source} · ${count('known')} ${g.learned} · ${count('notYet')} ${g.notYetLabel}`),h('div',{class:'flex flex-wrap justify-center gap-2'},count('notYet')?gameButton(g.reviewNotYet.replace('{count}',String(count('notYet'))),()=>start(true)):null,gameButton(g.reviewAll,()=>start(false),{'data-flashcard-repeat-section':''}),current?.complete&&next?.unlocked?gameButton(copy.nextBatch,()=>onBatch?.(next.index),{class:'btn-primary','data-next-flashcard-batch':''}):null))));}
 const count=kind=>kind==='notYet'?notYetThisPass.size:
  deck.filter(word=>marks[word.id]==='known'&&!notYetThisPass.has(word.id)).length;
 function syncFlip(){if(!article)return;article.dataset.flipped=String(flipped);article.dataset.flashcard=flipped?'answer':'definition';front.setAttribute('aria-hidden',String(flipped));back.setAttribute('aria-hidden',String(!flipped));front.inert=flipped;back.inert=!flipped;const position=activePosition(),w=deck[position],side=flipped?g.vocabularyAnswer:g.definition;announcement.textContent=side;article.setAttribute('aria-label',`${g.progress} ${position+1} ${g.of} ${deck.length}. ${side}. ${flipped?w.term:w.definitionEn}`);flipButton.textContent=flipped?g.showDefinition:g.flip;flipButton.setAttribute('aria-pressed',String(flipped));}
 let press;
 const turn=()=>{if(!marking){flipped=!flipped;syncFlip();}};
 function hasSelection(card){
  const selection=card.ownerDocument.getSelection();
  return selection?.rangeCount>0&&!selection.isCollapsed&&selection.getRangeAt(0).intersectsNode(card);
 }
 function turnOnClick(event){
  const started=press;press=null;
  if(event.target.closest('button')||event.detail>1||hasSelection(event.currentTarget))return;
  if(started&&(Math.hypot(event.clientX-started.x,event.clientY-started.y)>8||
    (started.type==='touch'&&event.timeStamp-started.time>450)))return;
  turn();
 }
 function revealActiveGroup(){
  const active=host.querySelector('.flashcard-batch-list [aria-current=step]');
  if(!active)return;
  const list=active.closest('.flashcard-batch-list');
  const rail=list.closest('[data-flashcard-batches]');
  const item=active.getBoundingClientRect();
  if(rail && rail.scrollHeight>rail.clientHeight){
   const viewport=rail.getBoundingClientRect();
   rail.scrollTop+=item.top<viewport.top?item.top-viewport.top:Math.max(0,item.bottom-viewport.bottom);
  }
  if(list.scrollWidth<=list.clientWidth)return;
  const bounds=list.getBoundingClientRect();
  list.scrollLeft+=item.left<bounds.left?item.left-bounds.left:Math.max(0,item.right-bounds.right);
 }
 function start(review){
  timers.cancel();skipped.clear();
  deck=review?words.filter(word=>notYetThisPass.has(word.id)):shuffle(words);
  index=0;repeats=[];notYetThisPass=new Set();flipped=false;marking=null;pass++;
  void save({...checkpoint(),_handoff:{completed:[]}});paint();
 }
 async function mark(known){
  if(marking||ctx.signal.aborted)return;
  const position=activePosition(),w=deck[position],isRepeat=position<index;
  marking=known?'known':'notYet';saveError='';
  for(const button of article.querySelectorAll('[data-mark]')){
   button.disabled=true;
   button.setAttribute('aria-pressed',String(button.dataset.mark===marking));
  }
  flipButton.disabled=true;

  const nextIndex=isRepeat?index:index+1;
  const nextRepeats=isRepeat?repeats.slice(1):[...repeats];
  const nextMisses=known?notYetThisPass:new Set([...notYetThisPass,w.id]);
  if(!known)nextRepeats.push([position,deck.length]);
  try{
   // Deferred appearances are practice within the same assessment pass.
   if(!isRepeat){
    if(!await answer(w.id,{kind:'self',known}))throw Error('assessment_failed');
    if(ctx.signal.aborted)return;
    marks[w.id]=marking;
   }
   const saved=await save(checkpoint(nextIndex,nextRepeats,nextMisses));
   if(!saved)throw Error('progress_save_failed');
  }catch{
   if(ctx.signal.aborted)return;
   marking=null;saveError=copy.saveFailed;paint();return;
  }
  if(ctx.signal.aborted)return;
  const learned=known;
  article.dataset.marking=learned?'known':'notYet';
  article.querySelector('.flashcard-back-actions').append(h('p',{class:`flashcard-mark-feedback ${learned?'is-learned':'is-not-yet'}`,role:'status','aria-live':'polite'},learned?g.learned:g.notYetLabel));
  timers.later(()=>{
   flipped=false;syncFlip();
   timers.later(()=>{
    index=nextIndex;repeats=nextRepeats;notYetThisPass=nextMisses;marking=null;
    skipConsumed();paint();
   },560);
  },520);
 }
 function paint(){if(ctx.signal.aborted)return;const position=activePosition(),w=deck[position];
  if(!w){host.replaceChildren(completeView());revealActiveGroup();return;}
  const queue=h('aside',{class:'flashcard-queue',tabIndex:0,'aria-label':g.queue,'data-flashcard-queue':''},h('div',{class:'flashcard-queue-heading'},h('strong',{},g.queue),h('span',{},g.queueHint)),h('ol',{class:'flashcard-queue-list'},[...remainingPositions()].map((cardPosition,offset)=>{
   const word=deck[cardPosition];
   return h('li',{class:'flashcard-queue-item '+(offset===0?'is-current':''),'data-card-queue-item':word.id},h('div',{class:'flashcard-queue-meta'},h('span',{},`${g.progress} ${cardPosition+1} ${g.of} ${deck.length}`),h('span',{},offset===0?g.current:g.remaining)),h('p',{},word.definitionEn));
  })));
  announcement=h('p',{class:'sr-only',role:'status','aria-live':'polite','data-flashcard-side-announcement':''});front=h('div',{class:'flashcard-face flashcard-face-front','data-flashcard-face':'definition'},h('span',{class:'flashcard-kicker'},g.definition),h('p',{class:'flashcard-definition'},w.definitionEn),h('p',{class:'flashcard-instruction'},g.flashcardInstruction));
  const extra=collocations(w.collocations);back=h('div',{class:'flashcard-face flashcard-face-back','data-flashcard-face':'answer'},h('div',{class:'flashcard-answer-toolbar'},pronounceButton(ctx,w.term)),h('div',{class:'flashcard-answer-body'},h('span',{class:'flashcard-kicker'},g.vocabularyAnswer),h('h3',{class:'flashcard-word'},w.term),w.partOfSpeech?h('p',{class:'flashcard-pos'},w.partOfSpeech):null,w.translationUz?h('p',{class:'flashcard-translation'},w.translationUz):null,extra.length?h('div',{class:'flashcard-extra-block'},h('span',{},g.collocations),h('div',{class:'flashcard-chips'},extra.map(x=>h('span',{},x)))):null,w.exampleSentence?h('div',{class:'flashcard-extra-block'},h('span',{},g.example),h('p',{class:'flashcard-example'},'“'+w.exampleSentence+'”')):null),h('div',{class:'flashcard-back-actions'},h('div',{class:'flex flex-wrap justify-center gap-2'},gameButton(g.known,()=>mark(true),{class:'btn-primary flashcard-mark-button','data-mark':'known','aria-pressed':marks[w.id]==='known'}),gameButton(g.notYet,()=>mark(false),{class:'btn-gold flashcard-mark-button','data-mark':'notYet','aria-pressed':marks[w.id]==='notYet'}))));
  article=h('article',{class:'flashcard-3d-card','data-flashcard':'definition','data-flipped':'false','data-card-motion':'full','aria-roledescription':g.flashcardRole,'aria-keyshortcuts':'Enter Space',tabIndex:0,
   onPointerDown:event=>{press={x:event.clientX,y:event.clientY,time:event.timeStamp,type:event.pointerType};},
   onPointerCancel:()=>{press=null;},onClick:turnOnClick,
   onKeyDown:event=>{if(event.target===article&&['Enter',' '].includes(event.key)){event.preventDefault();turn();}}},h('div',{class:'flashcard-3d-inner','data-flashcard-inner':''},front,back));
  flipButton=gameButton(g.flip,turn,{class:'flashcard-flip-button','data-flashcard-flip':'','aria-pressed':false});
  host.replaceChildren(h('div',{class:'flex flex-col gap-3','data-flashcard-workspace':''},h('header',{class:'flex flex-wrap items-end justify-between gap-3'},h('div',{class:'min-w-0'},h('h2',{class:'font-display text-xl text-ink-900','data-flashcard-source':''},source),h('p',{class:'text-xs text-ink-500','data-flashcard-progress':''},`${g.studyPass} · ${g.passLabel} ${pass} · ${g.progress} ${position+1} ${g.of} ${deck.length} · ${count('known')} ${g.learned} · ${count('notYet')} ${g.notYetLabel}`))),h('div',{class:'flashcard-layout grid min-w-0 items-start gap-4','data-flashcard-layout':''},groupPanel(),queue,h('section',{class:'min-w-0 flashcard-study-stage','aria-label':g.cards},saveError?h('p',{role:'alert','data-flashcard-save-error':''},saveError):null,announcement,h('div',{class:'flashcard-stage','data-flashcard-stage':''},h('div',{class:'flashcard-scene','data-flashcard-scene':''},article),h('div',{class:'flashcard-flip-row'},flipButton))))));syncFlip();revealActiveGroup();
 }
 skipConsumed();if(!Array.isArray(progress.deck)&&deck.length)void save(checkpoint());paint();
}

