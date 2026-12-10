import {test} from 'node:test';
import assert from 'node:assert/strict';
import routes from '../js/routes.js';
import {returnPolicy} from '../modules/campus/return-policy.js';
import {
  grammarPracticeHref,isValidPracticeBook,isValidPracticeTrack,
} from '../modules/grammar/practice-route.js';

const url=value=>new URL(value,'https://fixture.invalid');

test('Grammar book focus route has a Back-enabled focus layout',()=>{
  const route=routes.find(item=>item.pattern==='/app/grammar/practice');
  assert(route);
  assert.equal(route.protected,true);
  assert.equal(route.layout,'focus');
  assert.deepEqual(returnPolicy(url('/app/grammar/practice?book=b2-65&from=plan')),
    {mode:'back',href:'/app/assignments#study-plan-30'});
  assert.deepEqual(returnPolicy(url('/app/grammar/practice?book=c2-4')),
    {mode:'back',href:'/app/grammar?tab=speaking'});
  assert.deepEqual(returnPolicy(url('/app/grammar/practice?book=c1-3&from=plan')),
    {mode:'back',href:'/app/assignments#study-plan-30'});
  assert.deepEqual(returnPolicy(url('/app/grammar/practice?book=a0-1')),
    {mode:'back',href:'/app/grammar/lessons'});
  assert.deepEqual(returnPolicy(url('/app/grammar/practice?book=spk-01&track=speaking')),
    {mode:'back',href:'/app/grammar?tab=speaking'});
  assert.deepEqual(returnPolicy(url('/app/grammar/practice?book=wrt-01&track=writing')),
    {mode:'back',href:'/app/grammar?tab=writing'});
});

test('catalogue and study-plan book routes reuse existing immutable lesson identifiers',()=>{
  assert.equal(grammarPracticeHref('/app/grammar/lessons?book=a0-1'),
    '/app/grammar/practice?book=a0-1');
  assert.equal(grammarPracticeHref('/app/grammar/lessons?book=c1-3',{fromPlan:true}),
    '/app/grammar/practice?book=c1-3&track=speaking&from=plan');
  assert.equal(grammarPracticeHref('/app/grammar/lessons?book=a0-1',{fromPlan:true}),
    '/app/grammar/practice?book=a0-1&from=plan');
  assert.equal(grammarPracticeHref('/app/grammar?tab=speaking&book=spk-01',{fromPlan:true}),
    '/app/grammar/practice?book=spk-01&track=speaking&from=plan');
  assert.equal(grammarPracticeHref('/app/grammar?tab=writing&book=wrt-01'),
    '/app/grammar/practice?book=wrt-01&track=writing');
});

test('non-book routes and untrusted identifiers never turn into focus lesson links',()=>{
  assert.equal(grammarPracticeHref('/app/grammar'),'/app/grammar');
  assert.equal(grammarPracticeHref('/app/grammar?tab=speaking'),
    '/app/grammar?tab=speaking');
  assert.equal(grammarPracticeHref('/app/grammar/lessons?book=../../unsafe'),
    '/app/grammar/lessons?book=../../unsafe');
  assert.equal(grammarPracticeHref('https://outside.example/attack'),
    'https://outside.example/attack');
  assert(!isValidPracticeBook('../admin'));
  assert(!isValidPracticeTrack('invalid'));
  assert(isValidPracticeBook('a0-1'));
  assert(isValidPracticeTrack('writing'));
});

test('Mastery plan preserves the assigned stage in the native route',()=>{
  assert.equal(grammarPracticeHref('/app/grammar/lessons?book=GM-T001&stage=1',{fromPlan:true}),'/app/grammar/practice?book=GM-T001&from=plan&stage=1');
  assert.equal(grammarPracticeHref('/app/grammar/lessons?book=GM-T001&stage=9',{fromPlan:true}),'/app/grammar/practice?book=GM-T001&from=plan');
});
