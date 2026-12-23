/** V54 My Progress browser checks against SYNTHETIC per-region projections (the live backend is not
 * contacted). Covers: new learner, Reading/Listening zero vs no score, Writing with/without evaluation,
 * Speaking without a score, attempt band charts, empty and mixed vocabulary,
 * retention, heatmap levels, single and total failures with retry, partial unavailable regions,
 * EN/UZ, light/dark, desktop/tablet/mobile overflow, routing, back, reload, stale-response isolation,
 * keyboard/accessibility semantics and cleanup. */
import {chromium as playwright} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import {publicPolicy, fixtureSession} from './fixtures.mjs';
import en from '../js/i18n/en.js';
import uz from '../js/i18n/uz.js';

const browser = await playwright.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  headless: true,
});
const base = 'http://learners-area-fixture.local';
const root = path.resolve(import.meta.dirname, '..');
const results = [];
async function check(name, fn) {
  if (process.env.TEST_FILTER && !name.includes(process.env.TEST_FILTER)) return;
  try { await fn(); results.push({name, status: 'PASS'}); console.log('PASS', name); }
  catch (e) { results.push({name, status: 'FAIL', error: String(e.message).slice(0, 700)}); console.error('FAIL', name, String(e.message).slice(0, 700)); }
}

// ---------- synthetic projections (shapes mirror js/adapters/progress-v54.js) ----------
const dayStr = n => new Date(Date.UTC(2026, 6, 6) + n * 864e5).toISOString().slice(0, 10);
const weekStarts = n => Array.from({length: n}, (_, i) => new Date(Date.UTC(2026, 7, 31) + i * 7 * 864e5).toISOString().slice(0, 10));
const series = (values) => weekStarts(values.length).map((weekStart, i) => ({weekStart, value: values[i], count: values[i] === null ? 0 : 2}));
const heatmap = () => Array.from({length: 12}, (_, w) => Array.from({length: 7}, (_, d) => ({day: dayStr(w * 7 + d), count: (w * 7 + d) % 8})));
const emptyHeatmap = () => Array.from({length: 12}, (_, w) => Array.from({length: 7}, (_, d) => ({day: dayStr(w * 7 + d), count: 0})));
const LEVELS = ['A2', 'B1', 'B2', 'C1', 'C2'];
const retentionEmpty = () => LEVELS.map(level => ({level, attempts: 0, textsCompleted: 0, best: null, recent: [], average: null, change: null}));
const byStateFull = {new: 3, learning: 2, review: 1, known: 1, mastered: 2, activated: 1};
const byStateZero = {new: 0, learning: 0, review: 0, known: 0, mastered: 0, activated: 0};

const summaryFull = {
  reading: {attempts: 5, submitted: 4, score: 30, total: 40, accuracy: 75},
  listening: {attempts: 3, submitted: 3, score: 0, total: 15, accuracy: 0},
  speaking: {attempts: 2, submitted: 2, transcribed: 1},
  writing: {submissions: 3, latestBand: 6.5, latestEvaluationAt: '2026-10-01T09:00:00Z', lastSubmittedAt: '2026-10-02T09:00:00Z', evaluationUnavailable: false},
  vocabulary: {total: 14, due: 2, byState: byStateFull},
  lessons: {total: 12, open: 4, inProgress: 1, completed: 5},
  assignments: {total: 3, open: 1, completed: 2},
  mocks: {attempts: 6, finished: 5, bestBand: 7.5},
  unavailableRegions: [],
};
const summaryNew = {
  reading: {attempts: 0, submitted: 0, score: 0, total: 0, accuracy: null},
  listening: {attempts: 0, submitted: 0, score: 0, total: 0, accuracy: null},
  speaking: {attempts: 0, submitted: 0, transcribed: 0},
  writing: {submissions: 0, latestBand: null, latestEvaluationAt: null, lastSubmittedAt: null, evaluationUnavailable: false},
  vocabulary: {total: 0, due: 0, byState: byStateZero},
  lessons: {total: 0, open: 0, inProgress: 0, completed: 0},
  assignments: {total: 0, open: 0, completed: 0},
  mocks: {attempts: 0, finished: 0, bestBand: null},
  unavailableRegions: [],
};
const emptyWeeks = series(Array(8).fill(null));
const emptyBands = {completed: 0, accuracy: null, bandCount: 0, averageBand: null, bestBand: null, firstBand: null,
  recent: [], weekly: emptyWeeks, weeklyBand: emptyWeeks};
