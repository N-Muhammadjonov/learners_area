import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {eligibleWords,gapPrompt,choiceOptions,sentenceFor} from '../modules/vocabulary/game-content.js';
import {acceptsAnswer,normalizeGameAnswer} from '../modules/vocabulary/game-common.js';
const read=name=>JSON.parse(fs.readFileSync(new URL('../../../services/backend/app/'+name,import.meta.url),'utf8'));
const pack=read('vocabulary_business_money_pack.json')[0];
const groups=read('vocabulary_pack_groups.json').business_money;
const words=pack.words.map((w,index)=>({...w,id:String(index),term:w.term.toLowerCase().replace(/[‘’ʼʻ\x60´′]/g,"'").replace(/^(a|an|the)\s+/,''),exampleSentence:w.example}));
const games=['cards','choice','match','gap','race','translation','builder'];
test('Business & Money groups cover every canonical card and keep synonyms together',()=>{
 assert.equal(words.length,180);
 assert.equal(groups.length,14);
 let cursor=0;
 const canonical=new Set(words.map(w=>normalizeGameAnswer(w.term)));
 for(const group of groups){assert.equal(group.start,cursor);assert(group.end-group.start>=4&&group.end-group.start<=24);cursor=group.end;}
 assert.equal(cursor,words.length);
 assert.equal(canonical.size,180);
 for(const w of words)for(const alias of w.acceptedTranslations??[]){assert(!canonical.has(normalizeGameAnswer(alias)));assert(acceptsAnswer(w,alias));assert(w.collocations.includes(alias));}
});
for(const group of groups){
 const deck=words.slice(group.start,group.end);
 for(const game of games)test(group.label+' / '+game,()=>{
  assert.deepEqual(eligibleWords(deck,game).map(w=>w.id),deck.map(w=>w.id));
  for(const w of deck){
   if(game==='gap'){const p=gapPrompt(w);assert.equal(p.split('______').length,2);assert.equal(normalizeGameAnswer(p.replace('______',w.term)),normalizeGameAnswer(w.exampleSentence));}
   if(game==='choice'){const o=choiceOptions(w,deck);assert.equal(new Set(o.map(normalizeGameAnswer)).size,4);assert.deepEqual(o.filter(a=>acceptsAnswer(w,a)),[w.term]);}
   if(game==='builder'){assert.equal(sentenceFor(w),w.exampleSentence);assert(w.exampleSentence.split(/\s+/).length<=24);}
  }
 });
}
