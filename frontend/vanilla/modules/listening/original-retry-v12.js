import {originalRetryPolicy} from './original-retry-v11.js';
/** Extend the V11/source renderer, not replace its material, audio or server grader.
 * Only own retry inputs are persisted. Verdicts and keys are never cached here. */
function workflow(token){
 document.addEventListener('DOMContentLoaded',()=>{
  if(typeof retryQuestion!=='function'||typeof showRetryFeedback!=='function')return;
  const storageKey='la-original-retry-v12',render=retryQuestion,hydrate=window.laHydrateOriginal;
  let active=null,serial=1000000,draft={};
  const attempt=()=>{try{return window.laAttemptKey||getStored().attemptKey||'';}catch{return '';}};
  function read(){try{const v=JSON.parse(localStorage.getItem(storageKey)||'{}');draft={attempt:attempt(),answers:{}};if(v&&v.attempt===attempt()&&v.answers&&typeof v.answers==='object'&&!Array.isArray(v.answers))for(const [q,a]of Object.entries(v.answers))if(/^([1-9]|[1-3][0-9]|40)$/.test(q)&&(typeof a==='string'&&a.length<=500||Array.isArray(a)&&a.length<=3&&a.every(c=>/^[A-Z]$/.test(c))&&new Set(a).size===a.length))draft.answers[q]=a;if(v?.attempt===attempt()&&Number.isInteger(v.current)&&v.current>=1&&v.current<=40)draft.current=v.current;}catch{draft={attempt:attempt(),answers:{}};}}
  const completed=new Set();
  let completedAttempt=attempt();
  window.laPaintRetries=()=>{
   if(completedAttempt!==attempt()){completed.clear();completedAttempt=attempt();}
   let remaining=0;
   for(const button of document.querySelectorAll('[data-retryq]')){
    const ids=(button.dataset.retryMembers||button.dataset.retryq).split(',');
    const done=ids.every(n=>completed.has(n));
    remaining+=ids.filter(n=>!completed.has(n)).length;
    button.textContent=done?'✓ Completed':'Retry';
    button.disabled=done;
   }
   const summary=document.querySelector('#retryHost .panel > b');
   if(summary&&document.querySelector('[data-retryq]'))summary.textContent=remaining?remaining+' question(s) to retry':'All retries completed';
  };
  const sync=status=>{
   const ids=status?.activities?.retry?.correctQuestions;
   if(!Array.isArray(ids))return;
   if(completedAttempt!==attempt()){completed.clear();completedAttempt=attempt();}
   for(const id of ids)completed.add(String(id));
   window.laPaintRetries();
  };
  sync(window.laInitialCourseStatus);
  addEventListener('la-course-status',e=>sync(e.detail));
  function save(q,value){if(draft.attempt!==attempt())read();draft.answers[String(q)]=value;try{localStorage.setItem(storageKey,JSON.stringify(draft));}catch{}}
  read();window.laHydrateOriginal=function(){hydrate?.();read();};
  const send=p=>parent.postMessage({channel:'learners-area-authored-v1',token,op:'course',activity:'retry',answers:{},...p},'*');
  function cancel(){const v=active;if(!v)return;active=null;if(v.request){clearTimeout(v.timer);send({cancelRequestId:v.request});}v.request=null;}
  const connected=v=>active===v&&v.panel.isConnected;
  function controls(v,busy){v.busy=busy;for(const b of v.buttons)b.disabled=busy||b.dataset.retryLocked==='true';if(v.input)v.input.disabled=busy;if(v.check)v.check.disabled=busy||!v.valid();v.panel.setAttribute('aria-busy',String(busy));}
  function failed(v){if(!connected(v))return;controls(v,false);v.panel.replaceChildren();const text=document.createElement('p');text.textContent='Could not check this answer. Retry.';const retry=document.createElement('button');retry.type='button';retry.className='btn';retry.dataset.retryRequest='';retry.textContent='Retry check';retry.onclick=()=>submit(v,v.last);v.panel.append(text,retry);}
  function submit(v,answers){if(!connected(v)||v.busy||!answers||!Object.keys(answers).length||Object.values(answers).some(s=>typeof s!=='string'||!s.trim()||s.length>500))return;v.last={...answers};v.request=++serial;controls(v,true);v.panel.textContent='Checking with the server…';v.timer=setTimeout(()=>{if(!connected(v)||!v.request)return;send({cancelRequestId:v.request});v.request=null;failed(v);},12000);send({requestId:v.request,answers:v.last});}
  addEventListener('message',e=>{const p=e.data,v=active;if(e.source!==parent||p?.channel!=='learners-area-retry-result'||p.token!==token||!v||p.requestId!==v.request||!connected(v))return;clearTimeout(v.timer);v.request=null;if(!p.ok){failed(v);return;}controls(v,false);v.panel.replaceChildren();for(const row of p.results){const box=document.createElement('div');box.className='feedback';const verdict=document.createElement('b');verdict.className=row.correct?'ok':'bad';verdict.textContent=row.correct?'Correct':'Incorrect';const key=document.createElement('p');key.textContent='Correct: '+row.key;const evidence=document.createElement('p');const material=typeof DATA!=='undefined'?DATA.questions?.[row.number]:null;evidence.textContent=material?.reviewExcerpt||material?.evidence||row.evidence;box.append(verdict,key,evidence);v.panel.append(box);}const passed={};
   // An unordered group must be correct in the same attempt.
   if(p.results.length===Object.keys(v.last).length&&p.results.every(row=>row.correct)){
    for(const row of p.results){completed.add(String(row.number));passed[row.number]=v.last[row.number];}
   }
   if(Object.keys(passed).length)window.laCourseWork?.('retry',passed);
   window.laPaintRetries();});
  showRetryFeedback=(q,value)=>{const v=active;if(v)submit(v,{[String(q)]:String(value)});};
  retryQuestion=function(q){
   cancel();if(typeof stopAllAudio==='function')stopAllAudio();read();draft.current=q;try{localStorage.setItem(storageKey,JSON.stringify(draft));}catch{}const grouped=window.laRetryMaterial?window.laRetryMaterial(q):null;if(!window.laRetryMaterial)render(q);const panel=document.getElementById('retryFeedback');if(!panel)return;
   panel.setAttribute('role','status');panel.setAttribute('aria-live','polite');const input=document.getElementById('retryInput'),pair=window.laRetryMaterial?grouped:(typeof MULTI_GROUPS==='undefined'?[]:MULTI_GROUPS).find(g=>g.includes(q)),buttons=[...document.querySelectorAll('#retryPractice [data-rchoice],#retryPractice [data-retry-multi]')],check=document.getElementById(pair?'retryMultiCheck':'retryCheck'),v={q,panel,input,buttons,check,busy:false,request:null,valid:()=>true};active=v;
   if(pair){const limit=pair.length===1?2:pair.length,rows=typeof state==='undefined'?[]:state.results||[],known=new Set(rows.filter(r=>pair.includes(r.q)&&r.ok&&/^[A-Z]$/.test(r.user)).map(r=>r.user)),missed=pair.filter(n=>!rows.some(r=>r.q===n&&r.ok)),selected=new Set(known),saved=draft.answers[String(pair[0])];if(Array.isArray(saved))for(const code of saved)if(/^[A-Z]$/.test(code)&&selected.size<limit)selected.add(code);
    const paint=()=>{for(const b of buttons){const on=selected.has(b.dataset.retryMulti);b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.dataset.retryLocked=String(known.has(b.dataset.retryMulti));if(known.has(b.dataset.retryMulti))b.title='Previously correct answer (locked)';b.disabled=known.has(b.dataset.retryMulti);}check.disabled=selected.size!==limit||!missed.length;};v.valid=()=>selected.size===limit&&missed.length>0;
    for(const b of buttons)b.onclick=()=>{if(v.busy||known.has(b.dataset.retryMulti))return;const c=b.dataset.retryMulti;if(selected.has(c))selected.delete(c);else if(selected.size<limit)selected.add(c);save(pair[0],[...selected].filter(c=>!known.has(c)));v.panel.replaceChildren();v.last=null;paint();};check.onclick=()=>{if(!v.valid())return;const codes=[...selected].filter(c=>!known.has(c));submit(v,pair.length===1?{[pair[0]]:codes.sort().join(',')}:Object.fromEntries(missed.map((n,i)=>[String(n),codes[i]])));};paint();
   }else if(input){input.maxLength=500;input.setAttribute('aria-label','Answer for question '+q);input.value=typeof draft.answers[String(q)]==='string'?draft.answers[String(q)]:'';v.valid=()=>!!input.value.trim();input.addEventListener('input',()=>{save(q,input.value);v.panel.replaceChildren();v.last=null;check.disabled=!v.valid();});input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();check.click();}});check.onclick=()=>submit(v,{[String(q)]:input.value});check.disabled=!v.valid();
   }else{const paint=code=>{for(const b of buttons){const on=b.dataset.rchoice===code;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));}};paint(draft.answers[String(q)]);for(const b of buttons)b.onclick=()=>{if(v.busy)return;save(q,b.dataset.rchoice);paint(b.dataset.rchoice);submit(v,{[String(q)]:b.dataset.rchoice});};}
   const heading=panel.parentElement.querySelector('h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});
    (window.requestAnimationFrame||window.setTimeout)(()=>{if(!connected(v))return;
     heading.closest('.practice-card')?.scrollIntoView?.({block:'start'});
     (v.input||v.buttons.find(b=>!b.disabled))?.focus({preventScroll:true});
    });}
  };
  if(typeof renderRetry==='function'){const list=renderRetry;renderRetry=function(){cancel();read();list();if(Number.isInteger(draft.current)&&document.getElementById('retryPractice')&&(typeof state==='undefined'||state.results.some(r=>r.q===draft.current&&!r.ok)))retryQuestion(draft.current);};}
  // Source navigation within the SAME iframe must cancel just like outer teardown.
  for(const name of ['openActivity','backHub']){const original=window[name];if(typeof original==='function')window[name]=function(...args){cancel();const result=original.apply(this,args);if(name==='openActivity'&&args[0]==='retry'&&active?.input){active.input.value=draft.answers[String(active.q)]||'';active.check.disabled=!active.valid();}return result;};}
  document.addEventListener('click',e=>{if(e.target instanceof Element&&e.target.closest('[data-back]'))cancel();},true);
  addEventListener('pagehide',cancel);
 });
}
export function originalRetryWorkflow(token){return originalRetryPolicy(token)+'\n('+workflow.toString()+')('+JSON.stringify(token)+');';}