const attemptBands = {
  reading: {completed: 4, accuracy: 75, bandCount: 3, averageBand: 7.17, bestBand: 8, firstBand: 6.5, weekly: series([50, null, 70, 80, null, 75, 90, 85]),
    weeklyBand: series([3.5, null, 7.25, null, null, null, null, 8]),
    recent: [{day: '2026-09-01', band: 6.5}, {day: '2026-09-08', band: 7}, {day: '2026-09-15', band: 8}]},
  listening: {completed: 2, accuracy: 60, bandCount: 0, averageBand: null, bestBand: null, firstBand: null, recent: [],
    weekly: series([null, null, null, null, null, null, null, 0]), weeklyBand: emptyWeeks},
};
const trendsFull = {
  weeklyPractice: {weekStart:'2026-12-21',listening:{count:2,value:63.0,unit:'percent'},reading:{count:3,value:72.0,unit:'percent'},
    writing:{count:0,value:null},speaking:{count:1,value:0}},
  attemptBands,
  generalReadingPractice: {completed: 2, accuracy: 85},
  reading: series([99, null, 99, 99, null, 99, 99, 99]),
  listening: series([null, null, null, null, null, null, null, 99]),
  writing: series([null, null, 6, null, 6.5, null, null, null]),
  speaking: series([null, null, null, null, null, null, null, null]),
  heatmap: heatmap(),
  retention: [
    {level: 'A2', attempts: 0, textsCompleted: 0, best: null, recent: [], average: null, change: null},
    {level: 'B1', attempts: 4, textsCompleted: 2, best: 80, recent: [60, 70, 75, 80], average: 71, change: 20},
    {level: 'B2', attempts: 1, textsCompleted: 1, best: 50, recent: [50], average: 50, change: null},
    {level: 'C1', attempts: 0, textsCompleted: 0, best: null, recent: [], average: null, change: null},
    {level: 'C2', attempts: 0, textsCompleted: 0, best: null, recent: [], average: null, change: null},
  ],
};
const trendsNew = {
  attemptBands: {reading: emptyBands, listening: emptyBands},
  reading: series([null, null, null, null, null, null, null, null]),
  listening: series([null, null, null, null, null, null, null, null]),
  writing: series([null, null, null, null, null, null, null, null]),
  speaking: series([null, null, null, null, null, null, null, null]),
  heatmap: emptyHeatmap(),
  retention: retentionEmpty(),
};
const DEFAULTS = {progressSummary: summaryFull, progressStreak: {streak: 4}, progressTrends: trendsFull};

async function fixture({locale = 'en', theme = 'day', width = 1440, regions = {}, role = 'student'} = {}) {
  const context = await browser.newContext({viewport: {width, height: 900}, serviceWorkers: 'block'});
  await context.addCookies([{name: 'la_locale', value: locale, url: base}, {name: 'la_theme', value: theme, url: base}]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message)));
  const state = {views: [], writes: []};
  await context.route('**/*', async route => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname;
    if (u.origin !== base) return route.abort();
    if (!p.startsWith('/api/')) {
      const name = r.resourceType() === 'document' ? 'index.html' : p.slice(1);
      const file = path.resolve(root, name);
      if (!file.startsWith(root + path.sep) || !await fs.stat(file).then(stat => stat.isFile(), () => false)) {
        return route.fulfill({status: 404});
      }
      return route.fulfill({path: file});
    }
    if (p === '/api/presence') return route.fulfill({status: 204});
    if (r.method() !== 'GET' && !p.startsWith('/api/frontend/')) state.writes.push({method: r.method(), path: p});
    const reply = (status, json) => route.fulfill({status, json});
    if (p === '/api/frontend/public') return reply(200, publicPolicy);
    if (p === '/api/frontend/session') return reply(200, fixtureSession(role));
    if (p === '/api/auth/state') return reply(200, {ok: true, role, accountStatus: 'active',
      expiresAt: Math.floor(Date.now() / 1000) + 3600});
    if (p === '/api/notifications') return reply(200, {notifications: [], unread: 0});
    if (p === '/api/mocks/catalog') return reply(200, regions.mockCatalog??{ok:true,attempts:[],tests:[]});
    if (p === '/api/guardian/children') return reply(200, {children: [{studentId: 'child-1', name: 'Fixture learner'}]});
    if (p === '/api/frontend/view' || p === '/api/guardian/children/child-1/progress') {
      const rt = u.searchParams.get('route') ?? '/app/progress', region = u.searchParams.get('region');
      state.views.push({route: rt, region, method: r.method()});
      const spec = regions[region] ?? DEFAULTS[region] ?? (region === 'progressMocks' ?
        {tests: [], attempts: [], catalogueUnavailable: false, attemptsUnavailable: false, attemptTitlesUnavailable: false} : undefined);
      const data = typeof spec === 'function' ? await spec(state, region) : spec;
      if (data === undefined || data?.status) return reply(data?.status ?? 503, {error: 'unavailable'});
      return reply(200, {version: 1, route: rt, region, data: {[region]: data}});
    }
    return reply(503, {error: 'unavailable'});
  });
  return {context, page, state, errors, close: () => context.close()};
}
const until = async (fn, message, timeout = 6000) => {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await Promise.resolve().then(fn).catch(e => e);
    if (last === true) return;
    await new Promise(r => setTimeout(r, 80));
  }
  throw new Error(message + ' (last=' + String(last) + ')');
};
const noOverflow = async f => assert.equal(await f.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'horizontal overflow');
const noErrors = f => assert.deepEqual(f.errors, [], 'page errors: ' + f.errors.join(' | '));
const open = async (f, path = '/app/progress') => {
  await f.page.goto(base + path);
  await f.page.locator('[data-route-usable="progress"]').waitFor();
  await until(async () => (await f.page.locator('[data-async-loading]').count()) === 0, 'still loading');
  // The router focuses the page heading when the route commits; wait for that so later focus is ours.
  await until(async () => f.page.evaluate(() => document.activeElement?.tagName === 'H1'), 'route did not settle on heading focus');
};
const text = (f, sel) => f.page.locator(sel).first().textContent();
const attr = (f, sel, name) => f.page.locator(sel).first().getAttribute(name);

