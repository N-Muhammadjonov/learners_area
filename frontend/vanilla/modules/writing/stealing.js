import {sourceStudy} from './source-study.js';
import {patternVocabulary,personalPatternForm} from './pattern-vocabulary.js';
import {stealingCopy} from './stealing-copy.js';
import {savePattern,patternPractice} from './pattern-actions.js';
import {el,button,card,navBack,link,viewRegion,post,safeArray,uuid,missing,fill,words,errMessage,replaceChildren} from './shared.js';

// Original: WritingLanguageStealingTab, StealingFlow and PatternPractice. All grading remains on the server.
const STEPS=['compose','study','recall','rewrite'];
const phaseFor=step=>[1,1,1,2,2,3,4][step-1];
const minimum={brainstorm:8,draft:40,compare:12,rewrite:40};
const PATTERN_LIMIT=70;
const collectionLabels=ctx=>ctx.locale==='uz'?{estimated:'Taxminiy band',method:'Language Stealing usuli',prompt:'Task 2 savoli',promptSource:'Savol manbasi',feedback:'Examiner uslubidagi izoh (taxminiy)'}:{estimated:'Estimated band',method:'Language-stealing method',prompt:'Task 2 prompt',promptSource:'Prompt source',feedback:'Examiner-style feedback (estimated)'};
const bandLabel=(ctx,s)=>typeof s.targetBand==='number'?`${s.estimatedBand?collectionLabels(ctx).estimated:'Band'} ${s.targetBand}`:'';
const pill=(ctx,href,title,active)=>{const a=el('a',{href,class:`inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${active?'border-signal-500 bg-signal-50 font-semibold':'border-ink-100'}`, 'aria-current':active?'true':null},title);a.addEventListener('click',e=>{if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();void ctx.navigate(href,{replace:true,scroll:false});},{signal:ctx.signal});return a;};
export function mountTab(ctx,root){const host=el('section',{class:'flex flex-col gap-6','data-writing-language-stealing':''});root.append(host);
 viewRegion(ctx,host,'writing-language-stealing',data=>{const t=ctx.dict.writingWorkspace.stealing,lib=data.library??data.lib??{},sources=safeArray(data.sources),sessions=safeArray(data.sessions),fns=ctx.dict.writingWorkspace.topicVocab.fns,query=ctx.url.searchParams;
  const selected=Object.fromEntries(['task','fn','topic','band','bank'].map(k=>[k,query.get(k)]));
  const href=(patch={})=>{const q=new URLSearchParams({tab:'language-stealing'});for(const[k,v]of Object.entries({...selected,...patch}))if(v)q.set(k,v);return `/app/writing?${q}`;};
  const row=(name,key,values)=>el('div',{class:'flex flex-wrap items-center gap-2'},el('span',{class:'w-24 text-sm font-semibold'},name),values.map(([value,title])=>pill(ctx,href({[key]:value,cursor:null}),title,selected[key]===(value??null))));
  const start=(s)=>{const status=el('p',{role:'alert',class:'writing-error'}),b=button(t.start,async()=>{b.disabled=true;status.textContent='';try{const res=await post(ctx,'/api/writing/stealing/sessions',{modelTextId:s.id});const id=res.id??res.session?.id;if(!uuid(id))throw Error('Invalid session');void ctx.navigate(`/app/writing/language-stealing/${id}`);}catch{status.textContent=t.error;b.disabled=false;}},{signal:ctx.signal});return el('div',{},b,status);};
  replaceChildren(host,el('header',{},el('p',{class:'text-xs font-semibold uppercase tracking-[0.14em] text-signal-600 dark:text-signal-400'},t.eyebrow),el('h2',{class:'font-display text-xl text-ink-900'},t.title),el('p',{class:'mt-1 max-w-3xl text-base text-ink-500'},t.body)),el('div',{'data-stealing-steps':'',class:'card p-4'},el('h3',{class:'font-display text-lg'},t.stepsTitle),el('ol',{class:'mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4'},STEPS.map((step,i)=>el('li',{class:'flex items-center gap-2 text-sm text-ink-700'},el('span',{class:'grid size-6 shrink-0 place-items-center rounded-full bg-signal-100 text-xs font-semibold text-signal-700'},i+1),t.steps?.[step]??step)))),
   data.sourceCollection?el('details',{class:'card p-4','data-stealing-collection-method':''},el('summary',{class:'cursor-pointer font-semibold'},collectionLabels(ctx).method),el('p',{class:'mt-3 text-sm text-ink-500'},data.sourceCollection.notice?.[ctx.locale]??data.sourceCollection.notice?.en??''),el('ol',{class:'mt-3 list-decimal space-y-2 pl-5'},safeArray(ctx.locale==='uz'?(data.sourceCollection.methodUz??data.sourceCollection.method):data.sourceCollection.method).map(text=>el('li',{},text)))):null,
   el('div',{class:'writing-two-column'},el('section',{class:'flex flex-col gap-3'},el('h3',{class:'font-display text-lg'},t.sourcesTitle),sources.length?sources.map(s=>card(el('p',{class:'font-semibold'},s.title),el('p',{class:'text-sm text-ink-500'},[s.taskType==='task1'?'Task 1':'Task 2',s.topic,bandLabel(ctx,s),fill(t.patternsCount,{n:s.patternCount})].filter(Boolean).join(' · ')),sessions.find(x=>x.modelTextId===s.id)?link(`/app/writing/language-stealing/${sessions.find(x=>x.modelTextId===s.id).id}`,t.resume,'btn-secondary'):start(s))):el('p',{role:'status',class:'rounded-md bg-paper-sunken p-3 text-base text-ink-700'},t.noSources)),el('section',{class:'flex flex-col gap-3'},el('h3',{class:'font-display text-lg'},t.mySessions),sessions.length?sessions.map(s=>el('a',{href:`/app/writing/language-stealing/${s.id}`,class:'card flex items-center justify-between gap-3 p-3','data-stealing-resume':s.id},el('span',{class:'flex flex-col gap-1'},el('strong',{},s.sourceTitle??sources.find(x=>x.id===s.modelTextId)?.title??stealingCopy(ctx).unknownSource),el('span',{class:'text-sm text-ink-500'},s.completedAt?t.done:fill(t.stepOf,{n:phaseFor(s.step)}))),el('span',{'aria-hidden':'true'},'→'))):el('p',{},'—'))),
   el('section',{class:'flex flex-col gap-3','data-stealing-filters':''},el('h3',{class:'font-display text-lg'},t.libraryTitle),row(t.task,'task',[[null,t.allTasks],['task1','Task 1'],['task2','Task 2']]),row(t.fn,'fn',[[null,t.allFunctions],...Object.keys(fns??{}).map(k=>[k,fns[k]])]),safeArray(lib.topics).length?row(t.topic,'topic',[[null,t.allTopics],...lib.topics.map(x=>[x,x])]):null,safeArray(lib.bands).length?row(t.band,'band',[[null,t.allBands],...lib.bands.map(x=>[String(x),String(x)])]):null,row('', 'bank',[[null,t.allPatterns],['1',`${t.bankOnly} (${lib.savedCount??0})`]])),
   lib.staleCursor?el('p',{role:'status','data-stealing-stale-cursor':''},t.staleCursor):null,
   el('ul',{class:'grid gap-4 md:grid-cols-2','data-stealing-library':''},safeArray(lib.patterns).map(p=>el('li',{'data-stealing-pattern':p.id},patternCard(ctx,p,data.aiReady===true)))),
   !safeArray(lib.patterns).length?el('p',{role:'status',class:'rounded-md bg-paper-sunken p-3 text-base text-ink-700','data-stealing-library-empty':'','data-stealing-empty':''},t.noPatterns):null,
   lib.hasMore&&lib.nextCursor?link(href({cursor:lib.nextCursor}),fill(t.morePatterns,{n:lib.pageSize??20}),'btn-secondary'):null,
   query.has('cursor')?link(href({cursor:null}),t.firstPage,'btn-secondary'):null);
 });}
