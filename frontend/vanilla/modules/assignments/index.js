import {sessionDraft} from '../../js/session-draft.js';
import {h} from '../../js/native.js';
import {
  fetchAssignmentList, fetchAssignmentDetails, submitAssignment, MIN_RESPONSE_LENGTH, MAX_RESPONSE_LENGTH,
} from '../../js/adapters/assignments.js';
import {apiErrorMessage} from '../../js/api-error-message.js';
import {RegionFailureNotice} from '../shared/presentation.js';
import {assignmentCard} from './card.js';
import {notifyEvaluationChanged} from '../shared/events.js';
import {mountSequenceAssignments} from '../study-plan/sequence-view.js';

/**
 * Assignments (`/app/assignments`), native port of AssignmentBoard + the assignments page.
 *
 * Regions are independent: the assignment list (core) and the details projection (evaluation, saved response,
 * materials) each have their own loading, error and retry. A details failure never removes the list, and a
 * list failure never hides a retryable notice. Responses that arrive after unmount or a newer request are dropped.
 */
export function mount(ctx) {
  const {root, dict, locale, session, signal} = ctx;
  const t = dict.assignments;
  const isLearner = session?.user?.role === 'student';
  const canUsePlan = ['student','owner'].includes(session?.user?.role);

  const planHost = h('div', {'data-assignments-30-plan':''});
  const host = h('div', {class: 'flex min-w-0 flex-col gap-3', 'data-assignments-list': '', 'data-async-content': 'assignments'});
  root.append(h('div', {class: 'mx-auto flex w-full min-w-0 max-w-7xl flex-col gap-4', 'data-route-usable': 'assignments'},
    h('div', {},
      h('h1', {class: 'font-display text-2xl text-ink-900'}, t.title),
      h('p', {class: 'text-sm text-ink-500'}, t.subtitle)),
    canUsePlan ? planHost : null,
    host));
  if (canUsePlan) mountSequenceAssignments(ctx, planHost);

  const S = {
    list: [], listState: 'loading',
    details: new Map(), detailsState: 'loading',
    drafts: new Map(), busy: new Set(), notice: new Map(), error: new Map(),
  };
  const localNotice=h('p',{class:'text-sm text-ink-500',role:'status',hidden:true,'data-assignment-local-status':''});
  host.before(localNotice);
  const L=(uz,en)=>locale==='uz'?uz:en;
  const unavailable=()=>{localNotice.hidden=false;localNotice.textContent=L('Qoralama faqat ochiq sahifada turibdi. Chiqishdan oldin yuboring yoki nusxa oling.','This draft only exists on this page. Submit it or copy it before leaving.');};
  const slot=id=>sessionDraft(`la:assignment-draft:v1:${session.user.id}:${id}`,unavailable);
  const initials=new Map(),staleDrafts=new Map(),edited=new Set();
  const identity=(a,d)=>[a.content.versionId,a.title,a.instructions,a.description,d?.responseId??null];
  function restore() {
    if(S.listState!=='ready'||S.detailsState!=='ready')return;
    for(const a of S.list){
      const d=S.details.get(a.id),key=JSON.stringify(identity(a,d));
      if(a.status==='completed'||d?.evaluation){S.drafts.delete(a.id);staleDrafts.delete(a.id);slot(a.id).clear();continue;}
      if(!d||initials.get(a.id)===key)continue;
      if(edited.has(a.id)&&!initials.has(a.id)&&S.drafts.has(a.id))staleDrafts.set(a.id,S.drafts.get(a.id));
      initials.set(a.id,key);
      const saved=slot(a.id).read();
      if(typeof saved?.text==='string'&&saved.text.length<=MAX_RESPONSE_LENGTH){
        if(saved.key===key&&!edited.has(a.id)){S.drafts.set(a.id,saved.text);continue;}
        else if(saved.key!==key)staleDrafts.set(a.id,saved.text);
      }
      if(!edited.has(a.id)||staleDrafts.has(a.id))S.drafts.set(a.id,d.response??'');
    }
  }
  let listGeneration = 0;
  let detailsGeneration = 0;

  function paint() {
    if (signal.aborted) return;
    const focusId = document.activeElement?.getAttribute?.('data-assignment-response');
    host.replaceChildren(...content());
    if (focusId) host.querySelector(`[data-assignment-response="${CSS.escape(focusId)}"]`)?.focus();
  }

  function content() {
    if (!isLearner) return [h('p', {class: 'text-sm text-ink-500', 'data-assignments-empty': ''}, t.empty), h('p', {class: 'text-xs text-ink-300'}, t.staffNotice)];
    if (S.listState === 'loading') return [h('div', {role: 'status', 'aria-busy': 'true', 'aria-label': dict.common.loading, class: 'h-28 animate-pulse rounded-xl bg-ink-50', 'data-async-loading': 'assignments'})];
    if (S.listState === 'error') return [RegionFailureNotice({region: 'assignments-list', message: dict.errors.unknown, retryLabel: dict.errorPage.retry, refresh: () => retryList()})];
    if (S.list.length === 0) return [h('div', {class: 'card p-4'}, h('p', {class: 'text-sm text-ink-500', 'data-assignments-empty': ''}, t.empty))];
    return S.list.map((a) => assignmentCard({
      a, dict, locale, detail: S.details.get(a.id) ?? null, detailsState: S.detailsState,
      draft: S.drafts.get(a.id), staleDraft: staleDrafts.get(a.id), busy: S.busy, notice: S.notice, error: S.error,
      onInput, onSubmit: submit, onRetryDetails: retryDetails,
    }));
  }

  function onInput(id, value) {
    edited.add(id);S.drafts.set(id, value);
    const key=initials.get(id);
    if(slot(id).write({key,text:value})&&key){
      localNotice.hidden=false;
      localNotice.textContent=L('Qoralama shu oynada tiklanadi. Hali yuborilmadi.','This tab can recover the draft. It is awaiting submission.');
    }
    if (S.error.has(id)) { S.error.delete(id); }
  }

  async function loadList(fresh = false) {
    const generation = ++listGeneration;
    if (!isLearner) return;
    try {
      const list = await fetchAssignmentList(signal, {fresh});
      if (signal.aborted || generation !== listGeneration) return;
      S.list = list; S.listState = 'ready';restore();
    } catch {
      if (signal.aborted || generation !== listGeneration) return;
      S.listState = 'error';
    }
    paint();
  }

  async function loadDetails(fresh = false) {
    const generation = ++detailsGeneration;
    if (!isLearner) return;
    S.detailsState = 'loading';
    try {
      const details = await fetchAssignmentDetails(signal, {fresh});
      if (signal.aborted || generation !== detailsGeneration) return;
      S.details = details; S.detailsState = 'ready';
      restore();
    } catch {
      if (signal.aborted || generation !== detailsGeneration) return;
      S.details = new Map(); S.detailsState = 'error';
    }
    paint();
  }

  /** Each source retries on its own: a list retry never re-requests details, and a details retry never touches the list. */
  function retryList() {
    if (!isLearner) return undefined;
    S.listState = 'loading';
    paint();
    return loadList();
  }
  function retryDetails() {
    if (!isLearner) return undefined;
    S.detailsState = 'loading';
    paint();
    return loadDetails();
  }
  function reload() {
    if (!isLearner) return;
    S.listState = 'loading';
    paint();
    void loadList();
    void loadDetails();
  }

  function mapError(e) {
    if (e?.code === 'assignment_revision_changed') return L('Topshiriq boshqa oynada o‘zgardi. Tafsilotlarni yangilang.','This assignment changed in another tab. Reload its details.');
    if (e?.status === 502) return t.genericError;
    if (e?.name === 'TimeoutError') return t.timeout;
    return apiErrorMessage(e?.code, e?.status, dict, {
      no_submission: t.noSubmission,
      submission_not_written: t.submissionNotWritten,
      response_required: t.tooShort,
      student_response_required: t.genericError,
    });
  }

  async function submit(a) {
    const id = a.id;
    if (S.busy.has(id)) return;
    const response = (S.drafts.get(id) ?? '').trim();
    const detail=S.details.get(id);
    if(S.detailsState==='ready'&&detail&&initials.get(id)!==JSON.stringify(identity(a,detail)))return;
    S.notice.delete(id);
    if (response.length < MIN_RESPONSE_LENGTH) { S.error.set(id, t.tooShort); paint(); return; }
    if (response.length > MAX_RESPONSE_LENGTH) { S.error.set(id, t.tooLong); paint(); return; }
    S.busy.add(id); S.error.delete(id); paint();
    let succeeded = false;
    try {
      const result = await submitAssignment(id, response, signal,{expectedResponseId:detail?.responseId??null,expectedContentVersionId:a.content.versionId||null});
      if (signal.aborted) return;
      succeeded = true;
      S.notice.set(id, `${t.submitted} ${dict.coach.checkedBy} ${result.checkedBy}${result.verdict && dict.coach.verdicts[result.verdict] ? ` · ${dict.coach.verdicts[result.verdict]}` : ''}`);
      S.drafts.delete(id);edited.delete(id);staleDrafts.delete(id);slot(id).clear();localNotice.hidden=true;
    } catch (e) {
      if (signal.aborted) return;
      S.error.set(id, mapError(e));
      if(e?.code==='assignment_revision_changed')void Promise.allSettled([loadList(true),loadDetails(true)]);
    } finally {
      S.busy.delete(id);
    }
    if (signal.aborted) return;
    paint();
    if (succeeded) {
      notifyEvaluationChanged();
      // Re-read the server: status, evaluation and saved response are the server's facts, not the browser's guess.
      await Promise.allSettled([loadList(true), loadDetails(true)]);
    }
  }

  signal.addEventListener('abort', () => { listGeneration++; detailsGeneration++; host.replaceChildren(); }, {once: true});
  paint();
  reload();
}