await check('one upper weekly band chart and adjacent current-week practice use separate evidence',async()=>{
  const a={id:'m',kind:'full',status:'completed',finishedAt:'2026-10-19T15:00:00Z',estimatedBand:8.5,sections:{}};
  for(const width of [1440,390]) {
    const f=await fixture({locale:'uz',theme:'night',width,regions:{mockCatalog:{ok:true,tests:[],attempts:[a,{...a,id:'n',kind:'reading',estimatedBand:5.5}]}}});
    try{
      await open(f);
      const chart=f.page.locator('.practice-overview [data-progress-attempt-bands] svg');
      await chart.waitFor();
      assert.equal(await f.page.locator('svg[data-band-scale="4.0-9.0"]').count(),1,'Only one 4–9 chart');
      assert.equal(await f.page.locator('[data-progress-attempt-band-details] svg').count(),0,'Do not duplicate chart below');
      assert.deepEqual(await chart.locator('[data-band-tick]').evaluateAll(nodes=>nodes.map(node=>node.dataset.bandTick)),['4.0','5.0','6.0','7.0','8.0','9.0']);
      assert.equal(await chart.locator('[data-weekly-band-series="reading"] [data-weekly-band-point]').count(),3);
      assert.equal(await chart.locator('[data-weekly-band-series="mock"] [data-weekly-band-point="8.5"]').count(),1);
      assert.equal(await chart.locator('[data-weekly-band-series="mock"] [data-weekly-band-point="5.5"]').count(),0);
      assert.deepEqual(await f.page.locator('[data-practice-week] .practice-row strong').allTextContents(),['63.0%','72.0%','—','0.0']);
      await noOverflow(f);
      noErrors(f);
      if(process.env.PROGRESS_SCREENSHOTS)await f.page.locator('.practice-overview').screenshot({path:process.env.PROGRESS_SCREENSHOTS+'/progress-week-'+width+'.png'});
    }finally{await f.close();}
  }
});

// ---------- routing, shell and states ----------
await check('route resolves to native My Progress with heading, subtitle and Reports link', async () => {
  const f = await fixture();
  try {
    await open(f);
    assert.equal(await text(f, 'h1'), en.nav.progress);
    assert.equal(await f.page.locator('#root').getAttribute('inert'),null);
    assert.equal(await f.page.locator('[data-riwi-scene=welcome]').count(),0,'Direct Progress entry must not interrupt study');
    assert.equal(await f.page.evaluate(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('/images/riwi/welcome.webm'))),false);
    assert.equal(await attr(f, '[data-progress-reports-link]', 'href'), '/app/reports');
    assert.equal(await text(f, '[data-progress-reports-link]'), en.reporter.openFromProgress);
    assert.ok(f.state.views.some(v => v.region === 'progressSummary' && v.route === '/app/progress'));
    assert.ok(f.state.views.every(v => v.method === 'GET'));
    assert.deepEqual(f.state.writes, []);
    noErrors(f);
  } finally { await f.close(); }
});

await check('skill cards show attempt counts and links with accuracy in the first-attempt section', async () => {
  const f = await fixture();
  try {
    await open(f);
    assert.equal(await attr(f, '[data-progress-module="reading"]', 'data-progress-attempts'), '5');
    assert.equal(await f.page.locator('[data-progress-module="reading"] [data-progress-value]').count(), 0);
    assert.equal(await text(f, '[data-attempt-band-panel="reading"] [data-attempt-band-stat="accuracy"]'), '75%');
    assert.equal(await text(f, '[data-attempt-band-panel="listening"] [data-attempt-band-stat="accuracy"]'), '60%');
    assert.match(await text(f, '[data-progress-module="listening"]'), /3 attempts|3 /);
    assert.equal(await attr(f, '[data-progress-module="reading"]', 'href'), '/app/reading');
    assert.equal(await attr(f, '[data-progress-module="writing"]', 'href'), '/app/writing');
    assert.equal(await attr(f, '[data-progress-module="speaking"]', 'href'), '/app/speaking');
  } finally { await f.close(); }
});

