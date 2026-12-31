import test from 'node:test';
import assert from 'node:assert/strict';
import routes from '../js/routes.js';
import {setup,ID} from './staff-final30/harness.mjs';
import {readCatalogue} from '../js/catalogue-cache.js';
import {privateScope} from '../js/private-scope.js';

test('Active browser routes stay protected after redundant catalogues retire',()=>{
 assert.equal(routes.length,141);
 assert.equal(routes.filter(route=>route.protected).length,133);
 assert.equal(routes.find(route=>route.pattern==='/app/reading/question-types')?.protected,true);
 assert.equal(new Set(routes.map(route=>route.pattern)).size,routes.length);
});

test('a previous account cannot fill the new learner’s vocabulary cache',async t=>{
 const h=setup({role:'student',path:'/app/vocabulary'});
 t.after(()=>h.dispose());
 let release;
 const path='/api/vocabulary?limit=50&offset=0';
 privateScope.setScope(ID(1));
 h.stub({'/api/vocabulary':()=>new Promise(resolve=>{release=resolve;})});
 const previous=readCatalogue(path,{signal:h.ctx.signal});
 privateScope.setScope(ID(2));
 release({words:[{id:ID(10)}]});
 await assert.rejects(previous,{name:'AbortError'});
 h.stub({'/api/vocabulary':{words:[{id:ID(20)}]}});
 assert.deepEqual((await readCatalogue(path)).words,[{id:ID(20)}]);
 assert.equal(h.calls.length,2);
});
