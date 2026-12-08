import {h} from '../../js/native.js';
import {summarizeMocks} from './mock-summary.js';
import {bandAxis} from '../shared/band-axis.js';

/** Port of MockProgressOverview + MockBandPanel (non-dashboard). Presentation only: estimates are
 * server-stored; the summary is arithmetic over them. Trend is FULL mocks only. */
export function mockOverview(dto, uz, catalogueFailure) {
  const summary = summarizeMocks(dto.attempts, dto.tests.filter(t => t.skill === 'full').map(t => t.id));
  return h('div', {class: 'space-y-3', 'data-mock-overview': ''},
    dto.catalogueUnavailable ? catalogueFailure : null,
    bandPanel(summary, uz));
}

const show = n => (n === null ? '—' : n.toFixed(1));

function bandPanel(summary, uz) {
  const points = summary.points.slice(-12);
  const x = i => (points.length < 2 ? 330 : 45 + (i * 565) / (points.length - 1));
  const axis=bandAxis(points.map(p=>p.estimatedBand),{top:30,bottom:215}),y=axis.y;
  const tiles = [
    [uz ? 'Tugallangan urinishlar' : 'Completed attempts', String(summary.attempts)],
    [uz ? "So'nggi band" : 'Latest band', show(summary.latest)],
    [uz ? 'Eng yaxshi band' : 'Best band', show(summary.best)],
    [uz ? "O'rtacha band" : 'Average band', show(summary.average)],
    [uz ? "Birinchi → so'nggi" : 'First → latest',
      summary.change === null ? '—' : `${summary.change >= 0 ? '+' : ''}${show(summary.change)}`],
  ];
  return h('section', {
    class: 'card min-w-0 p-5 space-y-5',
    'data-mock-band-panel': '',
    'data-latest-band': summary.latest === null ? 'none' : summary.latest.toFixed(1),
    'data-completed-mocks': String(summary.completed),
    'data-total-mocks': String(summary.total),
  },
  h('h2', {class: 'font-display text-xl font-bold'}, `📈 ${uz ? 'Mock natijalari' : 'Overall mock band trend'}`),
  h('div', {class: 'grid grid-cols-2 gap-3 sm:grid-cols-5'}, tiles.map(([label, value]) =>
    h('div', {class: 'rounded-xl border border-ink-100 p-3'},
      h('p', {class: 'text-xs font-semibold'}, label),
      h('p', {class: 'text-2xl font-bold', 'data-mock-stat': label}, value)))),
  h('label', {class: 'block'},
    uz ? 'Katalogdagi tugallangan mocklar' : 'Completed catalogue mocks', ' · ',
    `${summary.completed} / ${summary.total}`,
    h('progress', {class: 'mock-progress-track', value: summary.completed, max: Math.max(1, summary.total)})),
  h('label', {class: 'block'},
    uz ? "Band shkalasi 4.0–9.0" : 'Band scale 4.0–9.0', ' · ', show(summary.latest),
    h('progress', {class: 'mock-progress-track', value: Math.max(0,(summary.latest ?? 4)-4), max: 5, 'aria-valuetext': show(summary.latest), 'data-band-scale':'4.0-9.0'})),
  h('svg', {
    viewBox: '0 0 660 265', class: 'w-full', role: 'img',
    'aria-label': uz ? 'Haqiqiy tugallangan full mock bandlari' : 'Completed full mock band estimates',
  },
  axis.ticks.map(n => h('g', {'data-band-tick':n.toFixed(1)},
    h('line', {x1: 45, x2: 610, y1: y(n), y2: y(n), stroke: 'currentColor', strokeWidth: 1.25, opacity: '.45', 'data-band-gridline': n.toFixed(1)}),
    h('text', {x: 10, y: y(n) + 4, fill: 'currentColor', fontSize: 12}, n.toFixed(1)))),
  points.length > 1 ? h('polyline', {
    points: points.map((a, i) => `${x(i)},${y(a.estimatedBand)}`).join(' '),
    fill: 'none', stroke: 'currentColor', strokeWidth: 3,
  }) : null,
  points.map((a, i) => h('g', {'data-mock-point': a.id},
    h('circle', {cx: x(i), cy: y(a.estimatedBand), r: 5, fill: 'rgb(var(--gold))', stroke: 'currentColor', strokeWidth: 2}),
    h('text', {x: x(i), y: y(a.estimatedBand) - 12, textAnchor: 'middle', fill: 'currentColor', fontSize: 13}, (axis.below(a.estimatedBand)?'↓ ':'')+show(a.estimatedBand)),
    h('text', {x: x(i), y: 245, textAnchor: 'middle', fill: 'currentColor', fontSize: 10},
      a.finishedAt.toLocaleDateString(uz ? 'uz-UZ' : 'en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'})))),
  ),
  !points.length ? h('p', {}, uz ? "Hali baholangan full mock natijasi yo'q." : 'No graded full mock results yet.') : null,
  points.length ? h('details', {},
    h('summary', {}, uz ? "Jadvalni ko'rsatish" : 'Show as table'),
    h('div', {class: 'overflow-x-auto'},
      h('table', {class: 'w-full text-sm', 'data-mock-table': ''},
        h('caption', {class: 'sr-only'}, uz ? 'Mock natijalari' : 'Mock results'),
        h('thead', {}, h('tr', {},
          h('th', {scope: 'col'}, 'Mock'),
          h('th', {scope: 'col'}, uz ? 'Sana' : 'Date'),
          h('th', {scope: 'col'}, 'Band'))),
        h('tbody', {}, points.map(a => h('tr', {},
          h('td', {}, a.title ?? 'Mock'),
          h('td', {}, a.finishedAt.toISOString().slice(0, 10)),
          h('td', {}, show(a.estimatedBand)))))))) : null);
}