await check('new learner: no attempts, no score, zero vocabulary and empty trend states', async () => {
  const f = await fixture({regions: {progressSummary: summaryNew, progressStreak: {streak: 0}, progressTrends: trendsNew}});
  try {
    await open(f);
    assert.equal(await attr(f, '[data-progress-module="reading"]', 'data-progress-attempts'), '0');
    assert.equal(await text(f, '[data-attempt-band-panel="reading"] [data-attempt-band-stat="accuracy"]'), '—');
    assert.equal(await f.page.locator('[data-trend-empty]').count(), 4);
    assert.equal(await f.page.locator('[data-trend-unavailable]').count(), 0);
    assert.equal(await f.page.locator('[data-heat="0"]').count(), 84);
    assert.equal(await f.page.locator('[data-retention-trend-level]').count(), 5);
    assert.equal(await f.page.locator('[data-vocab-state]').count(), 6);
    assert.match(await text(f, '[data-attempt-band-panel="reading"]'), /No scored attempts yet/);
    assert.equal(await text(f, '[data-attempt-band-panel="reading"] [data-attempt-band-stat="latest"]'), '—');
    noErrors(f);
  } finally { await f.close(); }
});

await check('Writing: latest estimate shown, and "no estimate yet" without evaluation', async () => {
  const f = await fixture();
  try {
    await open(f);
    assert.equal(await attr(f, '[data-progress-module="writing"] [data-progress-value]', 'data-progress-value'), '6.5');
    assert.equal(await attr(f, '[data-progress-module="writing"]', 'data-progress-attempts'), '3');
  } finally { await f.close(); }
  const g = await fixture({regions: {progressSummary: {...summaryFull, writing: {...summaryFull.writing, latestBand: null}}}});
  try {
    await open(g);
    assert.equal(await attr(g, '[data-progress-module="writing"] [data-progress-value]', 'data-progress-value'), 'none');
    assert.match(await text(g, '[data-progress-module="writing"]'), new RegExp(en.progress.noEstimateYet));
  } finally { await g.close(); }
});

await check('Writing with evaluation unavailable shows an unknown state, never a band', async () => {
  const f = await fixture({regions: {progressSummary: {...summaryFull, writing: {...summaryFull.writing, latestBand: 6.5, evaluationUnavailable: true}}}});
  try {
    await open(f);
    assert.equal(await attr(f, '[data-progress-module="writing"] [data-progress-value]', 'data-progress-value'), 'unavailable');
    assert.equal(await text(f, '[data-progress-module="writing"] [data-progress-value]'), '—');
    assert.match(await text(f, '[data-progress-module="writing"]'), new RegExp(en.errors.unknown));
  } finally { await f.close(); }
});

await check('Speaking never shows a score: with and without transcript', async () => {
  for (const transcribed of [1, 0]) {
    const f = await fixture({regions: {progressSummary: {...summaryFull, speaking: {attempts: 2, submitted: 2, transcribed}}}});
    try {
      await open(f);
      const card = f.page.locator('[data-progress-module="speaking"]');
      assert.equal(await attr(f, '[data-progress-module="speaking"] [data-progress-value]', 'data-progress-value'), 'none');
      assert.equal(await text(f, '[data-progress-module="speaking"] [data-progress-value]'), en.progress.noScore);
      assert.match(await card.textContent(), new RegExp(`${transcribed} ${en.progress.transcribed}`));
      assert.doesNotMatch(await card.textContent(), /\d%|band/i);
    } finally { await f.close(); }
  }
});

