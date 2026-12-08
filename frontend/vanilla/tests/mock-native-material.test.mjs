import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {renderObjectiveMaterial, renderObjectiveReview} from '../modules/mocks/objective-material.js';
import {renderMockPreview} from '../modules/mocks/preview.js';

const options=['A','B','C'].map(label=>({label,text:`Option ${label}`}));
const material={layout:'ielts-native-v1',passages:[
  {passageNo:1,title:'First passage',bodyText:'Actual passage text.'},
  {passageNo:2,title:'Second passage',bodyText:'Another passage.'}],
  questions:[
    {id:'1',part:1,type:'multiple_choice',questionText:'Choose a reason.',options},
    {id:'2',part:1,type:'true_false_not_given',questionText:'A statement.',options:['TRUE','FALSE','NOT GIVEN'].map(label=>({label,text:label}))},
    {id:'3',part:1,type:'matching',questionText:'Section A',options:[{label:'i'},{label:'ii'}]},
    {id:'4',part:1,type:'multiple_choice',pair:[4,5]},
    {id:'5',part:1,type:'multiple_choice',pair:[4,5]},
    {id:'6',part:1,type:'completion'},
    {id:'7',part:2,type:'completion',questionText:'Complete the final answer.'}],
  groups:[
    {id:'single',part:1,questionIds:['1','2','3']},
    {id:'pair',part:1,type:'multiple_choice_multi',title:'Questions 4–5',selectionCount:2,questionIds:['4','5'],options},
    {id:'gaps',part:1,questionIds:['6'],stimulusText:'Total: {{6}}'},
    {id:'last',part:2,questionIds:['7']}],
};

function setup(){
  const dom=new JSDOM('<!doctype html><html><body></body></html>');
  globalThis.document=dom.window.document;globalThis.Node=dom.window.Node;
  dom.window.HTMLElement.prototype.scrollIntoView=function(){};
  return dom;
}

test('native controls save IELTS answers, enforce two selections and navigate both pair numbers',()=>{
  const dom=setup(),answers={},changes=[];
  const root=renderObjectiveMaterial({material,skill:'reading',answers,onAnswer:(...args)=>changes.push(args)});
  document.body.append(root);
  root.querySelector('input[name="reading-q1"][value="B"]').click();
  root.querySelector('input[name="reading-q2"][value="NOT GIVEN"]').click();
  const select=root.querySelector('select');select.value='ii';select.dispatchEvent(new dom.window.Event('change'));
  const checks=[...root.querySelectorAll('input[type=checkbox]')];
  checks[0].click();checks[1].click();checks[2].click();
  assert.equal(checks[2].checked,false);
  assert.deepEqual([answers['4'],answers['5']],['A','B']);
  checks[1].click();checks[2].click();
  assert.deepEqual([answers['4'],answers['5']],['A','C']);
  const input=root.querySelector('input[data-native-question="6"]');
  input.value='42';input.dispatchEvent(new dom.window.Event('input'));
  assert.deepEqual(answers,{'1':'B','2':'NOT GIVEN','3':'ii','4':'A','5':'C','6':'42'});
  root.querySelector('[aria-label="Go to question 5"]').click();
  assert.equal(document.activeElement,checks[0]);
  root.querySelector('[aria-label="Go to question 7"]').click();
  assert.equal(root.querySelector('[data-native-part="1"]').hidden,true);
  assert.equal(root.querySelector('[data-native-part="2"]').hidden,false);
  assert.equal(document.activeElement.getAttribute('data-native-question'),'7');
  assert.equal(changes.at(-1)[1],'42');
});

test('native controls restore saved selections without firing autosave',()=>{
  setup();let changes=0;
  const root=renderObjectiveMaterial({material,skill:'reading',answers:{'1':'B','3':'ii','4':'A','5':'C','6':'saved'},onAnswer:()=>changes++});
  assert.equal(root.querySelector('input[name="reading-q1"][value="B"]').checked,true);
  assert.equal(root.querySelector('select').value,'ii');
  assert.equal(root.querySelector('input[data-native-question="6"]').value,'saved');
  assert.equal(root.querySelectorAll('input[type=checkbox]:checked').length,2);
  assert.equal(changes,0);
});

test('uploaded groups keep all answer controls when a stimulus contains only some questions',()=>{
  setup();
  const questions=[
    {id:'1',part:1,type:'completion'},
    {id:'2',part:1,type:'matching',questionText:'Choose a location.',options},
    {id:'3',part:1,type:'completion',questionText:'Write the final value.'},
  ];
  const root=renderObjectiveMaterial({
    skill:'listening',answers:{},onAnswer:()=>{},
    material:{questions,groups:[{part:1,questionIds:['1','2'],stimulusText:'Price {{1}}\nReference {{1}}'}]},
  });
  assert.equal(root.querySelectorAll('[data-native-question="1"]').length,1);
  const matching=root.querySelector('select[data-native-question="2"]');
  assert.equal(matching.options[1].textContent,'A. Option A');
  assert(root.querySelector('input[data-native-question="3"]'));
});

