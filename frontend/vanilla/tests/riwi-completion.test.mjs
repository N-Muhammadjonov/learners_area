import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stageFile} from '../js/riwi-files.js';
import {confirmedExercise} from '../js/exercise-completion.js';
import {completedMocks,weekDelay} from '../modules/progress/weekly.js';

test('RIWI accepts exactly five MiB; an extra byte is rejected before extraction',()=>{
 const file={name:'notes.pdf',size:5*1024**2};
 assert.equal(stageFile(file).file,file);
 assert.throws(()=>stageFile({...file,size:file.size+1}),/file_size_limit/);
});
test('only final acknowledgements cause feedback, not saves, errors or abandonment',()=>{
 const submit='/api/listening/attempts/id/submit';
 assert.equal(confirmedExercise(submit,{}, {ok:true}),submit);
 for(const failure of [{ok:false},{error:'invalid'},{accepted:false},null]){
  assert.equal(confirmedExercise(submit,{},failure),null);
 }
 for(const path of ['/api/listening/attempts/id/draft','/api/writing/exam/id/finalize','/api/reading/general/progress','/api/study-plan/monthly/sequence/sync']){
  assert.equal(confirmedExercise(path,{reason:'abandoned'},{ok:true}),null);
 }
});
test('only dated, graded, complete full mocks enter the chart, sorted by date',()=>{
 const a={estimatedBand:6,kind:'full',finishedAt:'2026-12-25T14:30:00Z'};
 const b={...a,estimatedBand:0,finishedAt:'2026-12-25T13:00:00Z'};
 assert.deepEqual(completedMocks([a,{...a,estimatedBand:null},{...a,finishedAt:null},{...a,status:'in_progress'},b,{...a,kind:'reading'}]),[b,a]);
});
test('weekly boundary is Monday in Tashkent, including New Year',()=>{
 assert.equal(weekDelay(Date.parse('2027-01-03T18:59:58Z')),3000);
 assert.equal(weekDelay(Date.parse('2027-01-03T19:00:00Z')),604801000);
});

test('RIWI arrival stays within the one-megabyte transfer budget',async()=>{
 const {stat,readFile}=await import('node:fs/promises');
 const clip=new URL('../images/riwi/welcome.webm',import.meta.url);
 const poster=new URL('../images/riwi/companion.webp',import.meta.url);
 const model=new URL('../../../reference/riwi-3d/riwi.glb',import.meta.url);
 assert.ok((await stat(clip)).size<=1000000,'welcome animation exceeds 1 MB');
 assert.ok((await stat(poster)).size<=100000,'companion poster exceeds 100 KB');
 const bytes=await readFile(model);assert.equal(bytes.subarray(0,4).toString(),'glTF');
 const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
 assert.ok(json.meshes.length>1);assert.ok(json.animations.some(a=>a.name==='RIWI snow throw'));
});
