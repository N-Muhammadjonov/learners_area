import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {mountGames} from '../modules/vocabulary/games.js';
import {ApiError} from '../js/api-client.js';

const modes=['choice','match','gap','race','translation','builder'];
const words=Array.from({length:38},(_,i)=>({id:ID(100+i),term:'word '+(i+1),
 definitionEn:'Meaning number '+(i+1),translationUz:'Tarjima '+(i+1),
 exampleSentence:'We practise word '+(i+1)+' today.',acceptedTranslations:[]}));
const parts=[words.slice(0,31),words.slice(31,37),words.slice(37)];
const labels=['First source section','Second source section','Last source section'];

function fixture(game,initialBatch=0){
 const h=setup({path:`/app/vocabulary/games/${game}?set=topic&topicPack=travel&batch=${initialBatch}`,role:'student',locale:'uz'});
 const attempts=new Map(),answers=[],timers=new Map(),verified=new Set();let serial=1000,failSave=false;
 h.ctx.gameSetTimeout=(fn,ms)=>{const key=++serial;timers.set(key,{fn,ms});return key;};
 h.ctx.gameClearTimeout=key=>timers.delete(key);
 const key=(mode,batch)=>mode+':'+batch;
 h.stub({
  '/api/vocabulary/folders':{folders:[]},
  '/api/vocabulary/packs':{packs:[{id:'travel',label:'Travel',wordCount:words.length,added:true}]},
  '/api/vocabulary/games':(path,options={})=>{
   const query=new URL(path,'https://fixture.invalid').searchParams;
   if(options.method==='POST'){
    const body=options.body,k=key(body.gameId,body.batchIndex);
    assert(Number.isInteger(body.batchIndex));
    if(body.action==='start'){
     assert(body.deck.length<=24);
     assert(body.deck.every(id=>parts[body.batchIndex].some(w=>w.id===id)));
     const attempt={attemptId:ID(++serial),revision:0,deck:body.deck,state:body.state};
     attempts.set(k,attempt);return {ok:true,attempt};
    }
    if(body.action==='save'){
     if(failSave)return new ApiError(503,'save_failed');
     const before=attempts.get(k);assert.equal(body.attemptId,before.attemptId);
     assert.equal(body.revision,before.revision);
     const attempt={...before,revision:before.revision+1,state:body.state};
     attempts.set(k,attempt);return {ok:true,attempt};
    }
    assert(parts[body.batchIndex].some(w=>w.id===body.entryId));
    answers.push(body.entryId);verified.add(body.entryId);
    return {ok:true,correct:true,verified:true,awarded:0};
   }
   if(query.get('attempt')==='1')return {ok:true,attempt:attempts.get(key(query.get('gameId'),query.has('batchIndex')?Number(query.get('batchIndex')):'legacy'))??null};
   if(query.get('batches')==='1'){
    const batch=Number(query.get('batch')??0);
    return {ok:true,words:parts[batch],batchIndex:batch,total:words.length,due:0,
     choiceWords:parts[batch].length===1?[...parts[batch],...parts[0].slice(0,4)]:parts[batch],
     flashcardBatchUnlocked:batch===0,
     completedEntryIds:parts[batch].filter(w=>verified.has(w.id)).map(w=>w.id),
     batches:parts.map((part,index)=>({index,label:labels[index],count:part.length,
      known:part.filter(w=>verified.has(w.id)).length,unlocked:true,
      complete:part.every(w=>verified.has(w.id))}))};
   }
   const ids=query.get('entryIds')?.split(',');
   return {ok:true,total:words.length,due:0,words:ids?ids.map(id=>words.find(w=>w.id===id)):words.slice(0,24)};
  }
 });
 return Object.assign(h,{attempts,answers,failSave:()=>{failSave=true;},
  advance(){for(const [key,{fn}] of [...timers]){if(timers.delete(key))fn();}},
  async answer(){
   const state=attempts.get(key(game,Number(new URL(window.location.href).searchParams.get('batch'))))?.state;
   const word=words.find(w=>w.id===(game==='match'?state.left.find(id=>!state.matched.includes(id)):state.deck[state.index]));
   assert(word,'A real next word must remain');
   if(game==='choice')h.click(h.qa('[data-option]').find(n=>n.dataset.option===word.term));
   else if(game==='match'){h.click(h.q(`[data-match-left="${word.id}"]`));h.click(h.q(`[data-match-right="${word.id}"]`));}
   else if(game==='builder'){
    for(const token of word.exampleSentence.split(/\s+/))h.click(h.qa('[data-builder-tile]').find(n=>n.textContent===token));
    h.click(h.q('[data-game-check]'));
   }else{h.input(h.q(game==='race'?'[data-race-input]':'[data-game-frame] input'),word.term);h.click(h.q(game==='race'?'[data-race-submit]':'[data-game-check]'));}
   await tick(5);h.advance();await tick(3);return word.id;
  }
 });
}

