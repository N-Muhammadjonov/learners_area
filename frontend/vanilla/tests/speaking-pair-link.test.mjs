import test from 'node:test';import assert from 'node:assert/strict';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import {mount} from '../modules/speaking/practice.js';
import {mount as mountExaminer} from '../modules/speaking/ai.js';
import {assignedSpeakingPracticeHref} from '../modules/speaking/practice-route.js';
const first=ID(301),target=ID(302),other=ID(303);
test('Part 2 shows a blue Part 3 control and navigates to its exact linked prompt',async()=>{const h=setup({path:'/app/speaking/practice?part=part2&topic=001.test',role:'student'});try{h.stub({'/api/speaking/practice/questions':{prompts:[{id:first,part:'part2',promptText:'Describe a place.',cueCard:'where it is',prepSeconds:60,answerSeconds:120}],matching:1},['/api/speaking/prompts/'+first+'/support']:{promptId:first,support:{vocabulary:[]},relatedPart3:{promptId:target,topicKey:'001. travelling, rest'}}});mount(h.ctx);await tick(6);const b=h.q('[data-practice-related-part3]');assert.equal(b.textContent,'Part 3 →');assert(b.classList.contains('btn-primary'));h.click(b);const next=new URL(h.nav[0].path,'https://fixture.invalid');assert.equal(next.searchParams.get('part'),'part3');assert.equal(next.searchParams.get('topic'),'001. travelling, rest');assert.equal(next.searchParams.get('promptId'),target);}finally{h.dispose();}});
test('direct Part 3 navigation selects the linked question rather than an unrelated first row',async()=>{const h=setup({path:'/app/speaking/practice?part=part3&topic=001.test&promptId='+target,role:'student'});try{h.stub({'/api/speaking/practice/questions':{prompts:[{id:other,part:'part3',promptText:'Other question?'},{id:target,part:'part3',promptText:'Linked question?'}],matching:2},['/api/speaking/prompts/'+target+'/support']:{promptId:target,support:{vocabulary:[]}}});mount(h.ctx);await tick(6);assert(h.calls.some(c=>c.path.includes('/'+target+'/support')));assert(!h.calls.some(c=>c.path.includes('/'+other+'/support')));assert.equal(h.q('[data-practice-related-part3]'),null);}finally{h.dispose();}});


test('an assigned Part 1 question opens alone with its practice recorder and support', async () => {
 const h = setup({path:'/app/speaking/practice?part=part1&promptId='+target+'&fromPlan=1',role:'owner'});
 const question = 'What do you plan to do after you finish your studies?';
 try {
  h.stub({'/api/speaking/practice/questions':{prompts:[
   {id:target,part:'part1',promptText:question},
   {id:other,part:'part1',promptText:'Other question?'}
  ]},['/api/speaking/prompts/'+target+'/support']:{promptId:target,support:{vocabulary:[]}}});
  await h.mount({mount});
  assert.deepEqual(h.qa('[data-practice-question]').map(node=>node.textContent),['1. '+question]);
  assert(h.q(`[data-local-recorder="${target}"]`));
  assert(h.q('[data-study-support]'));
  assert(h.calls.some(call=>call.path==='/api/speaking/practice/questions?channel=practice_alone&promptId='+target));
  assert(!h.calls.some(call=>call.path.includes('/facets')||call.path.includes('/ai/')));
 } finally {h.dispose();}
});

test('an unavailable assigned question does not silently select another prompt', async () => {
 const h = setup({path:'/app/speaking/practice?promptId='+target,role:'student'});
 try {
  h.stub({'/api/speaking/practice/questions':{prompts:[]}});
  await h.mount({mount});
  assert.match(h.ctx.root.textContent,/currently unavailable/);
  assert.equal(h.qa('[data-practice-question]').length,0);
  assert.equal(h.calls.length,1);
 } finally {h.dispose();}
});

test('old assignment links open solo practice and full examiner links keep their destination', () => {
 const old = '/app/speaking/ai?part=part1&promptId='+target;
 const direct = '/app/speaking/practice?part=part1&promptId='+target;
 const h = setup({path:old+'&fromPlan=1',role:'owner'});
 try {
  mountExaminer(h.ctx);
  assert.deepEqual(h.nav,[{path:direct+'&fromPlan=1',replace:true}]);
  assert.deepEqual(h.calls,[]);
  const origin = 'https://fixture.invalid';
  assert.equal(assignedSpeakingPracticeHref(origin+old,origin),direct);
  assert.equal(assignedSpeakingPracticeHref('/app/speaking/ai',origin),'/app/speaking/ai');
  assert.equal(assignedSpeakingPracticeHref('https://elsewhere.invalid'+old,origin),'https://elsewhere.invalid'+old);
 } finally {h.dispose();}
});
