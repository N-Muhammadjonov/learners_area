import {h} from '../../js/native.js';
import {paymentsNavigationVisible} from '../../js/adapters/frontend.js';
import {
  progressSummaryDTO, progressStreakDTO, progressTrendsDTO,
} from '../../js/adapters/progress-v54.js';
import {projection, loadingNode, failureNode} from './shared.js';
import {skillCards} from './skills.js';
import {trendCards} from './trends.js';
import {statCards, vocabularyCard, courseCard} from './summary.js';
import {attemptBandCards, attemptBandChart} from './attempt-bands.js';
import {practiceWeek, weekDelay} from './weekly.js';
import {mockAttemptHistory} from './mocks.js';
import {api} from '../../js/api-client.js';
import {anySignal} from '../../js/signals.js';
import {learnerJourney} from '../shared/learner-journey.js';
import {studentCalendar} from '../staff-final30/academy-attendance.js';

/** My Progress (`/app/progress`). Summary, streak and trends have independent regions.
 * Trends also supplies the Reading and Listening attempt cards. Each has its own loading, failure and retry state.
 * Responses that arrive after a newer request, a retry or unmount are ignored. */
export async function mount(context) {
  const {root, url, signal, dict, locale} = context;
  const uz = locale === 'uz';
  const route = url.pathname;
  const retry = dict.errorPage.retry;
  const pulse = () => h('div', {class: 'h-32 animate-pulse rounded-xl bg-ink-50', 'aria-hidden': 'true'});

  const curveHost = h('div', {'data-weekly-band-chart-host': ''},pulse());
  const weekHost = h('div', {'data-practice-week': ''},pulse());
  const bandsHost = h('div', {'data-progress-bands-host': ''});
  const modulesHost = h('div', {'data-progress-summary-host': ''});
  const mocksHost = h('div', {'data-progress-mocks-host': ''});
  const trendsHost = h('div', {'data-progress-trends-host': ''});
  const statsHost = h('div', {'data-progress-stats-host': ''});
  const vocabHost = h('div', {'data-progress-vocabulary-host': ''});
  const courseHost = h('div', {'data-progress-course-host': ''});
  const page = h('div', {class: 'mx-auto flex max-w-6xl flex-col gap-4', 'data-route-usable': 'progress'},
    h('div', {},
      h('h1', {class: 'font-display text-2xl text-ink-900'}, dict.nav.progress),
      h('p', {class: 'text-sm text-ink-500'}, dict.progress.subtitle),
      h('a', {class: 'mt-1 inline-block text-sm font-semibold text-ink-900 underline', href: '/app/reports', 'data-progress-reports-link': ''},
        dict.reporter.openFromProgress)),
    h('div',{class:'practice-overview'},curveHost,weekHost),
    bandsHost,
    h('div', {class: 'flex flex-col gap-4', 'data-progress-content': '', 'data-async-content': 'progress'},
      mocksHost, modulesHost, trendsHost, statsHost, vocabHost, courseHost));
  root.append(page);
  if(paymentsNavigationVisible(context.session)&&context.session.user.role==='student')page.firstElementChild.append(
    h('a',{href:'/app/payments',class:'btn-primary'},uz?'Mening to‘lovlarim':'My payments'));
  if(context.session?.user?.role==='student'){
    const calendar=studentCalendar(context);
    if(calendar)page.append(calendar);
    const journey=learnerJourney(context,'/api/academy/journey');
    if(journey)page.append(journey);
  }

  const state = {streak: {state: 'loading'}, summary: {state: 'loading'}};
  const renderStats = () => statsHost.replaceChildren(statCards(state, dict, () => refreshStreak()));

  const refreshSummary = projection({
    lifecycle:context, route, region: 'progressSummary', signal, parse: progressSummaryDTO,
    loading() {
      state.summary = {state: 'loading'};
      renderStats();
      modulesHost.replaceChildren(loadingNode(dict, 'progress-summary'));
      vocabHost.replaceChildren(pulse());
      courseHost.replaceChildren(pulse());
    },
    ready(summary) {
      state.summary = {state: 'ready', data: summary};
      modulesHost.replaceChildren(skillCards(summary, dict, () => refreshSummary(), {showAttemptAccuracy: false}));
      vocabHost.replaceChildren(vocabularyCard(summary.vocabulary, dict));
      courseHost.replaceChildren(courseCard(summary, dict, {showMocks: false}));
      renderStats();
    },
    failed(refresh) {
      state.summary = {state: 'error'};
      modulesHost.replaceChildren(failureNode({region: 'progress-summary', message: dict.errors.unknown, retry, refresh}));
      vocabHost.replaceChildren(vocabularyCard(null, dict));
      courseHost.replaceChildren(courseCard(null, dict, {showMocks: false}));
      renderStats();
    },
  });

  const refreshStreak = projection({
    lifecycle:context, route, region: 'progressStreak', signal, parse: progressStreakDTO,
    loading() { state.streak = {state: 'loading'}; renderStats(); },
    ready(streak) { state.streak = {state: 'ready', data: streak}; renderStats(); },
    failed() { state.streak = {state: 'error'}; renderStats(); },
  });

  let currentBands, currentMocks=[];
  const renderCurve = () => {
    if (currentBands !== undefined) curveHost.replaceChildren(attemptBandChart(currentBands, dict, locale, currentMocks));
  };
  const refreshTrends = projection({
    lifecycle:context, route, region: 'progressTrends', signal, parse: progressTrendsDTO,
    loading() {
      bandsHost.replaceChildren(loadingNode(dict, 'progress-attempt-bands'));
      trendsHost.replaceChildren(loadingNode(dict, 'progress-trends'));
    },
    ready(trends) {
      currentBands=trends.attemptBands;
      renderCurve();
      weekHost.replaceChildren(trends.weeklyPractice ? practiceWeek(trends.weeklyPractice,uz)
        : failureNode({region:'practice-week',message:dict.errors.unknown,retry,refresh:refreshTrends}));
      bandsHost.replaceChildren(attemptBandCards(trends.attemptBands, trends.generalReadingPractice, dict, locale, refreshTrends, {includeChart:false}));
      trendsHost.replaceChildren(trendCards(trends, dict));
    },
    failed(refresh) {
      currentBands=undefined;
      curveHost.replaceChildren();
      weekHost.replaceChildren();
      bandsHost.replaceChildren(failureNode({region: 'progress-attempt-bands', message: dict.errors.unknown, retry, refresh}));
      trendsHost.replaceChildren(failureNode({region: 'progress-trends', message: dict.errors.unknown, retry, refresh}));
    },
  });

  let mockGeneration=0, mockRequest;
  const refreshMocks=async ({background=false}={})=>{
    if(signal.aborted)return;
    const generation=++mockGeneration;
    mockRequest?.abort();mockRequest=new AbortController();
    const requestSignal=anySignal([signal,mockRequest.signal]);
    if(!background||!mocksHost.childElementCount)mocksHost.replaceChildren(loadingNode(dict,'progress-mocks'));
    try{
      const catalog=await api.request('/api/mocks/catalog',{signal:requestSignal,fresh:true});
      if(requestSignal.aborted||generation!==mockGeneration)return;
      if(catalog?.ok!==true||!Array.isArray(catalog.attempts))throw new Error('Invalid mock catalogue');
      currentMocks=catalog.attempts;renderCurve();
      mocksHost.replaceChildren(mockAttemptHistory(catalog.attempts,uz));
    }catch{
      if(requestSignal.aborted||generation!==mockGeneration)return;
      currentMocks=[];renderCurve();
      mocksHost.replaceChildren(failureNode({region:'progress-mocks',message:dict.errors.unknown,retry,refresh:refreshMocks}));
    }
  };
  let rollover;
  const schedule=()=>{
    clearTimeout(rollover);
    if(signal.aborted)return;
    rollover=setTimeout(()=>{void refreshTrends();schedule();},weekDelay());
    rollover.unref?.();
  };
  schedule();
  signal.addEventListener('abort',()=>clearTimeout(rollover),{once:true});
  context.onPause?.(()=>{clearTimeout(rollover);mockGeneration++;mockRequest?.abort();});
  context.onResume?.(()=>{schedule();void refreshTrends();for(const refresh of [refreshSummary,refreshStreak,refreshMocks])void refresh({background:true});});
  renderStats();
  void refreshSummary();
  void refreshStreak();
  void refreshTrends();
  void refreshMocks();
}
