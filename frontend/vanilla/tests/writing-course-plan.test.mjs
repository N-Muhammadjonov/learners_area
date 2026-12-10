import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {grammarPracticeHref} from '../modules/grammar/practice-route.js';
import {resolveWritingPractice, resolveWritingTopic, writingPracticeHref} from '../modules/grammar/writing-course/site.js';

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const course = '../modules/grammar/writing-course/';
const index = read(course + 'index.json');
const previous = read('../modules/grammar/writing-v2/index.json');
const plan = read('../../../services/backend/app/data/writing_course_plan.json');
const lessons = ['A','GT','E','G','L'].flatMap(group=>read(course + group + '.json'));
const {labs} = read(course + 'practice.json');

test('saved Writing rules and chapters resolve to authored topics',()=>{
  assert.equal(lessons.length,94);
  assert.equal(Object.keys(index.aliases).length,previous.rules.length);
  assert.deepEqual(Object.keys(index.chapters).sort(),previous.chapters.map(chapter=>chapter.id).sort());
  assert.deepEqual(index.topics,lessons.map(lesson=>lesson.id));
  for (const rule of previous.rules) {
    const href = grammarPracticeHref('/app/grammar?tab=writing&book=' + rule.id,{fromPlan:true});
    const query = new URL(href,'https://test.invalid').searchParams;
    assert.equal(query.get('from'),'plan');
    assert.equal(query.get('track'),'writing');
    assert.equal(resolveWritingTopic(index,query.get('book')),plan.aliases[rule.id]);
    assert(plan.topics[plan.aliases[rule.id]]);
  }
  for (const chapter of previous.chapters) {
    assert(index.topics.includes(resolveWritingTopic(index,chapter.id)));
  }
  assert.equal(resolveWritingTopic(index,'wr-999'),null);
  assert.equal(resolveWritingTopic(index,'wc-G01'),'G01');
  assert.equal(resolveWritingTopic(index,'G01'),'GT12');
});

test('all four practice stages have a standalone site route and valid links to assigned topics',()=>{
  assert.equal(labs.length,15);
  assert.equal(new Set(labs.map(item=>item.id)).size,labs.length);
  const practiceIds = new Set(labs.map(item=>item.id));
  for (const {labLinks = []} of lessons) {
    assert(labLinks.every(id=>practiceIds.has(id)));
  }
  for (const {id,related} of labs) {
    assert(related.every(topic=>index.topics.includes(topic)));
    for (const stage of [1,2,3,4]) {
      const view = `#lab/${id}/${stage}`;
      const url = new URL(writingPracticeHref(view),'https://test.invalid');
      const book = url.searchParams.get('book');
      assert.equal(url.pathname,'/app/grammar/practice');
      assert.equal(url.searchParams.get('track'),'writing');
      assert.equal(resolveWritingPractice(labs,book,url.searchParams.get('stage')),view);
      assert.equal(resolveWritingTopic(index,book),null);
    }
  }
  for (const id of ['editing','ideas','maps','review']) {
    assert.equal(resolveWritingPractice(labs,'wp-'+id,null),'#lab/'+id);
  }
  assert.equal(resolveWritingPractice(labs,'wp-practice',null),'#lab');
  assert.equal(resolveWritingPractice(labs,'wp-AC07','5'),'#lab/AC07');
  assert.equal(resolveWritingPractice(labs,'wp-invalid','3'),null);
});

test('new plan URLs and server grading keys match all live lessons',()=>{
  for (const lesson of lessons) {
    const id = 'wc-' + lesson.id;
    const href = grammarPracticeHref('/app/grammar?tab=writing&book=' + id,{fromPlan:true});
    const url = new URL(href,'https://test.invalid');
    assert.equal(url.pathname,'/app/grammar/practice');
    assert.equal(resolveWritingTopic(index,url.searchParams.get('book')),lesson.id);
    assert.equal(plan.topics[lesson.id].title,lesson.title);
    assert.deepEqual(plan.topics[lesson.id].answers,
      ['focus','concept','probe'].map(key=>[String(lesson.exercises[key].right)]));
  }
});
