// Regenerate after changing the original exercises with
// node frontend/vanilla/tests/plan-reading-keys.test.mjs --write
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {exercise} from '../modules/reading/practice-engine.js';

const path=new URL('../../../services/backend/app/data/reading_practice_answers.json',import.meta.url);
const list=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const keys=list(16,t=>list(20,n=>list(5,k=>exercise(t,n,k).right)));
if(process.argv.includes('--write'))fs.writeFileSync(path,'[\n'+keys.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]\n');
test('server grading uses the same 1,600 keys as independent practice',()=>{
 assert.deepEqual(JSON.parse(fs.readFileSync(path,'utf8')),keys);
});
