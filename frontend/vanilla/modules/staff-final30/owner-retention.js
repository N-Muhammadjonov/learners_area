import {el,listen,mountStaff,heading,put,setChildren} from './kit.js';
import {retentionConfig,runRetention} from '../../js/adapters/staff-final30/owner.js';
export const mount=mountStaff({name:'management-retention',roles:['owner'],load:ctx=>retentionConfig(ctx.signal),
 render(ctx,data){
  const {dict,signal}=ctx,t=dict.retention,c=data.config,S=(ctx.state.retention??={results:null,dryRun:true,previewToken:null});
   const L=(uz,en)=>ctx.locale==='uz'?uz:en;
  const rows=[[t.inactiveStudent,`${c.inactiveStudentMonths} ${t.months}`],[t.rawConversations,`${c.rawEventMonths} ${t.months}`],[t.structuredResults,`${c.structuredResultMonths} ${t.months}`],[t.reportSnapshots,`${c.structuredResultMonths} ${t.months}`],[t.generatedExports,`${c.generatedExportDays} ${t.days}`],[t.auditHistory,`${c.auditMonths} ${t.months}`]];
  const dry=el('button',{type:'button',class:'btn-secondary text-xs'},t.dryRun),run=el('button',{type:'button',class:'btn-primary text-xs',disabled:!S.previewToken},t.run),out=el('div',{class:'flex flex-col gap-1','data-retention-output':''}),err=el('p',{role:'alert',hidden:true,class:'text-xs text-band-bad'});
  const paint=()=>{setChildren(out,);if(!S.results)return;put(out,el('p',{class:'text-xs text-ink-300','data-retention-mode':S.dryRun?'dry-run':'applied'},S.dryRun?t.previewOnly:t.lastRun),...S.results.map(r=>el('div',{class:'flex flex-wrap items-center justify-between gap-2 text-xs','data-retention-rule':r.rule,'data-retention-affected':String(r.affected)},el('span',{class:'font-mono text-ink-700'},r.rule),el('span',{class:'text-ink-500'},`${r.affected===0?t.nothing:`${r.affected} · ${S.dryRun?L('rejalashtirilgan','planned'):L('bajarildi','applied')}`}${r.note?` — ${r.note}`:''}`))));};
  let busy=false;
  async function go(isDry){if(busy||signal.aborted)return;
   if(!isDry&&(!S.previewToken||!window.confirm(L('Ko‘rib chiqilgan o‘zgarishlarni qo‘llaysizmi?','Apply the reviewed changes?'))))return;
   if(isDry){S.previewToken=null;S.results=null;paint();}
   busy=true;dry.disabled=run.disabled=true;(isDry?dry:run).textContent=t.running;err.hidden=true;
   try{const r=await runRetention(isDry,signal,S.previewToken);if(signal.aborted)return;S.dryRun=r.dryRun;S.results=r.results;S.previewToken=r.previewToken??null;paint();}
   catch(e){if(signal.aborted)return;if(e.code==='retention_busy')err.textContent=L('Tozalash band. Birozdan keyin qayta urining.','Cleanup is busy. Try again shortly.');
    else if(!isDry){S.previewToken=null;err.textContent=L('Avvalgi natijani tasdiqlab bo‘lmadi. Yangidan ko‘rib chiqing.','The previous result could not be confirmed. Run a new preview.');}
    else err.textContent=dict.errors.unknown;err.hidden=false;}
   finally{busy=false;if(!signal.aborted){dry.disabled=false;run.disabled=!S.previewToken;dry.textContent=t.dryRun;run.textContent=t.run;}}}
  listen(dry,'click',()=>void go(true),signal);listen(run,'click',()=>void go(false),signal);paint();
  const fmt=el('select',{name:'format',class:'input'},['pdf','docx','zip'].map(f=>el('option',{value:f},t.formats[f])));
  return el('div',{class:'mx-auto flex max-w-3xl flex-col gap-4'},heading(t.title,t.subtitle),
   el('div',{class:'card flex flex-col gap-2 p-5'},rows.map(([l,v])=>el('div',{class:'flex items-center justify-between gap-2 text-sm'},el('span',{class:'text-ink-700'},l),el('span',{class:'font-mono text-ink-900'},v)))),
   el('div',{class:'card space-y-3 p-5'},el('h2',{class:'font-display text-lg'},t.studentExport),el('p',{class:'text-sm text-ink-500'},t.studentExportBody),
    el('form',{action:'/api/owner/student-export',method:'get','data-native':'',class:'flex flex-wrap items-end gap-3'},el('label',{},t.fileFormat,fmt),el('button',{type:'submit',class:'btn-primary'},t.downloadStudents))),
   el('div',{class:'card flex flex-col gap-3 p-5'},el('div',{class:'flex flex-wrap gap-2'},dry,run),err,out));
 }});