await check('Reading and Listening use the attempt projection with separate accuracy and band averages', async () => {
  const f = await fixture();
  try {
    await open(f);
    const reading = f.page.locator('[data-attempt-band-panel="reading"]');
    const listening = f.page.locator('[data-attempt-band-panel="listening"]');
    assert.equal(await reading.locator('[data-attempt-band-stat="average"]').textContent(), '7.17');
    assert.equal(await reading.locator('[data-attempt-band-stat="completed"]').textContent(), '4');
    assert.equal(await reading.locator('[data-attempt-band-stat="change"]').textContent(), '+1.5');
    const chart = f.page.locator('[data-progress-attempt-bands] svg');
    assert.deepEqual(await chart.locator('[data-band-tick]').evaluateAll(nodes => nodes.map(node => node.dataset.bandTick)),
      ['4.0', '5.0', '6.0', '7.0', '8.0', '9.0']);
    assert.equal(await reading.locator('progress').getAttribute('aria-valuetext'), '7.17');
    assert.equal(await chart.locator('[data-weekly-band-series="reading"] [data-weekly-band-point]').count(), 3);
    assert.equal(await chart.locator('[data-weekly-band-point] text').count(), 0);
    assert.equal(await chart.locator('[data-weekly-band-point] circle, [data-weekly-band-point] rect').count(), await chart.locator('[data-weekly-band-point]').count());
    assert.match(await chart.locator('[data-weekly-band-point="3.5"] title').textContent(), /3\.5.*↓/);
    assert.equal(await chart.locator('[data-weekly-band-point="3.5"] [data-band-below-scale]').count(),1);
    assert.equal(await text(f, '[data-attempt-band-table] tbody tr:first-child td'), '3.5');
    assert.match(await reading.locator('[data-general-reading-practice]').textContent(), /2.*85%/);
    assert.equal(await listening.locator('[data-attempt-band-stat="accuracy"]').textContent(), '60%');
    assert.equal(await listening.locator('[data-attempt-band-stat="average"]').textContent(), '—');
    assert.equal(await chart.locator('[data-weekly-band-series="listening"] [data-weekly-band-point]').count(), 0);
    assert(!f.state.views.some(view => view.region === 'progressMocks'));
    assert.equal(await f.page.locator('[data-mock-band-panel]').count(), 0);
  } finally { await f.close(); }
});

await check('My Progress displays objective-only mock scores without inventing an overall', async () => {
  const f=await fixture({regions:{mockCatalog:{ok:true,tests:[],attempts:[
    {id:'objective-1',title:'Mock 1',kind:'custom',status:'completed',estimatedBand:null,sections:{
      listening:{band:6.5,rawScore:28,scoreMax:40},reading:{band:6,rawScore:25,scoreMax:40}}}]}}});
  try{
    await open(f);
    const row=f.page.locator('[data-progress-mock-attempt="objective-1"]');
    await row.waitFor();
    assert.equal(await row.locator('[data-progress-mock-band="listening"]').textContent(),'6.5');
    assert.equal(await row.locator('[data-progress-mock-band="reading"]').textContent(),'6.0');
    assert.match(await row.textContent(),/28 \/ 40/);
    assert.match(await row.textContent(),/25 \/ 40/);
    assert.equal(await row.locator('[data-progress-mock-skill="writing"],[data-progress-mock-skill="speaking"],[data-progress-mock-overall]').count(),0);
    assert.equal(await row.locator('a').getAttribute('href'),'/app/mocks?attempt=objective-1&results=1');
    await noOverflow(f);noErrors(f);
  }finally{await f.close();}
});

await check('a failed attempt query keeps the sibling skill and retries the trends projection', async () => {
  let calls = 0;
  const f = await fixture({regions: {progressTrends: async () =>
    (++calls === 1 ? {...trendsFull, attemptBands: {...attemptBands, reading: null}} : trendsFull)}});
  try {
    await open(f);
    assert.equal(await f.page.locator('[data-region-failure="progress-reading-bands"]').count(), 1);
    assert.equal(await text(f, '[data-attempt-band-panel="listening"] [data-attempt-band-stat="accuracy"]'), '60%');
    await f.page.locator('[data-region-retry="progress-reading-bands"]').click();
    await until(async () => (await f.page.locator('[data-region-failure="progress-reading-bands"]').count()) === 0, 'band retry failed');
    assert.equal(await text(f, '[data-attempt-band-panel="reading"] [data-attempt-band-stat="average"]'), '7.17');
    assert.equal(calls, 2);
  } finally { await f.close(); }
});

await check('guardian sees the same weekly band and accuracy, including a scored zero', async () => {
  const listening = {...attemptBands.listening, bandCount: 1, averageBand: 0, bestBand: 0, firstBand: 0,
    recent: [{day: '2026-10-20', band: 0}], weeklyBand: series([null, null, null, null, null, null, null, 0])};
  const f = await fixture({role: 'guardian', regions: {progressTrends: {...trendsFull, attemptBands: {...attemptBands, listening}}}});
  try {
    await f.page.goto(base + '/app/progress');
    await f.page.locator('[data-guardian-readonly]').waitFor();
    const chart = f.page.locator('[data-progress-attempt-bands] svg');
    await chart.waitFor();
    assert.equal(await text(f, '[data-attempt-band-panel="listening"] [data-attempt-band-stat="average"]'), '0.0');
    assert.match(await chart.locator('[data-weekly-band-series="listening"] [data-weekly-band-point="0"]').textContent(), /0\.0.*↓/);
    assert.equal(await text(f, '[data-trend-table="reading"] tbody tr:first-child td'), '50%');
    assert.equal(await text(f, '[data-trend-table="listening"] tbody tr:last-child td'), '0%');
    assert.match(await text(f, '[data-general-reading-practice]'), /2.*85%/);
  } finally { await f.close(); }
});

