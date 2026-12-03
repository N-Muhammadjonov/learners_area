import {h,loading,fail,request,guardArray,fmt} from './shared.js';
/** Standing stays visible when award history fails, and compact still shows the class ranking. */
export function mountBoard(ctx,host,{compact=false}={}){
 const {dict,signal}=ctx,t=dict.vocabulary.board,node=h('div',{class:'card flex flex-col gap-3 p-4','data-leaderboard':''});host.append(node);let data=null,awards=[],awardsFailed=false,failed=false,busy=false,queued=false,awardsBusy=false;
 const metric=(label,value)=>h('div',{class:'rounded-sm bg-paper-sunken p-2 text-center'},h('p',{class:'font-display text-lg text-ink-900'},String(value)),h('p',{class:'text-[11px] uppercase tracking-wide text-ink-300'},label));
 function paint(){node.replaceChildren(h('div',{class:'flex flex-wrap items-center justify-between gap-2'},h('h2',{class:'text-sm font-medium text-ink-900'},t.title),data?.rank>0?h('span',{class:'badge badge-gold','data-my-rank':''},'#'+data.rank):null));
  if(failed)node.append(fail(ctx,'leaderboard',()=>load(true)));if(!data){if(!failed)node.append(loading(dict,'leaderboard'));return;}
  if(!(data.top??[]).some(row=>row.isMe))node.append(h('div',{'data-board-own-standing':'',class:'flex flex-wrap items-center gap-3 rounded-xl border border-ink-100 p-3'},h('strong',{},data.name??t.you),h('span',{},`#${data.rank||'—'} · ${data.points??0} ${t.points}`)));
  node.append(h('div',{class:'grid grid-cols-2 gap-2 sm:grid-cols-3'},metric(t.points,data.points??0),metric(t.streak,data.streak??0),metric(dict.vocabulary.summary.rank,data.rank||'—')),h('p',{class:'text-xs text-ink-300'},t.hint));
  const top=Array.isArray(data.top)?data.top:[];node.append(top.length?h('ol',{class:'flex flex-col gap-1.5','data-board-rows':''},top.map(row=>h('li',{'data-board-row':row.rank,class:'flex items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm '+(row.isMe?'bg-signal-50 text-ink-900':'text-ink-700')},h('span',{class:'flex min-w-0 items-center gap-2'},h('span',{class:'w-6 shrink-0 text-xs text-ink-300'},String(row.rank)),h('span',{class:'truncate'},row.isMe?t.you+' · '+row.name:row.name)),h('span',{class:'shrink-0 font-mono text-xs text-ink-500'},String(row.points))))):h('p',{class:'text-sm text-ink-500','data-board-empty':''},t.empty));
  if(top.length)node.append(h('p',{class:'text-xs text-ink-300'},top.length+' '+t.ofClass));if(compact)return;
  if(awardsFailed)node.append(fail(ctx,'award-history',readAwards));
  const labels={new_word:t.legacyAward,revision:t.revisionAward,game_answer:t.gameAward,sentence:t.sentenceAward};if(awards.length)node.append(h('div',{class:'border-t border-ink-100 pt-3'},h('h3',{class:'text-xs font-medium uppercase tracking-wide text-ink-300'},t.recent),h('ul',{class:'mt-2 space-y-1 text-xs text-ink-500'},awards.slice(0,5).map(award=>h('li',{class:'flex items-center justify-between gap-2'},h('span',{},labels[award.kind]??award.kind),h('span',{class:'text-ink-300'},'+'+award.points+' · '+fmt(award.createdAt,ctx.locale)))))));else if(!awardsFailed)node.append(h('p',{class:'text-xs text-ink-300'},t.noRecent));
 }
 async function load(standingOnly=false){if(busy){queued=true;return;}busy=true;failed=false;if(!data)paint();try{const result=await request('/api/vocabulary/leaderboard'+(compact||standingOnly?'?view=standing':''),{signal,fresh:true});if(signal.aborted)return;data=result;if(!compact&&!standingOnly){awards=guardArray(result,'awards');awardsFailed=result.awardsUnavailable===true;}}catch{failed=true;}finally{busy=false;if(!signal.aborted){paint();if(queued){queued=false;void load();}}}}
 async function readAwards(){if(awardsBusy)return;awardsBusy=true;try{const result=await request('/api/vocabulary/leaderboard?view=awards',{signal});if(signal.aborted)return;awards=guardArray(result,'awards');awardsFailed=false;}catch{awardsFailed=true;}finally{awardsBusy=false;if(!signal.aborted)paint();}}
 const ledger=()=>void load();window.addEventListener('vocab:ledger-changed',ledger,{signal});void load();
}