/** Display authenticated mock section scores, independently of practice and overall IELTS estimates. */
export function mockAttemptHistory(attempts,uz){
  const scored=attempts.filter(a=>a?.id&&['listening','reading','writing','speaking'].some(skill=>{
    const s=a.sections?.[skill];return s?.band!=null&&Number.isFinite(s.band)&&s.band>=0&&s.band<=9;
  }));
  return h('section',{class:'card min-w-0 p-5 space-y-3','data-progress-mock-results':''},
    h('h2',{class:'font-display text-xl font-bold'},uz?'Mock natijalari':'Mock results'),
    h('p',{class:'text-sm text-ink-500'},uz?'Mock bo‘limlarining saqlangan ballari.':'Saved scores from mock exam sections.'),
    scored.length?scored.map(a=>{
      const skills=['listening','reading','writing','speaking'].filter(skill=>a.sections?.[skill]);
      const full=a.kind==='full'&&skills.length===4;
      return h('article',{class:'rounded-xl border border-ink-100 p-3 space-y-2','data-progress-mock-attempt':a.id},
        h('div',{class:'flex flex-wrap items-center justify-between gap-2'},
          h('h3',{class:'font-semibold'},a.title||'Mock'),
          h('a',{class:'text-sm font-semibold underline',href:'/app/mocks?attempt='+encodeURIComponent(a.id)+(a.status==='in_progress'?'':'&results=1')},a.status==='in_progress'?(uz?'Davom etish':'Continue'):(uz?'Natijalarni ko‘rish':'View results'))),
        h('div',{class:'grid grid-cols-2 gap-2 sm:grid-cols-4'},skills.map(skill=>{
          const s=a.sections[skill],valid=Number.isFinite(s.band)&&s.band>=0&&s.band<=9;
          return h('div',{class:'rounded-lg bg-paper-sunken p-2','data-progress-mock-skill':skill},
            h('p',{class:'text-sm capitalize'},skill),
            h('p',{class:'text-lg font-bold','data-progress-mock-band':skill},valid?s.band.toFixed(1):'—'),
            Number.isInteger(s.rawScore)&&Number.isInteger(s.scoreMax)&&s.scoreMax>0?h('p',{class:'text-xs text-ink-500'},s.rawScore+' / '+s.scoreMax):null);
        })),
        full&&Number.isFinite(a.estimatedBand)?h('p',{class:'text-sm','data-progress-mock-overall':''},'Overall '+a.estimatedBand.toFixed(1)):null,
        !full?h('p',{class:'text-xs text-ink-500'},uz?'Umumiy IELTS band hisoblanmaydi.':'No overall IELTS band is calculated.'):null);
    }):h('p',{class:'text-sm text-ink-500'},uz?'Hali baholangan mock natijalari yo‘q.':'No graded mock results yet.'));
}
