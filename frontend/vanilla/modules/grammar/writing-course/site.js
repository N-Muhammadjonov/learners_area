import {mountWritingCourse} from './runtime.js';

const assetCache = new Map();

function asset(name) {
  if (assetCache.has(name)) return assetCache.get(name);
  const request = fetch('/modules/grammar/writing-course/' + name, {
    credentials:'same-origin', headers:{Accept:'application/json'},
  }).then(response => {
    if (!response.ok) throw Error('Writing course asset ' + response.status);
    return response.json();
  }).catch(error => {
    assetCache.delete(name);
    throw error;
  });
  assetCache.set(name,request);
  return request;
}

export const warmWritingCourseIndex = () => asset('index.json');

export function resolveWritingTopic(index, id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('wc-')) {
    const topic = id.slice(3);
    return index.topics.includes(topic) ? topic : null;
  }
  return Object.hasOwn(index.aliases,id) ? index.aliases[id]
    : Object.hasOwn(index.chapters,id) ? index.chapters[id] : null;
}

const topicHref = id => '/app/grammar/practice?book=wc-' + encodeURIComponent(id) + '&track=writing';
const practiceResources = new Set(['ideas','editing','maps','review']);

export function writingPracticeHref(view = '#lab') {
  const [,id,stage] = view.split('/');
  return '/app/grammar/practice?book=wp-' + encodeURIComponent(id || 'practice') + '&track=writing' +
    (stage ? '&stage=' + encodeURIComponent(stage) : '');
}

export function resolveWritingPractice(labs, book, stage) {
  if (book === 'wp-practice') return '#lab';
  if (!book?.startsWith('wp-')) return null;
  const id = book.slice(3);
  if (practiceResources.has(id)) return '#lab/' + id;
  if (!labs.some(item=>item.id === id)) return null;
  return '#lab/' + id + (/^[1-4]$/.test(stage ?? '') ? '/' + stage : '');
}

export async function loadWritingCourse() {
  const files = ['A','GT','E','G','L'];
  const [index,references,practice,...groups] = await Promise.all([
    warmWritingCourseIndex(), asset('references.json'), asset('practice.json'),
    ...files.map(group=>asset(group + '.json')),
  ]);
  const lessons = groups.flat();
  if (lessons.length !== index.topics.length || lessons.some((lesson,i)=>lesson.id!==index.topics[i])) {
    throw Error('Incomplete Writing course');
  }
  return {index, data:{...references, ...practice, lessons}};
}

export async function mountSiteWritingCourse(context, target, id, verifyPlan) {
  const {index,data} = await loadWritingCourse();
  if (context.signal.aborted) return;
  const lessonId = id ? resolveWritingTopic(index,id) : null;
  const practiceView = resolveWritingPractice(data.labs,id,context.url.searchParams.get('stage'));
  if (id && !lessonId && !practiceView) return false;
  const shadow = target.shadowRoot || target.attachShadow({mode:'open'});
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/modules/grammar/writing-course/course.css';
  shadow.replaceChildren(css);
  const site = document.documentElement;
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const refreshTheme = () => {
    target.dataset.theme = (site.dataset.theme === 'night' || site.dataset.theme === 'dark' ||
      (!site.dataset.theme && systemTheme.matches)) ? 'night' : 'day';
  };
  refreshTheme();
  const observer = new MutationObserver(refreshTheme);
  observer.observe(site,{attributes:true,attributeFilter:['data-theme']});
  context.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  systemTheme.addEventListener('change',refreshTheme,{signal:context.signal});
  const fromPlan = context.url.searchParams.get('from') === 'plan';
  const user = encodeURIComponent(context.session?.user?.id || 'anonymous');
  mountWritingCourse(shadow,data,{
    lessonId, practiceView, initialStage:fromPlan ? 0 : null,
    storageKey:'la:grammar:writing-course:' + index.edition + ':' + user,
    signal:context.signal, hrefForTopic:topicHref,
    openTopic:topic=>void context.navigate(topicHref(topic)),
    openCatalog:()=>void context.navigate('/app/grammar?tab=writing'),
    hrefForPractice:writingPracticeHref,
    openPractice:view=>void context.navigate(writingPracticeHref(view)),
    verifyPlan:fromPlan && lessonId ? verifyPlan : undefined,
  });
  return true;
}