for(const game of modes){
 test(`${game}: every named section is selectable and each section keeps its own position`,async()=>{
  const h=fixture(game);
  try{
   mountGames(h.ctx,h.ctx.root,game);await tick(20);
   assert.equal(h.qa('[data-game-batch]').length,3);
   assert.equal(h.qa('[data-game-batch]:disabled').length,0);
   await h.answer();
   const before=structuredClone(h.attempts.get(game+':0'));
   h.click(h.q('[data-game-batch="2"]'));await tick(18);
   assert.equal(new URL(window.location.href).searchParams.get('batch'),'2');
   assert.equal(h.q('[data-game-batch="2"]').getAttribute('aria-current'),'step');
   assert.equal(h.q('[data-game-switch="cards"]').disabled,true);
   assert(h.q('[data-game-cards-locked]'));
   assert(h.attempts.get(game+':2').deck.every(id=>parts[2].some(w=>w.id===id)));
   await h.answer();
   h.click(h.q('[data-game-batch="0"]'));await tick(18);
   assert.equal(h.attempts.get(game+':0').attemptId,before.attemptId);
   assert.deepEqual(h.attempts.get(game+':0').state,before.state);
   assert.equal(h.q('[data-game-load-retry]'),null);
  }finally{h.dispose();}
 });

 test(`${game}: all 31 section words are reachable across short rounds, then the next section opens`,async()=>{
  const h=fixture(game);
  try{
   mountGames(h.ctx,h.ctx.root,game);await tick(20);
   const seen=[];
   while(seen.length<parts[0].length){
    if(h.q('[data-game-next-round]')){h.click(h.q('[data-game-next-round]'));await tick(18);}
    seen.push(await h.answer());
   }
   assert.deepEqual(seen,parts[0].map(w=>w.id));
   assert.equal(new Set(seen).size,31);
   assert.equal(h.q('[data-game-next-round]'),null);
   assert(h.q('[data-game-next-batch="1"]'));
   h.click(h.q('[data-game-next-batch="1"]'));await tick(18);
   assert.equal(new URL(window.location.href).searchParams.get('batch'),'1');
   assert.equal(await h.answer(),parts[1][0].id);
   assert.equal(h.q('[data-game-load-retry]'),null);
  }finally{h.dispose();}
 });
}

test('a failed save prevents switching sections and preserves the current game',async()=>{
 const h=fixture('translation');
 try{
  mountGames(h.ctx,h.ctx.root,'translation');await tick(20);h.failSave();
  h.input(h.q('[data-game-frame] input'),words[0].term);h.click(h.q('[data-game-check]'));await tick(12);
  h.click(h.q('[data-game-batch="1"]'));await tick(12);
  assert.equal(new URL(window.location.href).searchParams.get('batch'),'0');
  assert(h.q('[data-game-section-error]'));
  assert.equal(h.attempts.has('translation:1'),false);
 }finally{h.dispose();}
});

test('retrying a later round preserves the section words completed in earlier rounds',async()=>{
 const h=fixture('translation');
 try{
  mountGames(h.ctx,h.ctx.root,'translation');await tick(20);
  for(let i=0;i<10;i++)await h.answer();
  h.click(h.q('[data-game-next-round]'));await tick(18);
  assert.equal(await h.answer(),words[10].id);
  const before=h.attempts.get('translation:0');
  h.click(h.q('[data-game-restart]'));await tick(18);
  const after=h.attempts.get('translation:0');
  assert.notEqual(after.attemptId,before.attemptId);
  assert.deepEqual(after.deck,before.deck);
  assert.deepEqual(after.state._handoff.completed,words.slice(0,10).map(w=>w.id));
  assert.equal(await h.answer(),words[10].id);
 }finally{h.dispose();}
});

test('a completed handoff exposes the next section directly without returning to Flashcards',async()=>{
 const h=fixture('choice');
 try{
  h.ctx.url.searchParams.set('from','cards');h.ctx.url.searchParams.set('cursor','end');
  const deck=parts[0].map(w=>w.id);
  h.attempts.set('cards:0',{attemptId:ID(900),revision:1,deck,state:{deck,index:deck.length,
   _handoff:{sourceDeck:deck,batchIndex:0}}});
  mountGames(h.ctx,h.ctx.root,'choice');await tick(20);
  assert(h.q('[data-game-group-complete]'));
  assert.equal(h.qa('[data-game-batch]').length,3);
  h.click(h.q('[data-game-next-batch="1"]'));await tick(18);
  assert.equal(new URL(window.location.href).searchParams.get('batch'),'1');
  assert.equal(await h.answer(),parts[1][0].id);
 }finally{h.dispose();}
});
