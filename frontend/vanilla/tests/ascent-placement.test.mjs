import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {bank,createPlacementDraw,rotationKey,shuffle} from '../modules/ascent/placement.js';
import {waves} from '../modules/ascent/placement-waves.js';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const source=JSON.parse(read('../../../services/backend/app/data/plan_level_bank.json')).questions;
const levels=['A1','A2','B1','B2','C1','C2'];

test('guest ID catalogue matches the server and contains no keys or scripts',()=>{
 assert.equal(bank.size,150);
 assert.equal(new Set(source.map(q=>q.q)).size,150);
 for(const row of source){
  const {id,skill,options,level}=row;
  const actual=bank.get(id);
  assert.deepEqual(actual,{id,l:levels.indexOf(level),s:skill[0],size:options.length});
  assert.equal(new Set(shuffle(options)).size,options.length);
  if(skill==='reading')assert.ok(row.passage.trim());
  if(skill==='listening'&&!row.sourceDay){
   const file=id.endsWith('-1')?actual.l:id;
   assert.ok(statSync(new URL('../modules/ascent/assets/audio/'+file+'.mp3',import.meta.url)).size>1000);
   assert.ok(waves[id].duration>0);
   assert.equal(waves[id].samples.length,69);
   assert.ok(waves[id].samples.every(v=>v>=7&&v<=100));
  }
 }
 assert.equal([...bank.values()].filter(x=>x.s==='r').length,30);
 assert.equal([...bank.values()].filter(x=>x.s==='l').length,30);
});

function assertRounds(draw){
 const seen=new Set(),recent=[];
 for(let n=0;n<30;n++){
  const qs=draw();
  assert.equal(qs.length,17);
  const ids=qs.map(q=>q.id);
  assert.equal(new Set(ids).size,17);
  for(const id of ids){
   assert.ok(recent.every(round=>!round.includes(id)));
   seen.add(id);
  }
  recent.push(ids);
  if(recent.length>7)recent.shift();
  assert.deepEqual(levels.map((_,l)=>qs.filter(q=>q.l===l).length),[2,3,3,3,3,3]);
  for(const skill of 'gvrul')assert.ok([3,4].includes(qs.filter(q=>q.s===skill).length));
  if(n===7)assert.equal(seen.size,136);
  if(n===12)assert.equal(seen.size,150);
 }
}

test('rotations survive page loads, reject invalid IDs and cover every skill across wraps',t=>{
 const store=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)
 }});
 t.after(()=>{delete globalThis.localStorage});
 for(const bad of ['null','bad-json',JSON.stringify(Array(6).fill(Array(25).fill('missing')))]){
  store.set(rotationKey,bad);
  assertRounds(()=>createPlacementDraw()());
 }
});

test('storage denial still avoids repeats within this visit',t=>{
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('private')}});
 t.after(()=>{delete globalThis.localStorage});
 assertRounds(createPlacementDraw());
});
