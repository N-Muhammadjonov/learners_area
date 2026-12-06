import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {eligibleWords,gapPrompt,choiceOptions,sentenceFor} from '../modules/vocabulary/game-content.js';
import {acceptsAnswer,normalizeGameAnswer} from '../modules/vocabulary/game-common.js';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {mountWords} from '../modules/vocabulary/words.js';

const read=name=>JSON.parse(fs.readFileSync(new URL('../../../services/backend/app/'+name,import.meta.url),'utf8'));
const education=read('vocabulary_ielts_packs.json').find(p=>p.id==='education');
const groups=read('vocabulary_pack_groups.json').education;
const words=education.words.map((w,index)=>({...w,id:String(index),
 term:w.term.toLowerCase().replace(/[‘’ʼʻ\x60´′]/g,"'").replace(/^(a|an|the)\s+/,''),exampleSentence:w.example}));
const games=['cards','choice','match','gap','race','translation','builder'];

test('Education group boundaries cover every canonical card exactly once',()=>{
 assert.equal(words.length,229);
 assert.equal(groups.length,17);
 let cursor=0;
 for(const group of groups){
  assert.equal(group.start,cursor,group.label);
  assert(group.end>group.start&&group.end-group.start<=24,group.label);
  cursor=group.end;
 }
 assert.equal(cursor,words.length);
 assert.equal(new Set(words.map(w=>w.exampleSentence)).size,words.length);
});

for(const group of groups){
 const deck=words.slice(group.start,group.end);
 for(const game of games){
  test(group.label+' / '+game+' / all cards eligible',()=>{
   assert.deepEqual(eligibleWords(deck,game).map(w=>w.id),deck.map(w=>w.id));
   for(const w of deck){
    assert(w.definitionEn&&w.translationUz&&w.partOfSpeech,w.term);
    if(game==='gap'){
     const prompt=gapPrompt(w);
     assert.equal(prompt.split('______').length,2,w.term);
     assert.equal(normalizeGameAnswer(prompt.replace('______',w.term)),normalizeGameAnswer(w.exampleSentence),w.term);
    }
    if(game==='choice'){
     const options=choiceOptions(w,deck);
     assert.equal(options.length,4,w.term);
     assert.equal(new Set(options.map(normalizeGameAnswer)).size,4,w.term);
     assert.deepEqual(options.filter(o=>acceptsAnswer(w,o)),[w.term],w.term);
    }
    if(game==='builder'){
     const sentence=sentenceFor(w);
     assert.equal(sentence,w.exampleSentence);
     assert(sentence.split(/\s+/).length>=2&&sentence.split(/\s+/).length<=24,w.term);
     assert(sentence.length<=600,w.term);
    }
   }
  });
 }
}

for(const locale of ['en','uz']){
 test('Education update preserves old entries, requires confirmation and refreshes in '+locale,async()=>{
  const h=setup({path:'/app/vocabulary',role:'student',locale});
  let updated=false,posts=0;
  const old={id:ID(20),term:'retain knowledge',definitionEn:'Remember learned information',mastery:'known',folderId:ID(30)};
  try{
   h.stub({
    '/api/vocabulary/summary':()=>({summary:{total:updated?229:12,due:0,byMastery:{known:1},bySource:{topic_pack:updated?229:12}}}),
    '/api/vocabulary/folders':{folders:[{id:ID(30),name:'Education renamed',wordCount:12}]},
    '/api/vocabulary/packs':(_path,options)=>{
     if(options.method==='POST'){posts++;assert.deepEqual(options.body,{packId:'education'});updated=true;return {ok:true,added:217,duplicates:12,points:0};}
     assert.notEqual(options.method,'DELETE');
     return {packs:[{id:'education',label:{en:'Education',uz:'Ta’lim'},wordCount:229,added:true,...updated?{}:{updateAvailable:true}}]};
    },
    '/api/vocabulary':()=>({words:[old,...updated?[{...old,id:ID(21),term:'deadline',mastery:'new'}]:[]],hasMore:false})
   });
   mountWords(h.ctx,h.ctx.root);
   await tick(8);
   assert(h.q('[data-pack-update="education"]'));
   h.click(h.q('[data-pack-update="education"]'));
   let dialog=document.querySelector('[data-vocabulary-dialog]');
   assert(dialog?.open);assert.equal(posts,0);
   h.click(dialog.querySelector('button[type="button"]'));
   assert.equal(posts,0);
   h.click(h.q('[data-pack-update="education"]'));
   dialog=document.querySelector('[data-vocabulary-dialog]');
   h.submit(dialog.querySelector('form'));
   await tick(12);
   assert.equal(posts,1);assert.equal(h.q('[data-pack-update="education"]'),null);
   assert(h.q('[data-pick="'+ID(20)+'"]'));
   assert(h.q('[data-pick="'+ID(21)+'"]'));
   assert(!h.calls.some(c=>c.method==='DELETE'));
  }finally{h.dispose();}
 });
}


test('Education synonyms stay on one card and are valid alternative answers',()=>{
 const canonical=new Set(words.map(w=>normalizeGameAnswer(w.term)));
 let aliases=0;
 for(const word of words){
  for(const alias of word.acceptedTranslations??[]){
   aliases++;
   assert(!canonical.has(normalizeGameAnswer(alias)),alias);
   assert(acceptsAnswer(word,alias),alias);
   assert(word.collocations.includes(alias),alias);
  }
 }
 assert.equal(aliases,21);
 const exams=words.find(w=>w.term==='take an exam');
 assert(acceptsAnswer(exams,'sit an exam'));
 assert(acceptsAnswer(exams,'do an exam'));
 assert(!acceptsAnswer(exams,'fail an exam'));
});
