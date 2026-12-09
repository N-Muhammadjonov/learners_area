import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesVideoFilter} from '../modules/video/library.js';
import {videoProgressText} from '../modules/shared/progress.js';

const rows=[
 {title:'How to Make Stress Your Friend',state:'available'},
 {title:'How Sugar Affects the Brain',state:'in_progress'},
 {title:'Why Work Doesn’t Happen at Work',state:'completed'},
 {title:'Course video',state:'completed',progressState:'available',courseTitle:'Academic Listening'},
 {title:'Course in progress',state:'available',progressState:'in_progress',unitTitle:'Module Two'},
];
const filter=(status,query='')=>rows.filter(row=>matchesVideoFilter(row,status,query)).map(row=>row.title);
test('TED filters include all, unstarted, in-progress and completed items with course progress precedence',()=>{
 assert.equal(filter('all').length,5);
 assert.deepEqual(filter('not_started'),[rows[0].title,rows[3].title]);
 assert.deepEqual(filter('in_progress'),[rows[1].title,rows[4].title]);
 assert.deepEqual(filter('completed'),[rows[2].title]);
});
test('TED search normalizes case, whitespace and apostrophes, and combines with status',()=>{
 assert.deepEqual(filter('all',"  WORK doesn't "),[rows[2].title]);
 assert.deepEqual(filter('in_progress','brain sugar'),[rows[1].title]);
 assert.deepEqual(filter('completed','sugar'),[]);
 assert.deepEqual(filter('not_started','academic listening'),[rows[3].title]);
 assert.deepEqual(filter('in_progress','module two'),[rows[4].title]);
});
test('TED progress uses measured duration and does not invent a percentage for unknown duration',()=>{
 assert.equal(videoProgressText('in_progress',60,120,'In progress'),'In progress · 1:00 / 50%');
 assert.equal(videoProgressText('in_progress',60,null,'In progress'),'In progress · 1:00');
 assert.equal(videoProgressText('completed',120,120,'Completed'),'Completed');
});
