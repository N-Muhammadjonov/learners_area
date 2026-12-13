import {h} from '../../../js/native.js';
import {BackLink} from '../../shared/presentation.js';
import {masteryIndex} from './index.js';
import {mountMasteryRuntime} from './runtime.js';

const storageKey = ctx => 'la:grammar:mastery:v62:' + (ctx.session?.user?.id || 'anonymous');
const cache = new Map();
/** Read the learner's prior blocks once per screen. Never cache answers or grades. */
export async function loadMasteryHistory(ctx) {
  const id = ctx.session?.user?.id;
  if (!id || ctx.signal.aborted) return {};
  try {
    const response = await fetch('/api/coins/grammar-book/progress', {
      credentials:'same-origin', cache:'no-store', signal:ctx.signal,
    });
    if (!response.ok) return {};
    const data = await response.json();
    if (ctx.signal.aborted || id !== ctx.session?.user?.id || data?.userId !== id) return {};
    const history = {};
    for (const [unit, mask] of Object.entries(data.blocks ?? {})) {
      // The two manual blocks are local. Never restore recording flags from evidence.
      if (/^GM-T[0-9]{3}$/.test(unit) && Number.isInteger(mask) && mask > 0 && mask < 1024)
        history[unit] = mask;
    }
    return history;
  } catch {
    // Offline drafts and the user's current selection remain usable.
    return {};
  }
}
export function masteryProgress(ctx) {
  try {
    const units = JSON.parse(localStorage.getItem(storageKey(ctx)) || '{}').units || {};
    return Object.fromEntries(Object.entries(units).map(([id, blocks]) => {
      const stages = {};
      for (const [key, block] of Object.entries(blocks)) {
        if (!block.done) continue;
        const [stage, index] = key.split(':');
        (stages[stage] ??= {})[index] = (block.status || []).filter(status => status === 'correct').length;
      }
      return [id, stages];
    }));
  } catch { return {}; }
}
function loadPart(file) {
  if (cache.has(file)) return cache.get(file);
  const pending = fetch('/modules/grammar/mastery-v62/' + file, {credentials:'same-origin',cache:'force-cache'})
    .then(response => { if (!response.ok) throw Error('Grammar content request failed'); return response.json(); })
    .catch(error => { cache.delete(file); throw error; });
  cache.set(file, pending);
  return pending;
}
export async function mountMasteryDetail(ctx, host, id) {
  const meta = masteryIndex.find(row => row.id === id);
  if (!meta || ctx.signal.aborted) return;
  const status = h('p',{role:'status',class:'grammar-book-count'},'Mashqlar yuklanmoqda…');
  const retry = h('button',{type:'button',hidden:true,class:'btn-secondary'},'Qayta urinish');
  const exercise = h('div',{'data-grammar-book-exercise':id,class:'grammar-book-exercise-host'});
  host.replaceChildren(h('section',{class:'grammar-book-detail','data-grammar-book-detail':id,'data-route-usable':'grammar-book-detail'},
    BackLink({fallbackHref:'/app/grammar/lessons',label:'Back',className:'btn-ghost grammar-book-back','data-grammar-book-back':''}),status,retry,exercise));
  const load = async () => {
    if (ctx.signal.aborted) return;
    status.hidden=false;retry.hidden=true;status.textContent='Mashqlar yuklanmoqda…';
    try {
      const history=loadMasteryHistory(ctx);
      const rows=await loadPart(meta.file);
      if (ctx.signal.aborted) return;
      const row=rows.find(item=>item.unit.id===id);
      if(!row || row.topic.topic_id!==id) throw Error('Invalid Grammar topic');
      const shadow=exercise.shadowRoot || exercise.attachShadow({mode:'open'});
      const css=document.createElement('link');css.rel='stylesheet';css.href='/modules/grammar/mastery-v62/runtime.css';
      const mount=document.createElement('div');
      shadow.replaceChildren(css,mount);
      const requestedStage = ctx.url.searchParams.get('from') === 'plan' ? ctx.url.searchParams.get('stage') : null;
      const initialStage = requestedStage !== null && /^[0-2]$/.test(requestedStage) ? Number(requestedStage) : null;
      const reconcile=mountMasteryRuntime(mount,{topics:[row.topic],units:[row.unit],levels:['Pre-A1','A1','A2','B1','B2','C1','C2']},row.image?{[row.topic.visual.id]:row.image}:{},storageKey(ctx),ctx.signal,id,initialStage);
      // The network must not delay the first paint or replace a live input.
      void history.then(records=>{
        if (!ctx.signal.aborted && mount.parentNode===shadow) reconcile(records[id] || 0);
      });
      status.hidden=true;
    } catch (error) {
      if(ctx.signal.aborted)return;
      status.textContent='Mashqlarni yuklashda xato.';retry.hidden=false;
      console.error('Grammar Mastery load failed',error);
    }
  };
  retry.addEventListener('click',()=>void load(),{signal:ctx.signal});
  await load();
}
