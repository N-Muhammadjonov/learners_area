import {h} from '../../js/native.js';
import {bandAxis} from '../shared/band-axis.js';
import {failureNode} from './shared.js';
import {completedMocks} from './weekly.js';

const SKILLS = ['reading', 'listening'];
const SERIES = [...SKILLS, 'mock'];
const SERIES_STYLE = {reading:['rgb(var(--gold))','●'],listening:['var(--la-listening,#087c83)','■'],mock:['var(--la-speaking,#7551ca)','◆']};
const LABELS = {
  en: {
    completed: 'First attempts scored', accuracy: 'Average accuracy', average: 'Average band',
    latest: 'Latest band', best: 'Best band', change: 'First → latest', noAttempts: 'No scored attempts yet.',
    fullTests: 'Each passage or test counts once. Band estimates use 40-question tests.',
    scale: 'Band scale', trend: 'Weekly average band', table: 'Show weekly averages as a table', mock: 'Full mock average', details:'Reading and Listening results',
    noBands: 'Weekly band averages appear after a scored 40-question test.',
    practice: 'General Reading practice', checked: 'Checked passages', week: 'Week starting',
  },
  uz: {
    completed: 'Baholangan birinchi urinishlar', accuracy: 'O‘rtacha foiz', average: 'O‘rtacha band',
    latest: 'So‘nggi band', best: 'Eng yaxshi band', change: 'Birinchi → so‘nggi', noAttempts: 'Hali baholangan urinish yo‘q.',
    fullTests: 'Har bir matn yoki test bir marta hisoblanadi. Band 40 savollik testlardan olinadi.',
    scale: 'Band shkalasi', trend: 'Haftalik o‘rtacha band', table: 'Haftalik o‘rtachalarni jadvalda ko‘rish', mock:'To‘liq mock o‘rtachasi', details:'Reading va Listening natijalari',
    noBands: 'Haftalik o‘rtacha band 40 savollik test baholangach ko‘rinadi.',
    practice: 'General Reading mashqlari', checked: 'Tekshirilgan matnlar', week: 'Hafta boshi',
  },
};

