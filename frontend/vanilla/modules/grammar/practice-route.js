/** Route existing Grammar book lessons into a standalone focus view.
 * The original ShadowRoot book HTML and scoring engine remain unchanged.
 */
const ROOT = '/app/grammar/practice';
const BOOK_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const TRACKS = new Set(['speaking', 'writing']);
const CONVERSATION_BOOKS = new Set(['c1-3', 'c2-4']);

export const isConversationBook = book => CONVERSATION_BOOKS.has(book);

export function grammarPracticeHref(href, {fromPlan = false, taskKind} = {}) {
  if (typeof href !== 'string' || !href.startsWith('/app/grammar')) return href;
  const url = new URL(href, 'https://learners-area.invalid');
  const isLegacy = url.pathname === '/app/grammar/lessons';
  const track = url.pathname === '/app/grammar' ? url.searchParams.get('tab') : null;
  const isSkill = TRACKS.has(track);
  const book = url.searchParams.get('book');
  if ((!isLegacy && !isSkill) || !BOOK_ID.test(book ?? '')) return href;
  const target = new URL(ROOT, 'https://learners-area.invalid');
  target.searchParams.set('book', book);
  if (isLegacy && isConversationBook(book)) target.searchParams.set('track', 'speaking');
  else if (isSkill) target.searchParams.set('track', track);
  if (fromPlan) {
    target.searchParams.set('from', 'plan');
    if (taskKind === 'writing' && track === 'writing') target.searchParams.set('kind', 'writing');
  }
  const stage = url.searchParams.get('stage');
  if (fromPlan && /^GM-T\d{3}$/.test(book) && /^[0-2]$/.test(stage ?? '')) target.searchParams.set('stage', stage);
  return target.pathname + target.search;
}

export function isValidPracticeBook(book) {
  return typeof book === 'string' && BOOK_ID.test(book);
}

export function isValidPracticeTrack(track) {
  return track === null || TRACKS.has(track);
}