await check('vocabulary: mixed distribution shows counts; empty library shows real zeros', async () => {
  const f = await fixture();
  try {
    await open(f);
    assert.equal(await f.page.locator('[data-vocab-state="new"]').textContent(), `${en.progress.states.new}: 3`);
    assert.equal(await f.page.locator('[data-vocab-state="mastered"]').textContent(), `${en.progress.states.mastered}: 2`);
    assert.equal(await f.page.locator('[data-vocab-distribution] span[style]').count(), 6);
  } finally { await f.close(); }
  const g = await fixture({regions: {progressSummary: summaryNew}});
  try {
    await open(g);
    assert.equal(await g.page.locator('[data-vocab-distribution] span[style]').count(), 0);
    assert.equal(await g.page.locator('[data-vocab-state="known"]').textContent(), `${en.progress.states.known}: 0`);
    assert.equal(await g.page.locator('[data-vocabulary-states-unavailable]').count(), 0);
  } finally { await g.close(); }
});

await check('course: lesson and task figures, roadmap link and unavailable dashes', async () => {
  const f = await fixture();
  try {
    await open(f);
    assert.equal(await attr(f, '[data-lessons-completed]', 'data-lessons-completed'), '5');
    assert.equal(await attr(f, '[data-assignments-open]', 'data-assignments-open'), '1');
    // Original source (app/(shell)/progress/page.tsx): the course card button links to /app, labelled courseRoadmap.open.
    const roadmap = f.page.locator('[data-progress-course] a[href="/app"]');
    assert.equal(await roadmap.count(), 1);
    assert.equal((await roadmap.textContent()).trim(), `${en.courseRoadmap.open} →`);
    assert.equal(await f.page.locator('[data-progress-course] a[href="/app/courses/ielts"]').count(), 0);
  } finally { await f.close(); }
  const g = await fixture({regions: {progressSummary: {...summaryFull, lessons: {total: null, open: null, inProgress: null, completed: null}, assignments: null, mocks: null}}});
  try {
    await open(g);
    assert.equal(await g.page.locator('[data-lessons-completed]').count(), 0);
    assert.equal(await g.page.locator('[data-assignments-open]').count(), 0);
    assert.match(await g.page.locator('[data-progress-course]').textContent(), /—/);
  } finally { await g.close(); }
});

await check('trends: weekly charts keep empty weeks as no value and render tables', async () => {
  const f = await fixture();
  try {
    await open(f);
    assert.equal(await f.page.locator('[data-trend="reading"]').count(), 1);
    assert.equal(await f.page.locator('[data-trend-table="reading"] tbody tr').count(), 8);
    assert.equal(await text(f, '[data-trend-table="reading"] tbody tr:first-child td'), '50%');
    assert.equal(await text(f, '[data-trend-table="listening"] tbody tr:last-child td'), '0%');
    assert.match(await f.page.locator('[data-trend-table="reading"] tbody tr').nth(1).textContent(), /—/);
    assert.equal(await f.page.locator('[data-trend-table="speaking"] tbody tr td').first().textContent(), '—');
    assert.equal(await f.page.locator('[data-trend="listening"] [data-trend-empty]').count(), 0);
    assert.equal(await f.page.locator('[data-trend="speaking"] [data-trend-empty]').count(), 1);
  } finally { await f.close(); }
});

await check('retention table shows levels, last five scores, average and change', async () => {
  const f = await fixture();
  try {
    await open(f);
    const row = f.page.locator('[data-retention-trend-level="B1"]');
    assert.match(await row.textContent(), /60 → 70 → 75 → 80/);
    assert.match(await row.textContent(), /\+20/);
    assert.equal(await f.page.locator('[data-retention-trend-level="A2"] td').nth(3).textContent(), '—');
  } finally { await f.close(); }
});

await check('heatmap maps counts to all five levels and offers a table of active days', async () => {
  const f = await fixture();
  try {
    await open(f);
    for (const level of ['0', '1', '2', '3', '4']) assert.ok(await f.page.locator(`[data-heat="${level}"]`).count() > 0, 'missing level ' + level);
    assert.equal(await f.page.locator('[data-heatmap-table] tbody tr').count(), 73);
  } finally { await f.close(); }
});