// Complete full mocks add additional evidence, not a second axis. The chart compares
// weekly means; exact per-attempt scores remain in mock history.
function mockWeeks(attempts) {
  const weeks = new Map();
  for (const item of completedMocks(attempts, Infinity)) {
    const day = new Date(Date.parse(item.finishedAt) + 5 * 3600000);
    day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
    const key = day.toISOString().slice(0, 10);
    const bucket = weeks.get(key) ?? [];
    bucket.push(item.estimatedBand);
    weeks.set(key, bucket);
  }
  return new Map([...weeks].map(([key, values]) => [key, Math.round(values.reduce((a,b)=>a+b,0)/values.length*100)/100]));
}
export function weeklyBandAxisWeeks(keys) {
  const dates=keys.map(key=>Date.parse(key)).filter(Number.isFinite);
  if (!dates.length) return [];
  const latest=Math.max(...dates);
  // Preserve the actual time intervals even if both skill queries were empty
  // and only some weeks contain full mocks.
  return Array.from({length:8},(_,index)=>new Date(latest-(7-index)*7*86400000).toISOString().slice(0,10));
}
function bandChart(bands, names, labels, format, mockAttempts) {
  const series = Object.fromEntries(SKILLS.map(skill =>
    [skill, new Map((bands[skill]?.weeklyBand ?? []).map(point => [point.weekStart, point.value]))]));
  const skills = mockAttempts === undefined ? SKILLS : SERIES;
  if (mockAttempts !== undefined) series.mock = mockWeeks(mockAttempts);
  const weeks = weeklyBandAxisWeeks(skills.flatMap(skill => [...series[skill].keys()]));
  const formatDate = day => day.slice(5).replace('-', '/');
  const axis = bandAxis([], {top: 25, bottom: 200});
  const x = index => weeks.length < 2 ? 330 : 55 + index * 550 / (weeks.length - 1);
  const hasPoints = skills.some(skill => weeks.some(week => series[skill].get(week) != null));
  return [
    h('div',{class:'flex flex-wrap text-xs',style:{gap:'6px 14px'},'data-band-legend':''},skills.map(skill=>
      h('span',{},h('span',{style:{color:SERIES_STYLE[skill][0]},'aria-hidden':'true'},SERIES_STYLE[skill][1]),' ',names[skill]))),
    h('svg', {viewBox: '0 0 660 246', class: 'block w-full max-w-4xl mx-auto', role: 'img',
      'aria-label': labels.trend + ' · 4.0–9.0', 'data-band-scale': '4.0-9.0'},
      axis.ticks.map(value => h('g', {'data-band-tick': value.toFixed(1)},
        h('line', {x1: 55, x2: 605, y1: axis.y(value), y2: axis.y(value), stroke: 'currentColor',
          strokeWidth: 1.25, opacity: '.45', 'data-band-gridline': value.toFixed(1)}),
        h('text', {x: 8, y: axis.y(value) + 6, fill: 'currentColor', fontSize: 25}, format(value)))),
      hasPoints ? weeks.map((week, index) => h('text', {x: x(index), y: 242, textAnchor: 'middle',
        fill: 'currentColor', fontSize: 21}, formatDate(week))) : null,
      skills.map(skill => {
        const gold = skill === 'reading';
        const color = SERIES_STYLE[skill][0];
        const points = weeks.flatMap((week, index) => {
          const value = series[skill].get(week);
          return value == null ? [] : [{week, value, x: x(index), y: axis.y(value)}];
        });
        return h('g', {'data-weekly-band-series': skill},
          points.length > 1 ? h('polyline', {points: points.map(p => `${p.x},${p.y}`).join(' '),
            fill: 'none', stroke: color, strokeWidth: 3, strokeDasharray: gold ? null : skill === 'mock' ? '3 5' : '8 5'}) : null,
          points.map(p => h('g', {'data-weekly-band-point': p.value},
            h('title', {}, `${names[skill]} · ${p.week} · ${format(p.value)}${axis.below(p.value) ? ' · ↓' : ''}`),
            gold ? h('circle', {cx: p.x, cy: p.y, r: 5, fill: color})
              : skill === 'mock' ? h('rect', {x: p.x - 4, y: p.y - 4, width: 8, height: 8, fill: color, transform: `rotate(45 ${p.x} ${p.y})`})
                : h('rect', {x: p.x - 4, y: p.y - 4, width: 8, height: 8, fill: color}),
            axis.below(p.value) ? h('path',{d:`M${p.x-4},${p.y+9} l4,5 4,-5`,fill:'none',
              stroke:color,strokeWidth:2,'data-band-below-scale':'true','aria-hidden':'true'}) : null)));
      })),
    hasPoints ? h('details', {},
      h('summary', {class: 'meta-text cursor-pointer'}, labels.table),
      h('table', {class: 'mt-2 w-full text-left text-sm', 'data-attempt-band-table': ''},
        h('caption', {class: 'sr-only'}, labels.trend),
        h('thead', {}, h('tr', {}, h('th', {scope: 'col'}, labels.week),
          skills.map(skill => h('th', {scope: 'col'}, names[skill])))),
        h('tbody', {}, weeks.map(week => h('tr', {},
          h('th', {scope: 'row', class: 'font-normal'}, week),
          skills.map(skill => h('td', {}, format(series[skill].get(week) ?? null))))))))
      : h('p', {class: 'meta-text'}, labels.noBands),
  ];
}

