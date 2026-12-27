import {actionLabel} from '../../js/components/action-label.js';
import {h} from '../../js/native.js';
import {rewardBadge} from '../shared/coin-reward.js';
import {viewData} from '../../js/adapters/frontend.js';
import {lessonsCatalogueDTO} from '../../js/adapters/listening-lessons-v10.js';
import {RegionFailureNotice} from '../shared/presentation.js';
import {mountBookCatalog} from './book.js';
import {grammarPracticeHref} from './practice-route.js';

/** Grammar lessons catalogue `/app/grammar/lessons?page=N` (the original GrammarLibraryResults). */
export function mount(context) {
  const {root, url, signal, dict} = context;
  const host = h('div', {'data-grammar-lessons-host': ''});
  root.append(host);
  const bookId = url.searchParams.get('book');
  if (bookId !== null) {
    const destination=grammarPracticeHref(url.pathname+url.search);
    if(destination!==url.pathname+url.search) void context.navigate(destination,{replace:true});
    else host.replaceChildren(h('p',{role:'alert'},
      context.locale==='en'?'Grammar lesson not found.':'Grammar darsi topilmadi.'));
    return;
  }
  const catalogHost = h('div');
  const legacyHost = h('div');
  const legacySection = h('section', {class: 'grammar-book-existing'},
    h('h2', {}, context.locale === 'en' ? 'Other grammar lessons' : 'Boshqa grammar darslari'),
    legacyHost);
  host.append(catalogHost, legacySection);
  mountBookCatalog(context, catalogHost);
  const page = Math.max(1, Math.min(10000, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1));
  let generation = 0;

  function loading() {
    return h('div', {
      role: 'status', 'aria-busy': 'true', 'aria-label': dict.common.loading,
      class: 'h-32 animate-pulse rounded-xl bg-ink-50', 'data-async-loading': 'grammar-lessons-library',
    });
  }

  function pageHref(n) {
    const params = new URLSearchParams(url.search);
    if (n === 1) params.delete('page');
    else params.set('page', String(n));
    return url.pathname + (params.size ? '?' + params : '') + url.hash;
  }

  function render(p) {
    const cards = p.library.rows.map(lesson => h('article', {class: 'card p-5', 'data-grammar-lesson': lesson.id},
      h('h2', {class: 'card-title'}, lesson.title),
      rewardBadge(context,'grammar'),
      lesson.summary ? h('p', {class: 'body-text'}, lesson.summary) : null,
      h('a', {class: 'btn-primary', href: `/app/grammar/lessons/${lesson.id}`}, actionLabel(dict.listening.hub.open,'forward'))));
    return h('div', {class: 'mx-auto flex max-w-5xl flex-col gap-5', 'data-route-usable': 'grammar-lessons'},
      h('div', {class: 'grid gap-4 sm:grid-cols-2'}, cards),
      page > 1 || p.library.hasMore ? h('nav', {class: 'flex flex-wrap gap-3', 'aria-label': context.locale === 'en' ? 'Grammar lesson pages' : 'Grammar darslari sahifalari'},
        page > 1 ? h('a', {class: 'btn-secondary', href: pageHref(page - 1), rel: 'prev'}, context.locale === 'en' ? 'Previous' : 'Oldingi') : null,
        p.library.hasMore ? h('a', {class: 'btn-secondary', href: pageHref(page + 1), rel: 'next'}, context.locale === 'en' ? 'Next' : 'Keyingi') : null) : null);
  }

  async function load() {
    const current = ++generation;
    legacyHost.replaceChildren(loading());
    try {
      const raw = await viewData(url.pathname + url.search, signal);
      if (signal.aborted || current !== generation) return;
      legacyHost.replaceChildren(render(lessonsCatalogueDTO(raw)));
    } catch {
      if (signal.aborted || current !== generation) return;
      legacyHost.replaceChildren(RegionFailureNotice({
        region: 'grammar-lessons', message: dict.common.error, retryLabel: dict.errorPage.retry, refresh: load,
      }));
    }
  }

  signal.addEventListener('abort', () => { generation++; host.replaceChildren(); }, {once: true});
  void load();
}