test('review renders rationale as text and staff preview does not invent a grade',()=>{
  setup();
  const item={questionId:'1',number:1,correctAnswer:'A',studentAnswer:'B',questionText:'Question',
    explanation:'<script>untrusted()</script>',evidenceQuote:'Exact passage evidence.'};
  const review=renderObjectiveReview([item],'uz');
  assert.equal(review.querySelector('script'),null);
  assert.match(review.textContent,/<script>untrusted/);
  assert.doesNotMatch(review.querySelector('summary').textContent,/Noto‘g‘ri/);
  assert.match(renderObjectiveReview([{...item,isCorrect:false}],'uz').textContent,/Noto‘g‘ri/);
  let closed=false;
  const preview=renderMockPreview({testId:'test-1',title:'Mock 1',materials:{reading:{...material,questions:material.questions.map(q=>({...q,explanation:'Clear reason.',correctAnswer:'A'}))}}},
    {locale:'uz',onClose:()=>{closed=true;}});
  assert.equal(preview.querySelector('[data-mock-objective-review]'),null);
  assert.doesNotMatch(preview.textContent,/Clear reason/);
  const unanswered=renderObjectiveReview([{...item,studentAnswer:'',isCorrect:null}],'en');
  assert.equal(unanswered.querySelector('[data-mock-review-outcome]').dataset.mockReviewOutcome,'empty');
  assert.doesNotMatch(unanswered.textContent,/Incorrect|Correct answer|Exact passage evidence/);
  [...preview.querySelectorAll('button')].find(b=>b.textContent==='Ko‘rishni yopish').click();
  assert.equal(closed,true);
});

test('next part changes the mounted exam part without replacing audio or losing answers',()=>{
  setup();
  const audio=document.createElement('audio');
  const changes=[],parts=[];
  const root=renderObjectiveMaterial({material,skill:'listening',answers:{},audioWidget:audio,
    onAnswer:(...args)=>changes.push(args),onPartChange:state=>parts.push(state)});
  document.body.append(root);
  const input=root.querySelector('input[data-native-question="6"]');
  input.value='42';input.dispatchEvent(new document.defaultView.Event('input'));
  assert.equal(root.advancePart(),true);
  assert.equal(root.dataset.activePart,'2');
  assert.equal(root.querySelector('audio'),audio);
  assert.equal(input.value,'42');
  assert.equal(root.advancePart(),false);
  assert.deepEqual(parts.at(-1),{part:2,hasNext:false});
  assert.equal(changes.length,1);
  root.querySelector('[aria-label="Go to question 1"]').click();
  assert.equal(root.dataset.activePart,'1');
  assert.equal(parts.at(-1).hasNext,true);
});


test('labelled reading sections render bold letters and periods; unlabelled text stays intact',()=>{
  setup();
  const root=renderObjectiveMaterial({material:{...material,passages:[
    {passageNo:1,title:'Labelled',bodyText:'A First section.\n B Second section.\nC. Third section.'},
    {passageNo:2,title:'Ordinary',bodyText:'A sentence starts here.\nAnother normal paragraph.'}]},
    skill:'reading',answers:{},onAnswer:()=>{}});
  const paragraphs=[...root.querySelectorAll('.mock-native-passage-paragraph')];
  assert.deepEqual(paragraphs.slice(0,3).map(p=>p.querySelector('strong')?.textContent),['A. ','B. ','C. ']);
  assert.equal(paragraphs[3].textContent,'A sentence starts here.');
  assert.equal(paragraphs[3].querySelector('strong'),null);
});

test('mock text highlight and removal preserve passage text, part navigation and answers',()=>{
  const dom=setup(),answers={};
  const root=renderObjectiveMaterial({material,skill:'reading',answers,onAnswer:()=>{}});
  document.body.append(root);
  const paragraph=root.querySelector('.mock-native-passage-paragraph');
  function select(node,start,end){
    const range=document.createRange();range.setStart(node,start);range.setEnd(node,end);
    dom.window.getSelection().removeAllRanges();dom.window.getSelection().addRange(range);
    paragraph.dispatchEvent(new dom.window.MouseEvent('mouseup',{bubbles:true}));
  }
  select(paragraph.firstChild,0,6);
  root.querySelector('[data-mock-highlight-add]').click();
  assert.equal(paragraph.querySelector('mark')?.textContent,'Actual');
  assert.equal(paragraph.textContent,'Actual passage text.');
  root.querySelector('input[name="reading-q1"][value="B"]').click();
  root.advancePart();
  root.querySelector('[aria-label="Go to question 1"]').click();
  assert.equal(paragraph.querySelector('mark')?.textContent,'Actual');
  assert.equal(answers['1'],'B');
  select(paragraph.querySelector('mark').firstChild,0,3);
  root.querySelector('[data-mock-highlight-remove]').click();
  assert.equal(paragraph.querySelector('mark')?.textContent,'ual');
  root.querySelector('[data-mock-highlight-clear]').click();
  assert.equal(paragraph.querySelector('mark'),null);
  assert.equal(paragraph.textContent,'Actual passage text.');
});