await check('single failed widget: streak fails alone; others still render; retry recovers', async () => {
  let calls = 0;
  const f = await fixture({regions: {progressStreak: async () => (++calls === 1 ? {status: 503} : {streak: 9})}});
  try {
    await open(f);
    assert.equal(await f.page.locator('[data-region-failure="progress-streak"]').count(), 1);
    assert.equal(await f.page.locator('[data-progress-module="reading"]').count(), 1);
    assert.equal(await f.page.locator('[data-trend="reading"]').count(), 1);
    assert.equal(await f.page.locator('[data-attempt-band-panel]').count(), 2);
    await f.page.locator('[data-region-retry="progress-streak"]').click();
    await until(async () => (await f.page.locator('[data-region-failure="progress-streak"]').count()) === 0, 'streak notice remains');
    assert.match(await f.page.locator('[data-progress-stats]').textContent(), /9/);
    assert.equal(calls, 2);
    noErrors(f);
  } finally { await f.close(); }
});

await check('partial summary: an unavailable section is a dash, the other sections render', async () => {
  const f = await fixture({regions: {progressSummary: {...summaryFull, reading: null, unavailableRegions: ['progress-reading']}}});
  try {
    await open(f);
    assert.equal(await attr(f, '[data-progress-module="reading"]', 'data-progress-attempts'), 'unavailable');
    assert.equal(await f.page.locator('[data-region-failure="progress-reading"]').count(), 1);
    assert.equal(await attr(f, '[data-progress-module="listening"]', 'data-progress-attempts'), '3');
  } finally { await f.close(); }
});

await check('all requests failing: four independent notices, no fabricated numbers', async () => {
  const f = await fixture({regions: {progressSummary: {status: 503}, progressStreak: {status: 503}, progressTrends: {status: 503}}});
  try {
    await open(f);
    assert.equal(await f.page.locator('[data-region-failure]').count(), 4);
    assert.equal(await f.page.locator('[data-progress-module]').count(), 0);
    assert.equal(await f.page.locator('[data-trend]').count(), 0);
    const stats = await f.page.locator('[data-progress-stats]').textContent();
    assert.doesNotMatch(stats, /\d/);
    assert.equal(await f.page.locator('[data-region-failure] [data-region-retry]').count(), 4);
    noErrors(f);
  } finally { await f.close(); }
});

await check('loading placeholders announce status and clear when data arrives', async () => {
  const f = await fixture({regions: {progressSummary: async () => { await new Promise(r => setTimeout(r, 900)); return summaryFull; }}});
  try {
    await f.page.goto(base + '/app/progress');
    await f.page.locator('[role="status"][aria-busy="true"]').first().waitFor();
    await until(async () => (await f.page.locator('[data-progress-module]').count()) === 4, 'summary never rendered');
    assert.equal(await f.page.locator('[aria-busy="true"][role="status"]').count(), 0);
  } finally { await f.close(); }
});

await check('stale response from a navigated-away mount never paints into the new page', async () => {
  let calls = 0, releaseStale;
  const staleResponse = new Promise(resolve=>{releaseStale=resolve;});
  const f = await fixture({regions: {progressSummary: async () => {
    if(++calls===1){await staleResponse;return {...summaryFull,vocabulary:{...summaryFull.vocabulary,total:999}};}
    return {...summaryFull,vocabulary:{...summaryFull.vocabulary,total:7}};
  }}});
  try {
    await f.page.goto(base + '/app/progress');
    await f.page.locator('[data-route-usable="progress"]').waitFor();
    await until(()=>calls===1,'the original projection request did not start');
    await f.page.locator('[data-progress-reports-link]').click();
    await f.page.locator('[data-reports-native]').waitFor();
    assert.equal(new URL(f.page.url()).pathname,'/app/reports');
    assert.equal(await f.page.locator('[data-route-usable="progress"]').count(),0);
    await f.page.goBack();
    await until(()=>calls===2,'return did not issue a fresh projection');
    await until(async () => (await f.page.locator('[data-progress-stats] .font-display').nth(2).textContent())==='7','back did not repaint fresh progress');
    // Release the original network response only after the new route has
    // rendered the new value; fixed delays are racy on slow browsers.
    releaseStale();
    await f.page.waitForTimeout(1800);
    assert.doesNotMatch(await f.page.locator('[data-progress-stats]').textContent(), /999/);
    assert.equal(await f.page.locator('[data-progress-stats] .font-display').nth(2).textContent(), '7');
    noErrors(f);
  } finally { releaseStale(); await f.close(); }
});

await check('reload re-requests every region and repaints from scratch', async () => {
  const f = await fixture();
  try {
    await open(f);
    const before = f.state.views.length;
    await f.page.reload();
    await f.page.locator('[data-route-usable="progress"]').waitFor();
    await until(async () => (await f.page.locator('[data-progress-module]').count()) === 4, 'reload did not repaint');
    assert.ok(f.state.views.length >= before + 3);
    assert.equal(await f.page.locator('[data-progress-module]').count(), 4);
  } finally { await f.close(); }
});