function learningDetails(ctx,p) {
 const uz=ctx.locale==='uz';
 const fields=[
  ['definition',uz?'Definition (EN)':'Definition',p.definitionEn],
  ['translation',uz?'O‘zbekcha ma’nosi':'Uzbek meaning',p.translationUz],
  ['example',uz?'Misol gap (EN)':'Example sentence',p.studyExample??p.example],
  ['example-translation',uz?'Gapning tarjimasi':'Uzbek translation',p.exampleUz],
 ];
 return el('span',{class:'flex min-w-0 flex-col gap-2','data-pattern-learning':''},
  fields.filter(([, ,value])=>typeof value==='string'&&value.trim()).map(([key,label,value])=>
   el('span',{class:'flex min-w-0 flex-col gap-1','data-learning-field':key},
    el('span',{class:'text-xs font-semibold text-ink-500'},label),
    el('span',{class:'break-words text-sm text-ink-900',lang:key==='translation'||key==='example-translation'?'uz':'en'},value))));
}
function patternCard(ctx,p,aiReady){
 const t=ctx.dict.writingWorkspace.stealing,fns=ctx.dict.writingWorkspace.topicVocab.fns;
 const meta=[fns[p.fn]??p.fn,p.taskType==='task1'?'Task 1':'Task 2',p.targetBand?`Band ${p.targetBand}`:null,p.topic].filter(Boolean).join(' · ');
 return el('article',{class:'card motion-lift flex h-full flex-col gap-2 p-4'},el('p',{class:'text-xs font-semibold uppercase tracking-[0.12em] text-signal-600 dark:text-signal-400'},meta),el('p',{class:'font-display text-lg text-ink-900'},p.pattern),learningDetails(ctx,p),!p.definitionEn&&p.usageNote?el('p',{class:'text-sm text-ink-500'},el('span',{class:'font-semibold'},t.usage,':'),' ',ctx.locale==='uz'?(p.usageNoteUz??p.usageNote):p.usageNote):null,p.sourceTitle?el('p',{class:'text-sm','data-pattern-source':''},stealingCopy(ctx).source,': ',p.sourceTitle):null,el('div',{class:'mt-1 flex flex-wrap items-start gap-2'},p.personal?el('span',{class:'text-sm'},stealingCopy(ctx).own):savePattern(ctx,p.id,p.saved,{save:t.save,saved:t.saved,error:t.saveError}),patternVocabulary(ctx,p)),p.personal?null:patternPractice(ctx,p.id,aiReady));
}
export function mount(ctx){const id=ctx.url.pathname.split('/')[4],host=el('main',{class:'mx-auto flex max-w-6xl flex-col gap-5','data-route-usable':'writing-language-stealing'});ctx.root.append(host);if(!uuid(id)){host.append(missing(ctx));return;}viewRegion(ctx,host,'writing-stealing-session',data=>{let v=data.view??data.session??data;if(v.id!==id||!v.source){replaceChildren(host,missing(ctx));return;}flow(ctx,host,v);});}
function flow(ctx, host, initial) {
  const t = ctx.dict.writingWorkspace.stealing;
  const fns = ctx.dict.writingWorkspace.topicVocab.fns;
  const copy = stealingCopy(ctx);
  const error = el('p', {role:'alert', class:'writing-error'});
  const recall = new Map();
  let view = initial;
  let study = null;
  let busy = false;

  async function send(body) {
    if (busy) return null;
    busy = true;
    error.textContent = '';
    try {
      const out = await post(ctx, '/api/writing/stealing/sessions/' + view.id, body);
      if (!out.view) throw Error('Missing session');
      if (out.recalled === false) return out;
      const phase = phaseFor(view.step);
      view = out.view;
      const panel = draw();
      if (phaseFor(view.step) !== phase || view.completedAt) panel.focus();
      else if (body.action === 'recall') panel.querySelector('[data-stealing-recall]')?.focus();
      return out;
    } catch (e) {
      error.textContent = e.code === 'too_short' ? t.tooShort : t.error;
      return null;
    } finally {
      busy = false;
    }
  }

  function textField(name, label, hint, rows, value) {
    const field = el('textarea', {
      class:'input', rows, maxlength:6000, 'data-stealing-text':name,
    });
    const min = minimum[name];
    field.value = value ?? '';
    const count = el('span', {class:'text-sm text-ink-500'});
    const refresh = () => { count.textContent = words(field.value) + ' / ' + min; };
    field.addEventListener('input', refresh, {signal:ctx.signal});
    refresh();
    return {
      field,
      ready: () => words(field.value) >= min,
      node: el('label', {class:'flex flex-col gap-2'},
        el('span', {class:'font-semibold'}, label),
        el('span', {class:'text-sm text-ink-500'}, fill(hint, {n:min})), field, count),
    };
  }

  function progression(fields, valid, body, {label = t.continue, onResult} = {}) {
    const form = el('form', {class:'flex flex-col gap-4'});
    const go = el('button', {type:'submit', class:'btn-primary min-h-11 self-start'}, label);
    const refresh = () => { go.disabled = !valid(); };
    form.addEventListener('input', refresh, {signal:ctx.signal});
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !valid()) return;
      go.disabled = true;
      go.textContent = t.saving;
      const saved = await send(body());
      if (go.isConnected) {
        refresh();
        go.textContent = label;
        onResult?.(saved);
      }
    }, {signal:ctx.signal});
    form.append(...fields, go);
    refresh();
    return {form, refresh};
  }

  function model() {
    if (!view.modelBody) return null;
    study = sourceStudy(ctx, {sessionId:view.id, sourceId:view.source.id, body:view.modelBody});
    return card(el('h3', {class:'font-display text-lg'}, t.modelTitle), study.node,
      view.modelFeedback ? el('details', {'data-stealing-model-feedback':''},
        el('summary', {class:'cursor-pointer font-semibold'}, collectionLabels(ctx).feedback),
        el('p', {class:'mt-2 whitespace-pre-line'},
          ctx.locale === 'uz' ? view.modelFeedbackUz ?? view.modelFeedback : view.modelFeedback)) : null);
  }

  function studyPanel(box) {
    const comparison = textField('compare', t.comparisonLabel, t.compareHint, 5, view.comparison);
    const pick = el('div', {class:'flex flex-col gap-2'});
    const patterns = safeArray(view.patterns);
    const comparing = view.step === 5;
    const selected = new Set(safeArray(view.selectedPatternIds));
    const count = el('p', {'data-stealing-selection-count':'', role:'status', class:'text-sm text-ink-500'});
    const updateCount = () => { count.textContent = copy.selected + ': ' + selected.size; };
    const {form, refresh} = progression([comparison.node], () => comparison.ready() && selected.size > 0,
      () => comparing ? {action:'compare', text:comparison.field.value}
        : {action:'study', text:comparison.field.value, patternIds:[...selected]});

    function addPattern(p) {
      const description = el('span', {class:'flex min-w-0 flex-1 flex-col gap-2'},
        el('span', {class:'text-xs font-semibold uppercase text-signal-600'}, fns?.[p.fn] ?? p.fn),
        el('span', {class:'font-semibold text-ink-900'}, p.pattern),
        learningDetails(ctx,p),
        !p.definitionEn && p.usageNote ? el('span', {class:'text-sm text-ink-500'},
          ctx.locale === 'uz' ? p.usageNoteUz ?? p.usageNote : p.usageNote) : null);
      if (comparing) {
        if (selected.has(p.id)) pick.append(card(description));
        return;
      }
      const check = el('input', {type:'checkbox', class:'mt-1 size-4'});
      check.checked = selected.has(p.id);
      check.addEventListener('change', () => {
        if (check.checked && selected.size >= PATTERN_LIMIT) check.checked = false;
        if (check.checked) selected.add(p.id);
        else selected.delete(p.id);
        updateCount();
        refresh();
      }, {signal:ctx.signal});
      pick.append(el('label', {class:'card flex items-start gap-3 p-3'}, check, description));
    }

    patterns.forEach(addPattern);
    updateCount();
    const sample = model();
    box.append(el('p', {}, t.analyseHint), el('div', {class:'writing-two-column'},
      card(el('h3', {class:'font-display text-lg'}, t.yourDraft),
        el('p', {class:'whitespace-pre-wrap'}, view.draft)), sample),
      count, pick);
    if (!comparing) {
      box.append(personalPatternForm(ctx, view.id, pattern => {
        if (selected.size < PATTERN_LIMIT) selected.add(pattern.id);
        addPattern(pattern);
        updateCount();
        refresh();
      }));
    }
    box.append(form);
  }

  function recallPanel(box) {
    const remembered = new Set(safeArray(view.memorisedPatternIds));
    const patterns = safeArray(view.patterns);
    box.append(el('p', {}, t.memoriseHint),
      el('p', {role:'status', class:'text-sm'}, remembered.size + ' / ' + patterns.length));
    for (const p of patterns) {
      const clue = el('span', {class:'text-sm text-ink-500'}, fns?.[p.fn] ?? p.fn);
      const example = el('p', {}, p.example ?? '');
      if (remembered.has(p.id)) {
        box.append(card(clue, el('p', {class:'text-band-good'}, p.pattern, ' — ', t.recallRight), learningDetails(ctx,p)));
        continue;
      }
      const field = el('input', {class:'input', maxlength:300, 'aria-label':t.recall, 'data-stealing-recall':p.id});
      const message = el('p', {role:'status'});
      field.value = recall.get(p.id) ?? '';
      field.addEventListener('input', () => {
        recall.set(p.id, field.value);
        message.textContent = '';
      }, {signal:ctx.signal});
      const {form} = progression([field, message], () => Boolean(field.value.trim()),
        () => ({action:'recall', patternId:p.id, attempt:field.value}), {
          label:t.recall,
          onResult:result => { message.textContent = result?.recalled === false ? t.recallWrong : ''; },
        });
      box.append(card(clue, example, form));
    }
  }

  function draw() {
    study?.stop();
    study = null;
    const phase = phaseFor(view.step);
    replaceChildren(host, navBack(ctx, '/app/writing?tab=language-stealing'),
      el('header', {}, el('p', {class:'text-sm'}, [view.source.topic, bandLabel(ctx, view.source)].filter(Boolean).join(' · ')),
        el('h1', {class:'font-display text-2xl'}, view.source.title)),
      view.source.prompt ? card(el('h2', {class:'font-semibold'}, collectionLabels(ctx).prompt),
        el('p', {'data-stealing-source-prompt':'', class:'whitespace-pre-line'}, view.source.prompt)) : null,
      el('ol', {class:'grid gap-2 sm:grid-cols-2 lg:grid-cols-4', 'data-stealing-steps':''},
        STEPS.map((name, i) => {
          const state = view.completedAt || i+1 < phase ? 'done' : i+1 === phase ? 'current' : 'locked';
          return el('li', {'data-step-state':state, 'aria-current':state === 'current' ? 'step' : null,
            class:'rounded-lg border border-ink-100 p-3 text-sm'},
          el('b', {}, state === 'done' ? '✓' : i+1), ' ', t.steps[name]);
        })), error);
    const box = el('section', {'data-stealing-flow':'', 'data-stealing-step':phase, tabindex:-1,
      class:'flex flex-col gap-4'});
    host.append(box);
    if (view.completedAt) {
      box.append(el('h2', {class:'font-display text-xl'}, t.completedTitle),
        el('p', {}, fill(t.usedPatterns, {used:safeArray(view.rewritePatternIds).length,total:safeArray(view.selectedPatternIds).length})),
        card(el('h3', {}, t.yourDraft), el('p', {class:'whitespace-pre-line'}, view.draft)),
        card(el('h3', {}, t.yourRewrite), el('p', {class:'whitespace-pre-line'}, view.rewrite)));
      const sample = model();
      if (sample) box.append(sample);
    } else if (phase === 1) {
      const ideas = textField('brainstorm', t.ideasLabel, t.brainstormHint, 4, view.brainstorm);
      const draft = textField('draft', t.yourDraft, t.draftHint, 10, view.draft);
      box.append(progression([ideas.node, draft.node], () => ideas.ready() && draft.ready(),
        () => ({action:'compose', brainstorm:ideas.field.value, draft:draft.field.value})).form);
    } else if (phase === 2) {
      studyPanel(box);
    } else if (phase === 3) {
      recallPanel(box);
    } else if (view.rewriteUnlocked) {
      const rewrite = textField('rewrite', t.yourRewrite, t.rewriteHint, 14, view.rewrite);
      box.append(progression([rewrite.node], rewrite.ready,
        () => ({action:'rewrite', text:rewrite.field.value})).form);
    } else {
      const available = new Date(view.rewriteAvailableAt ?? NaN);
      const date = Number.isFinite(available.getTime())
        ? new Intl.DateTimeFormat(ctx.locale, {dateStyle:'medium', timeStyle:'short'}).format(available) : '—';
      box.append(el('p', {role:'status', 'data-stealing-rewrite-locked':''}, fill(t.rewriteLocked, {date})));
    }
    return box;
  }
  draw();
}
