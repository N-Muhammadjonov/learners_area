import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {grammarPracticeHref} from '../modules/grammar/practice-route.js';
import {resolveWritingTopic} from '../modules/grammar/writing-course/site.js';

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const course = '../modules/grammar/writing-course/';
const index = read(course + 'index.json');
const previous = read('../modules/grammar/writing-v2/index.json');
const plan = read('../../../services/backend/app/data/writing_course_plan.json');
const lessons = ['A','GT','E','G','L'].flatMap(group=>read(course + group + '.json'));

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