await check('EN and UZ labels come from the dictionary (heading, Reports, module labels)', async () => {
  for (const locale of ['en', 'uz']) {
    const d = locale === 'en' ? en : uz;
    const f = await fixture({locale});
    try {
      await open(f);
      assert.equal(await text(f, 'h1'), d.nav.progress);
      assert.equal(await text(f, '[data-progress-reports-link]'), d.reporter.openFromProgress);
      assert.equal(await text(f, '[data-progress-module="reading"] p'), d.nav.reading);
    } finally { await f.close(); }
  }
});

await check('dark theme changes the surface and keeps every region visible without overflow', async () => {
  const day = await fixture({theme: 'day'});
  let dayBg;
  try { await open(day); dayBg = await day.page.evaluate(() => getComputedStyle(document.body).backgroundColor); } finally { await day.close(); }
  const f = await fixture({theme: 'night'});
  try {
    await open(f);
    const nightBg = await f.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.notEqual(nightBg, dayBg, 'night theme did not change the surface');
    await noOverflow(f);
    assert.equal(await f.page.locator('[data-attempt-band-panel]').first().isVisible(), true);
    assert.equal(await f.page.locator('[data-progress-heatmap]').isVisible(), true);
    noErrors(f);
  } finally { await f.close(); }
});

for (const width of [320, 390, 768, 1440]) {
  await check(`responsive: no horizontal overflow at ${width}px with full data`, async () => {
    const f = await fixture({width});
    try {
      await open(f);
      await noOverflow(f);
      assert.equal(await f.page.locator('[data-progress-heatmap]').isVisible(), true);
    } finally { await f.close(); }
  });
}

await check('keyboard: Reports and module links are reachable, tables have captions, details toggles work', async () => {
  const f = await fixture();
  try {
    await open(f);
    await f.page.locator('[data-progress-reports-link]').focus();
    assert.equal(await f.page.evaluate(() => document.activeElement?.getAttribute('data-progress-reports-link')), '');
    await f.page.keyboard.press('Tab');
    assert.notEqual(await f.page.evaluate(() => document.activeElement?.getAttribute('data-progress-reports-link')), '');
    await f.page.locator('[data-progress-module="reading"]').focus();
    assert.equal(await f.page.evaluate(() => document.activeElement?.getAttribute('data-progress-module')), 'reading');
    await f.page.keyboard.press('Enter');
    await until(async () => new URL(f.page.url()).pathname.startsWith('/app/reading'), 'module link did not navigate by keyboard');
    await f.page.goBack();
    await until(async () => new URL(f.page.url()).pathname === '/app/progress', 'no back from module link');
    // Back navigation also commits a route, and the router focuses the page heading on commit; wait for it.
    await until(async () => f.page.evaluate(() => document.activeElement?.tagName === 'H1'), 'back did not settle on heading focus');
    const details = f.page.locator('[data-trend="reading"] details summary').first();
    await details.focus();
    await f.page.keyboard.press('Enter');
    assert.equal(await f.page.locator('[data-trend="reading"] details').first().getAttribute('open'), '');
    assert.ok(await f.page.locator('[data-trend-table] caption').count() >= 4);
    assert.ok(await f.page.locator('[data-retention-trend-table] caption').count() === 1);
  } finally { await f.close(); }
});

await check('back and forward restore the progress page after navigating away', async () => {
  const f = await fixture();
  try {
    await open(f);
    await f.page.locator('[data-progress-reports-link]').click();
    await until(async () => new URL(f.page.url()).pathname === '/app/reports', 'no reports navigation');
    await f.page.goBack();
    await until(async () => new URL(f.page.url()).pathname === '/app/progress', 'no back to progress');
    await f.page.locator('[data-progress-module]').first().waitFor();
    await f.page.goForward();
    await until(async () => new URL(f.page.url()).pathname === '/app/reports', 'no forward');
  } finally { await f.close(); }
});

await check('UZ attempt panel labels follow the locale', async () => {
  const f = await fixture({locale: 'uz'});
  try {
    await open(f);
    const reading = f.page.locator('[data-attempt-band-panel="reading"]');
    assert.match(await reading.locator('h3').textContent(), new RegExp(uz.nav.reading));
    assert.match(await reading.textContent(), /O‘rtacha band/);
    assert.match(await attr(f, '[data-progress-attempt-bands] svg', 'aria-label'), /Haftalik o‘rtacha band/);
  } finally { await f.close(); }
});

const fails = results.filter(r => r.status === 'FAIL').length;
await browser.close();
console.log(`V54 browser: ${results.length - fails} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
