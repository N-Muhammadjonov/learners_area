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

test('Mock bind, upload and access reload restore the current controls',async()=>{
 const h=setup({path:'/app/management?view=mock-create',role:'admin'});
 const lesson=ID(51),testId=ID(52),source=ID(53);
 let locked=true,writes=0;
 try{
  h.stub({'/api/staff/mocks/authoring':{tests:[{id:testId,title:'Synthetic mock',track:'academic',
   get locked(){return locked;},status:'published',sections:{},speakingMode:'auto'}],
   versions:[{id:lesson,module:'mock',contentType:'reading',title:'Synthetic material',track:'academic'}],
   existingSources:{reading:[{id:source,title:'Synthetic source'}]}},
   '/api/staff/mocks/existing':(_,{body})=>{
    assert.equal(body.sourceId,source);writes++;return {id:lesson};
   },
   '/api/staff/mocks/materials':(_,{body})=>{
    assert.equal(body.get('slot'),'reading');writes++;return {id:lesson};
   },
   ['/api/staff/mocks/'+testId+'/access']:(_,{body})=>{locked=body.locked;writes++;return {ok:true};},
  });
  await mockCreateMount(h.ctx);
  const controls=()=>h.qa('[data-mock-author-new],[data-mock-author-save],[data-mock-author-publish]');
  const assertReady=()=>assert(controls().length>=2&&controls().every(button=>!button.disabled));
  h.q('[data-mock-existing-select=reading]').value=source;
  h.click(h.q('[data-mock-existing-bind=reading]'));await tick();assertReady();
  h.change(h.q('[data-mock-source-mode=reading]'),'new');
  const input=h.q('[data-mock-material-json=reading]');
  Object.defineProperty(input,'files',{value:[new File(['{}'],'fixture.json',{type:'application/json'})]});
  h.click(h.q('[data-mock-material-upload=reading]'));await tick();assertReady();
  for(const value of ['false','true']){
   h.click(h.q('[data-mock-author-access]'));await tick();assertReady();
   assert.equal(h.q('[data-mock-author-access]').getAttribute('aria-pressed'),value);
  }
  assert.equal(writes,4);
 }finally{h.dispose();}
});