export function attemptBandChart(bands, dict, locale, mockAttempts=[]) {
  const labels = LABELS[locale] ?? LABELS.en;
  const names = {reading: dict.nav.reading, listening: dict.nav.listening, mock: labels.mock};
  const number = new Intl.NumberFormat(locale, {minimumFractionDigits:1, maximumFractionDigits:2});
  return h('section', {class:'card practice-score', 'data-progress-attempt-bands':''},
    h('header',{}, h('h2',{}, labels.trend), h('small',{},'4.0–9.0')),
    bandChart(bands, names, labels, value => value === null ? '—' : number.format(value), mockAttempts));
}
export function attemptBandCards(bands, practice, dict, locale, refresh, {includeChart=true}={}) {
  const labels = LABELS[locale] ?? LABELS.en;
  const names = {reading: dict.nav.reading, listening: dict.nav.listening};
  const bandNumber = new Intl.NumberFormat(locale, {minimumFractionDigits: 1, maximumFractionDigits: 2});
  const deltaNumber = new Intl.NumberFormat(locale, {minimumFractionDigits: 1, maximumFractionDigits: 2, signDisplay: 'exceptZero'});
  const percent = new Intl.NumberFormat(locale, {style: 'percent', maximumFractionDigits: 1});
  const format = value => value === null ? '—' : bandNumber.format(value);
  const formatAccuracy = value => value === null ? '—' : percent.format(value / 100);
  const axis = bandAxis([]);
  return h('section', {class: 'card min-w-0 space-y-5 p-5', [includeChart?'data-progress-attempt-bands':'data-progress-attempt-band-details']: ''},
    h('h2', {class: 'font-display text-xl font-bold'}, includeChart ? [labels.trend, ' · ',
      h('span', {class: 'whitespace-nowrap'}, '4.0–9.0')] : labels.details),
    includeChart ? bandChart(bands, names, labels, format) : null,
    h('div', {class: 'grid gap-5 lg:grid-cols-2'}, SKILLS.map(skill => {
      const summary = bands[skill];
      const average = summary?.averageBand ?? null;
      const latest = summary?.recent.at(-1)?.band ?? null;
      const meterLabel = `${names[skill]} · ${labels.average} · ${labels.scale} 4.0–9.0`;
      return h('section', {class: 'min-w-0 space-y-3', 'data-attempt-band-panel': skill},
        h('h3', {class: 'font-display text-lg font-bold'},
          h('span', {class: skill === 'reading' ? 'text-gold' : null, 'aria-hidden': 'true'}, skill === 'reading' ? '● ' : '■ '),
          names[skill]),
        summary === null ? failureNode({region: `progress-${skill}-bands`, message: dict.errors.unknown, retry: dict.errorPage.retry, refresh}) : [
          h('dl', {class: 'grid grid-cols-2 gap-2 sm:grid-cols-3'}, [
            ['completed', labels.completed, String(summary.completed)],
            ['accuracy', labels.accuracy, formatAccuracy(summary.accuracy)],
            ['latest', labels.latest, format(latest)],
            ['best', labels.best, format(summary.bestBand)],
            ['change', labels.change, summary.bandCount < 2 || summary.firstBand === null || latest === null ? '—'
              : deltaNumber.format(latest - summary.firstBand)],
          ].map(([key, label, value]) => h('div', {class: 'rounded-xl border border-ink-100 p-2'},
            h('dt', {class: 'text-xs font-semibold'}, label),
            h('dd', {class: 'text-xl font-bold', 'data-attempt-band-stat': key}, value)))),
          h('div', {class: 'text-sm'},
            labels.average, ' · ', h('strong', {'data-attempt-band-stat': 'average'}, format(average)),
            axis.below(average) ? h('span', {'aria-hidden': 'true'}, ' ↓') : null,
            h('progress', {class: 'mock-progress-track', value: Math.max(0, (average ?? axis.min) - axis.min),
              max: axis.max - axis.min, 'aria-label': meterLabel, 'aria-valuetext': average === null ? null : format(average),
              style: {accentColor: skill === 'reading' ? 'rgb(var(--gold))' : 'currentColor'},
              'aria-hidden': average === null ? true : null, 'data-band-scale': '4.0-9.0'})),
          h('p', {class: 'meta-text'}, summary.completed ? labels.fullTests : labels.noAttempts),
        ],
        skill === 'reading' && practice !== null ? h('div', {class: 'text-sm', 'data-general-reading-practice': ''},
          h('h4', {class: 'font-semibold'}, labels.practice),
          h('p', {class: 'meta-text'}, labels.checked, ' · ', practice.completed, ' · ',
            labels.accuracy, ' · ', formatAccuracy(practice.accuracy))) : null);
    })));
}
