import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {managementAreas} from '../modules/staff-final30/management-hub.js';
import {returnPolicy} from '../modules/campus/return-policy.js';
import {mockCreateMount} from '../modules/staff-final30/mock-create.js';
import {setup,tick,ID} from './staff-final30/harness.mjs';
import en from '../js/i18n/en.js';
import uz from '../js/i18n/uz.js';
const read=name=>fs.readFileSync(new URL('../modules/staff-final30/'+name,import.meta.url),'utf8');

test('management shows Mock Tests landing for teacher, admin and owner',()=>{
 for(const dict of [en,uz]){
  for(const role of ['teacher','admin','owner']){
   const areas=managementAreas(dict,role);
   assert.equal(areas.some(a=>a.href==='/app/management?view=mocks'),true);
   assert.equal(areas.some(a=>a.href==='/app/management?view=mock-grading'),false);
  }
  assert.equal(managementAreas(dict,'student').some(a=>a.href.includes('view=mocks')),false);
 }
});

test('Mock landing and two child workspaces are separately addressable',()=>{
 const home=read('mock-management.js'),author=read('mock-create.js'),hub=read('management-hub.js');
 assert.match(home,/view=mock-create/);assert.match(home,/view=mock-grading/);
 assert.match(hub,/mock-management\.js/);assert.match(hub,/mock-create\.js/);
 assert.match(author,/\/api\/staff\/mocks\/authoring/);
 assert.match(author,/data-mock-author-publish/);
});

test('an admin can publish a saved draft directly to students',async()=>{
 const h=setup({path:'/app/management?view=mock-create',role:'admin'});
 try{
  const id=ID(22),path='/api/staff/mocks/authoring';
  let published=false;
  const draft={id,title:'Sample Mock',track:'academic',status:'draft',locked:true,
    sections:{listening:ID(23)},speakingMode:'auto',speakingTopics:{}};
  h.stub({[path]:(_path,{method,body})=>{
   if(method==='POST'){
    assert.deepEqual(body,{id,title:draft.title,track:draft.track,sections:draft.sections,
      speakingMode:'auto',speakingTopics:{},publish:true,locked:false});
    published=true;
    return {testId:id,status:'published',locked:false};
   }
   return {tests:[{...draft,status:published?'published':'draft',locked:!published}],versions:[]};
  }});
  await mockCreateMount(h.ctx);
  const action=h.q('[data-mock-author-publish-draft]');
  assert.equal(action.textContent,'Publish to students');
  h.click(action);
  await tick();
  assert(published);
  assert.equal(h.q('[data-mock-author-publish-draft]'),null);
  assert.equal(h.q('[data-mock-author-access]').textContent,'Lock');
 }finally{h.dispose();}
});

test('new Mock pages use shared Back header only',()=>{
 const origin='https://learnersarea.uz';
 assert.deepEqual(returnPolicy(new URL('/app/management?view=mocks',origin)),{mode:'back',href:'/app/management'});
 for(const tab of ['mock-create','mock-grading'])
  assert.deepEqual(returnPolicy(new URL(`/app/management?view=${tab}`,origin)),{mode:'back',href:'/app/management?view=mocks'});
 assert.doesNotMatch(read('mock-grading.js'),/el\('a', \{href: '\/app\/management', class: 'btn-secondary btn-sm'\}, L\.backManagement\)/);
});

test('grading prompts are model neutral without changing import schema',()=>{
 const s=read('mock-grading.js');
 assert.match(s,/AI Prompts/);assert.doesNotMatch(s,/Gemini Pro uchun rasmiy/);
 assert.match(s,/la\.mock\.grading\.v1/);
});
