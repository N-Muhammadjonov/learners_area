import test from 'node:test';import assert from 'node:assert/strict';
import {setup,tick} from './staff-final30/harness.mjs';
import {flashcards} from '../modules/vocabulary/game-flashcards.js';
import {classicGame,matchingGame} from '../modules/vocabulary/game-classic.js';
import {typingRace} from '../modules/vocabulary/game-race.js';
import {mountGames} from '../modules/vocabulary/games.js';
const word=(id,term='run')=>({id,term,definitionEn:term==='run'?'move quickly':term==='walk'?'move on foot':'move through the air',translationUz:'yugurmoq',exampleSentence:'We run every day.',collocations:'run fast; run a business',partOfSpeech:'verb',acceptedTranslations:['sprint'],sourceType:'reading'});
function harness(id,words=[word('one')]){const h=setup({path:'/app/vocabulary/games/'+id+'?set=all',role:'student'}),queue=new Map(),calls=[];let serial=0,clock=1000;h.ctx.gameNow=()=>clock;h.ctx.gameSetTimeout=(fn,ms)=>{const id=++serial;queue.set(id,{fn,ms});return id;};h.ctx.gameClearTimeout=id=>queue.delete(id);const answer=async(entryId,submission)=>{calls.push({entryId,submission});const w=words.find(x=>x.id===entryId);const normalize=s=>String(s??'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();const correct=submission.kind==='pair'?submission.pairEntryId===entryId:submission.kind==='sentence'?normalize(submission.text)===normalize(w.exampleSentence||w.definitionEn):[w.term,...w.acceptedTranslations??[]].some(x=>normalize(x)===normalize(submission.text));return h.result??{verified:true,correct,awarded:0};};return Object.assign(h,{words,answer,submissions:calls,advance(ms){clock+=ms;const due=[...queue].filter(([,x])=>x.ms<=ms);for(const [id,{fn}]of due){if(queue.delete(id))fn();}},timers:queue,button(text){return [...h.ctx.root.querySelectorAll('button')].find(n=>n.textContent===text);}});}
test('flashcards flip with the keyboard and speak more slowly without changing the visible face',()=>{
 const h=harness('cards');
 try{
  let spoken;
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  window.speechSynthesis={cancel(){},speak(utterance){spoken=utterance;}};
  flashcards(h.ctx,h.ctx.root,{words:h.words,source:'My words',answer:h.answer});
  const card=h.q('[data-flashcard]');
  assert(h.q('[data-card-queue-item]'));
  assert.equal(card.dataset.flipped,'false');
  assert.equal(h.q('[data-flashcard-face=answer]').getAttribute('aria-hidden'),'true');
  card.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  assert.equal(h.q('[data-flashcard]'),card);
  assert.equal(card.dataset.flipped,'true');
  assert(h.q('.flashcard-chips').textContent.includes('run a business'));
  h.click(h.q('[data-flashcard-pronounce]'));
  assert.equal(spoken.lang,'en-US');
  assert.equal(spoken.rate,.77);
  assert.equal(card.dataset.flipped,'true');
 }finally{h.dispose();}
});
test('Not yet waits until the remaining cards are shown, then keeps requeueing until learned',async()=>{
 const ids=['one','two','three','four','five'];
 const h=harness('cards',ids.map(id=>word(id,id)));
 try{
  let progress;
  const props={words:h.words,source:'My words',ordered:true,answer:h.answer,save:async state=>{progress=state;return true;}};
  const current=()=>h.q('.flashcard-queue-item.is-current')?.dataset.cardQueueItem;
  async function mark(status){
   h.click(h.q('[data-flashcard-flip]'));
   h.click(h.q(`[data-mark=${status}]`));
   assert(h.q('[data-mark=known]').disabled);
   await tick();
   h.advance(520);
   h.advance(560);
  }
  flashcards(h.ctx,h.ctx.root,props);
  await mark('notYet');
  assert.deepEqual(h.submissions,[{entryId:'one',submission:{kind:'self',known:false}}]);
  assert.deepEqual(progress.repeats,[[0,5]]);
  assert.deepEqual(progress.notYetThisPass,['one']);
  for(const id of ids.slice(1,4)){
   assert.equal(current(),id);
   await mark('known');
  }
  const {notYetThisPass: storedMisses,...legacyProgress}=progress;
  assert.deepEqual(storedMisses,['one']);
  flashcards(h.ctx,h.ctx.root,{...props,progress:legacyProgress,marks:{one:'known',two:'known',three:'known',four:'known'}});
  assert.equal(current(),'five');
  await mark('notYet');
  assert.equal(current(),'one');
  assert.deepEqual(h.qa('.flashcard-queue-meta span:last-child').map(label=>label.textContent),
   [h.ctx.dict.vocabulary.games.current,h.ctx.dict.vocabulary.games.remaining]);
  await mark('notYet');
  assert.equal(current(),'five');
  await mark('known');
  assert.equal(current(),'one');
  assert.equal(h.q('[data-flashcard-complete]'),null);
  await mark('known');
  assert(h.q('[data-flashcard-complete]'));
  assert.equal(h.submissions.length,5);
  assert.deepEqual(progress.notYetThisPass,['one','five']);

  // Refresh the saved pass with different vocabulary assessments.
  flashcards(h.ctx,h.ctx.root,{...props,progress,marks:Object.fromEntries(ids.map(id=>[id,'known']))});
  const reviewLabel=h.ctx.dict.vocabulary.games.reviewNotYet.replace('{count}','2');
  const review=h.button(reviewLabel);
  assert(review,'the two first-pass misses must still be available for review');
  h.click(review);
  assert.deepEqual(h.qa('[data-card-queue-item]').map(node=>node.dataset.cardQueueItem),['one','five']);
  await mark('known');
  assert.deepEqual(h.submissions.at(-1),{entryId:'one',submission:{kind:'self',known:true}});
  await mark('known');
  assert(h.q('[data-flashcard-complete]'));
  assert.equal(h.button(reviewLabel),undefined);
 }finally{h.dispose();}
});
test('review this section repeats its cards without restarting the set or moving to another section',()=>{
 const h=harness('cards',[word('one'),word('two','walk')]);
 try{
  const saves=[];let restarts=0,nextGroup=null;
  flashcards(h.ctx,h.ctx.root,{words:h.words,source:'Travel',answer:h.answer,
   marks:{one:'known',two:'known'},batchIndex:1,
   batches:[{index:0,count:3,known:3,complete:true},{index:1,count:2,known:2,complete:true},{index:2,count:5,known:0,complete:false}],
   progress:{deck:['one','two'],index:2,pass:1,_handoff:{completed:['one']}},
   onRetry:()=>restarts++,onBatch:index=>nextGroup=index,save:async state=>{saves.push(state);return true;}});
  assert(h.q('[data-flashcard-complete]'));
  h.click(h.q('[data-flashcard-repeat-section]'));
  assert.equal(h.q('[data-flashcard-batch="1"]').getAttribute('aria-current'),'step');
  assert.deepEqual(h.qa('[data-card-queue-item]').map(item=>item.dataset.cardQueueItem).sort(),['one','two']);
  assert.deepEqual(h.qa('.flashcard-queue-meta span:last-child').map(label=>label.textContent),
   [h.ctx.dict.vocabulary.games.current,h.ctx.dict.vocabulary.games.remaining]);
  assert.equal(restarts,0);
  assert.equal(nextGroup,null);
  assert.equal(saves[0].index,0);
  assert.equal(saves[0].pass,2);
  assert.deepEqual(saves[0]._handoff.completed,[]);
  h.click(h.q('[data-flashcard-flip]'));
  assert.equal(h.q('[data-mark=known]').textContent,'I learned');
 }finally{h.dispose();}
});
test('flashcard text selection stays on the active face and one click flips immediately',()=>{
 const h=harness('cards');
 try{
  flashcards(h.ctx,h.ctx.root,{words:h.words,source:'My words',answer:h.answer});
  const card=h.q('[data-flashcard]'),definition=h.q('.flashcard-definition');
  const selection=document.getSelection(),range=document.createRange();
  const mouseClick=node=>{
   node.dispatchEvent(new window.PointerEvent('pointerdown',{bubbles:true,pointerType:'mouse'}));
   node.dispatchEvent(new window.MouseEvent('click',{bubbles:true,detail:1}));
  };
  range.selectNodeContents(definition);selection.addRange(range);
  mouseClick(definition);
  assert.equal(card.dataset.flipped,'false');
  selection.removeAllRanges();
  mouseClick(definition);
  assert.equal(card.dataset.flipped,'true');
  assert.equal(h.timers.size,0);
  const speaker=h.q('.flashcard-answer-toolbar [data-flashcard-pronounce]');
  assert(speaker);h.click(speaker);
  assert.equal(card.dataset.flipped,'true');
  range.selectNodeContents(h.q('.flashcard-example'));selection.addRange(range);
  mouseClick(h.q('.flashcard-example'));
  assert.equal(card.dataset.flipped,'true');
  h.click(h.q('[data-flashcard-flip]'));
  assert.equal(card.dataset.flipped,'false');
 }finally{h.dispose();}
});
test('multiple choice waits for verification, highlights options once, and manual Next cancels auto advance',async()=>{
 const h=harness('choice',[word('one','run'),word('two','walk'),word('three','fly')]);try{classicGame(h.ctx,h.ctx.root,{id:'choice',words:h.words,answer:h.answer});const wrong=h.qa('[data-option]').find(n=>n.dataset.option!==h.q('[data-mcq-prompt]').textContent);h.click(wrong);assert(h.q('[data-game-verifying]'));assert.equal(h.q('[data-mcq-feedback]'),null);await tick();assert.equal(h.qa('[data-option]:disabled').length,3);assert.equal(h.qa('[data-state=right]').length,1);assert(h.q('[data-mcq-feedback]'));h.click(wrong);assert.equal(h.submissions.length,1);h.click(h.q('[data-mcq-next]'));assert.equal(h.q('[data-mcq-feedback]'),null);assert.equal(h.timers.size,0);}finally{h.dispose();}
});
test('matching shows a wrong verified pair then clears it; matching all pairs enables replay',async()=>{
 const h=harness('match',[word('one','run'),word('two','walk')]);try{matchingGame(h.ctx,h.ctx.root,{words:h.words,answer:h.answer});h.click(h.q('[data-match-left=one]'));h.click(h.q('[data-match-right=two]'));await tick();assert(h.q('[data-match-right=two]').className.includes('text-band-bad'));h.advance(600);assert.equal(h.q('[data-match-left=one]').getAttribute('aria-pressed'),'false');for(const id of ['one','two']){h.click(h.q('[data-match-left='+id+']'));h.click(h.q('[data-match-right='+id+']'));await tick();}assert(h.q('[data-game-result]'));h.click(h.button(h.ctx.dict.vocabulary.games.again));assert.equal(h.qa('[data-match-left]:disabled').length,0);assert.equal(h.submissions.length,3);}finally{h.dispose();}
});
test('gap uses a word boundary, supports hints and verified accepted spellings, and advances after its feedback hold',async()=>{
 const h=harness('gap');try{classicGame(h.ctx,h.ctx.root,{id:'gap',words:h.words,answer:h.answer});assert.equal(h.q('[data-gap-sentence]').textContent,'We ______ every day.');h.click(h.button(h.ctx.dict.vocabulary.games.hintLabel));assert(h.ctx.root.textContent.includes('ru…'));h.input(h.q('input'),'SPRINT.');h.click(h.q('[data-game-check]'));assert(h.q('input').readOnly);await tick();assert.equal(h.submissions[0].submission.text,'SPRINT.');h.advance(950);assert(h.q('[data-game-result]'));}finally{h.dispose();}
});
test('translation failure shows only an example, retry cancels stale auto advance, and a verified answer reveals alternatives',async()=>{
 const h=harness('translation');try{classicGame(h.ctx,h.ctx.root,{id:'translation',words:h.words,answer:h.answer});h.input(h.q('input'),'wrong');h.click(h.q('[data-game-check]'));await tick();assert(h.q('[data-translation-example]'));assert.equal(h.q('[data-translation-answer]'),null);h.click(h.q('[data-translation-retry]'));assert.equal(h.timers.size,0);h.input(h.q('input'),'sprint');h.click(h.q('[data-game-check]'));await tick();assert(h.q('[data-translation-answer]').textContent.includes('sprint'));}finally{h.dispose();}
});
test('sentence builder keeps repeated tiles distinct, supports undo/clear and posts the assembled sentence',async()=>{
 const w=word('one');w.exampleSentence='We run and run.';const h=harness('builder',[w]);try{classicGame(h.ctx,h.ctx.root,{id:'builder',words:h.words,answer:h.answer});for(let key=0;key<4;key++)h.click(h.q('[data-builder-tile="'+key+'"]'));assert(!h.q('[data-game-check]').disabled);h.click(h.q('[data-built-tile="2"]'));assert(h.q('[data-game-check]').disabled);h.click(h.q('[data-builder-tile="2"]'));h.click(h.button(h.ctx.dict.vocabulary.games.clear));for(let key=0;key<4;key++)h.click(h.q('[data-builder-tile="'+key+'"]'));h.click(h.q('[data-game-check]'));await tick();assert.deepEqual(h.submissions[0].submission,{kind:'sentence',text:'We run and run.'});h.advance(950);assert(h.q('[data-game-result]'));}finally{h.dispose();}
});
test('race starts its clock on real input, reads back server verdict, animates letter feedback and records the round',async()=>{
 const h=harness('race');try{typingRace(h.ctx,h.ctx.root,{words:h.words,answer:h.answer});assert.equal(h.q('[data-race-submit]').disabled,true);h.input(h.q('[data-race-input]'),'   ');assert.equal(h.timers.size,0);h.input(h.q('[data-race-input]'),'run');h.advance(700);h.click(h.q('[data-race-submit]'));await tick();assert.equal(h.q('[data-race-feedback]').dataset.raceOutcome,'correct');assert(h.q('[data-race-input]').readOnly);h.advance(2000);assert(h.q('[data-race-results]'));assert(h.ctx.root.textContent.includes('0.7 s'));assert(!h.ctx.root.textContent.includes(h.ctx.dict.vocabulary.games.wpm));}finally{h.dispose();}
});
test('race distinguishes skipped/unverified answers from correct answers and cancels work on route exit',async()=>{
 const h=harness('race',[word('one'),word('one')]);try{h.result=null;typingRace(h.ctx,h.ctx.root,{words:h.words,answer:async()=>null});h.input(h.q('[data-race-input]'),'run');h.click(h.q('[data-race-submit]'));await tick();assert.equal(h.q('[data-race-feedback]').dataset.raceOutcome,'unverified');h.advance(3000);assert(h.q('[data-race-results]'));h.click(h.button(h.ctx.dict.vocabulary.games.again));h.click(h.q('[data-race-skip]'));assert.equal(h.q('[data-race-feedback]').dataset.raceOutcome,'skipped');h.controller.abort();assert.equal(h.timers.size,0);}finally{h.dispose();}
});
test('race checkpoint retry saves the same result without grading the answer twice',async()=>{
 const h=harness('race',[word('one')]);
 let grades=0;
 const checkpoints=[];
 try{
  typingRace(h.ctx,h.ctx.root,{words:h.words,answer:async()=>{grades++;return {correct:true,verified:true};},
   save:async state=>{checkpoints.push(structuredClone(state));return checkpoints.length!==2;}});
  h.input(h.q('[data-race-input]'),'run');h.click(h.q('[data-race-submit]'));await tick();
  assert(h.q('[data-race-retry-save]'));assert.equal(h.q('[data-race-feedback]'),null);
  h.click(h.q('[data-race-retry-save]'));await tick();
  assert.equal(grades,1);
  assert.deepEqual(checkpoints[1],checkpoints[2]);
  h.advance(3000);assert(h.q('[data-race-results]'));
 }finally{h.dispose();}
});
test('game set controls retain selection in URL and back link, with no unrelated vocabulary reads',async()=>{
 const h=harness('cards');try{h.stub({'/api/vocabulary/folders':{folders:[{id:'folder-a',name:'Travel',count:1}]},'/api/vocabulary/packs':{packs:[]},'/api/vocabulary/games':{ok:true,total:1,due:0,words:h.words}});mountGames(h.ctx,h.ctx.root,'cards');await tick(7);h.change(h.q('[data-game-set]'),'folder');await tick(6);assert.equal(new URL(window.location.href).searchParams.get('folderId'),'folder-a');assert(h.q('[data-game-back]').href.includes('folderId=folder-a'));assert(h.q('[data-game-source]').textContent.includes('Travel'));assert.equal(h.calls.filter(c=>c.path==='/api/auth/state'||c.path.startsWith('/api/vocabulary?')).length,0);}finally{h.dispose();}
});
