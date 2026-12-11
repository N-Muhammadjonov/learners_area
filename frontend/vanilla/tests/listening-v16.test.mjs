import {test} from 'node:test';import assert from 'node:assert/strict';
import {evidenceRange,reviewMaterial,reviewProgress,originalReviewV16} from '../modules/listening/review-v16.js';
const material=()=>({answers:Object.fromEntries(Array.from({length:10},(_,i)=>[i+1,'fixture'])),part_audio_boundaries:{1:{start:0,end:20}},transcript:{1:'One authentic fixture transcript.'},questions:Object.fromEntries(Array.from({length:10},(_,i)=>[i+1,{q:i+1,part:1,timeStart:1,timeEnd:2,...Object.fromEntries(['prompt','answer','evidence','why','trap','paraphrase','mistakeType'].map(k=>[k,'fixture']))}]))});
test('unique verbatim evidence uses original offsets, never paraphrase generation',()=>{assert.deepEqual(evidenceRange('a café b','café'),{start:2,end:6});for(const [t,e]of [['repeated repeated','repeated'],['one','absent'],['one',''],[null,'x'],['aaaa','aa']])assert.equal(evidenceRange(t,e),null);});
test('source material retains exact transcript and authored bounds',()=>assert.deepEqual(reviewMaterial(material(),1),{start:0,end:20,transcript:'One authentic fixture transcript.',incompleteSource:false}));
for(const [name,mutate]of [['missing transcript',d=>delete d.transcript[1]],['foreign row',d=>d.questions[2].q=1],['foreign part',d=>d.questions[2].part=2],['missing evidence',d=>delete d.questions[2].evidence],['reversed clip',d=>d.questions[2].timeEnd=0],['foreign clip',d=>d.questions[2].timeEnd=21],['nonfinite bounds',d=>d.part_audio_boundaries[1].end=Infinity]])test('fail closed: '+name,()=>{const d=material();mutate(d);assert.throws(()=>reviewMaterial(d,1));});
const status=()=>({completed:0,total:9,complete:false,activities:{review:{done:1,total:40,complete:false,available:true}}});
test('only typed server course status is accepted, no local completion inference',()=>assert.equal(reviewProgress(status()).complete,false));
for(const [name,mutate]of [['missing Review',d=>delete d.activities.review],['array feedback',d=>d.activities=[]],['false counts',d=>d.activities.review.done=41],['string completion',d=>d.complete='true'],['unknown identity',d=>d.activities.foreign=d.activities.review]])test('reject course '+name,()=>{const d=status();mutate(d);assert.throws(()=>reviewProgress(d));});
test('injected Review code parses without material or answer corpus',()=>assert.doesNotThrow(()=>new Function(originalReviewV16('fixture-token'))));

for(const [name,mutate]of [['missing key',d=>delete d.answers[1]],['wrong alternatives',d=>d.alternatives={1:['']}],['nonstring key',d=>d.answers[1]=false]])test('reject '+name,()=>{const d=material();mutate(d);assert.throws(()=>reviewMaterial(d,1));});

test('aggregate completion cannot contradict authoritative course counts',()=>{const d=status();d.complete=true;assert.throws(()=>reviewProgress(d));});

import {seekReady} from '../modules/listening/media/seek-ready-v16.js';
test('native play barrier waits through metadata until pending seek has settled',async()=>{const audio=new EventTarget();Object.assign(audio,{seeking:false,error:null});const media={audio,pendingSeek:5};const signal=new AbortController();let ready=false;const p=seekReady(media,signal.signal).then(()=>ready=true);audio.dispatchEvent(new Event('loadedmetadata'));await Promise.resolve();assert.equal(ready,false);media.pendingSeek=null;audio.seeking=true;audio.dispatchEvent(new Event('durationchange'));await Promise.resolve();assert.equal(ready,false);audio.seeking=false;audio.dispatchEvent(new Event('seeked'));await p;assert.equal(ready,true);});
test('seek barrier cancellation rejects and removes every temporary audio listener',async()=>{const audio=new EventTarget(),counts=new Map();const add=audio.addEventListener.bind(audio),remove=audio.removeEventListener.bind(audio);audio.addEventListener=(k,f)=>{counts.set(k,(counts.get(k)||0)+1);add(k,f);};audio.removeEventListener=(k,f)=>{counts.set(k,counts.get(k)-1);remove(k,f);};const signal=new AbortController(),p=seekReady({audio,pendingSeek:8},signal.signal);signal.abort();await assert.rejects(p,{name:'AbortError'});assert([...counts.values()].every(n=>n===0));});
test('no-seek native play is not blocked and decoder errors do not pretend success',async()=>{const a=new EventTarget();await seekReady({audio:a,pendingSeek:null},new AbortController().signal);a.error={code:3};await assert.rejects(seekReady({audio:a,pendingSeek:1},new AbortController().signal),{name:'NotSupportedError'});});

test('Review resolves unordered choices once without duplicating credit or feedback',async()=>{
 const {reviewChoices}=await import('../modules/listening/review-choices.js');
 const rows={25:{q:25,part:3,type:'Choose TWO',pair:51},26:{q:26,part:3,type:'Choose TWO',pair:51}};
 const data={questions:rows,answers:{25:'A',26:'E'}};
 const reversed=reviewChoices(data,3,{25:'E',26:'A'});
 assert.deepEqual([...reversed].map(([q,res])=>[q,res.correct,res.row.q]),[[25,true,26],[26,true,25]]);
 const repeated=reviewChoices(data,3,{25:'E',26:'E'});
 assert.deepEqual([...repeated].map(([q,res])=>[q,res.correct,res.row.q]),[[25,true,26],[26,false,25]]);
});

test('Review can find normalized source wording without presenting it as quoted evidence',async()=>{
 const {reviewTranscriptMatch}=await import('../modules/listening/review-evidence.js');
 const transcript='It is in the SOUTH–EAST. The area is well connected.';
 const row={evidence:'Editorial summary.',why:'Location choice.',answer:'south-east'};
 const result=reviewTranscriptMatch(transcript,row,evidenceRange);
 assert.equal(result.kind,'answer');
 assert.equal(transcript.slice(result.start,result.end),'SOUTH–EAST');
 assert.equal(reviewTranscriptMatch('both sides, both sides', {...row,answer:'both sides'},evidenceRange),null);
});

test('Exam retains a matching option in both slots when the source allows reuse',async()=>{
 const {JSDOM}=await import('jsdom');
 const {bindCdPaper}=await import('../modules/listening/cd-paper.js');
 const dom=new JSDOM('<main><button class="ldm-option" data-group="coasts" data-code="C" data-reusable="true">C</button><span class="ldm-slot" data-q="12" data-group="coasts"></span><span class="ldm-slot" data-q="14" data-group="coasts"></span></main>');
 const paper=dom.window.document.querySelector('main'),answers={};
 const questions=[12,14].map(number=>({number,id:String(number)}));
 bindCdPaper(paper,questions,answers,(id,value)=>{answers[id]=value;});
 for(const slot of paper.querySelectorAll('.ldm-slot')){
  paper.querySelector('button').click();
  slot.click();
 }
 assert.deepEqual(answers,{12:'C',14:'C'});
 dom.window.close();
});
