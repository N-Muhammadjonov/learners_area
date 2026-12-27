import {actionLabel} from '../../js/components/action-label.js';
import {completedExercise} from '../../js/exercise-completion.js';
import {h,request,guardArray,params,SETS,GAMES,notifyLedger} from './shared.js';
import {anySignal} from '../../js/signals.js';
import {privateScope} from '../../js/private-scope.js';
import {flashcards} from './game-flashcards.js';
import {classicGame,matchingGame} from './game-classic.js';
import {typingRace} from './game-race.js';
import {nextHandoffWord,handoffSourceDeck,mergeHandoffState,completedHandoffWords} from './game-handoff.js';
import {practiceRoundComplete,practiceSectionPanel} from './game-sections.js';
export const gameURL=(id,set,folderId,topicPack,extras={})=>`/app/vocabulary/games/${id}?${params({set,...set==='folder'?{folderId}:{},...set==='topic'?{topicPack}:{},...extras})}`;
const setQuery=(set,folder,pack)=>params({set,...set==='folder'?{folderId:folder}:{},...set==='topic'?{topicPack:pack}:{}});
export const GAME_ICONS=Object.freeze({cards:'🃏',choice:'✅',match:'🧩',gap:'✏️',race:'⌨️',translation:'📖',builder:'🧱'});
export const GAME_CONTINUE_UZ=Object.freeze({
 cards:'Kartochkalarda davom ettirish',
 choice:'Testda davom ettirish',
 match:'Juftlarni topishda davom ettirish',
 gap:"Bo‘sh joyni to‘ldirishda davom ettirish",
 race:'Tez yozishda davom ettirish',
 translation:'Tarjima bellashuvida davom ettirish',
 builder:'Gap qurishda davom ettirish'
});
export const gameContinueLabel=(locale,key,label)=>locale==='uz'?GAME_CONTINUE_UZ[key]:`Continue in ${label}`;

export function mountGames(ctx,host,id=null){
 const {dict,signal,url}=ctx,t=dict.vocabulary,g=t.games;let folders=[],packs=[],selected=SETS.includes(url.searchParams.get('set'))?url.searchParams.get('set'):'due',folder=url.searchParams.get('folderId')??'',pack=url.searchParams.get('topicPack')??'',sequence=0,roundLife,metaFailed=false,attempt=null,batch=/^\d+$/.test(url.searchParams.get('batch')??'')?Number(url.searchParams.get('batch')):null,
 from=GAMES.includes(url.searchParams.get('from'))&&url.searchParams.get('from')!==id?url.searchParams.get('from'):null,
 cursor=url.searchParams.get('cursor')??null,sessionDeck=[],sessionBatch=null,pendingSave=Promise.resolve(true),
 busyAnswers=0,switching=false,groupEnded=false,sectionData=null,verifiedSectionWords=new Set();
 const head=h('div',{class:'flex flex-col gap-4'}),game=h('div'),
 sections=h('div',{hidden:true}),roundControls=h('div',{hidden:true}),
 workspace=h('div',{},sections,h('div',{class:'vocabulary-practice-stage'},game,roundControls)),
 switcher=h('nav',{'data-game-switcher':'',class:'vocabulary-game-switcher',hidden:!id}),
 node=h('div',{class:id==='cards'?'vocabulary-cards-page mx-auto flex w-full flex-col gap-4':id?'mx-auto flex w-full max-w-4xl flex-col gap-4':'flex flex-col gap-4',...(id?{'data-dedicated-game':id}:{'data-games-library':''})},head,workspace,switcher);host.append(node);
 const scheduledSet=()=>id!=='cards'&&['due','weak'].includes(selected);
 const sectionedSet=()=>id&&id!=='cards'&&['topic','folder'].includes(selected);
 function source(){const detail=selected==='folder'?folders.find(x=>x.id===folder)?.name:selected==='topic'?packs.find(x=>x.id===pack)?.label:null;return [g.set[selected],detail].filter(Boolean).join(' · ');}
 function address(){const next=new URL(window.location.href),query=new URLSearchParams(setQuery(selected,folder,pack));if(batch!==null)query.set('batch',String(batch));if(from){query.set('from',from);if(cursor)query.set('cursor',cursor);}next.search=query.toString();window.history.replaceState(window.history.state,'',next.pathname+next.search);ctx.url.search=next.search;}
 function select(label,options,current,change,attrs={}){return h('label',{class:'flex flex-col gap-1 text-xs text-ink-500'},label,h('select',{class:'input','aria-label':label,value:current,...attrs,onChange:event=>{change(event.target.value);batch=null;from=null;cursor=null;address();renderHead();void load();}},options.map(o=>h('option',{value:o.value},o.label))));}

 function renderHead(data=null,loading=false,failed=false){
  const controls=[select(g.set.label,SETS.filter(value=>value!=='topic'||packs.length).map(value=>({value,label:g.set[value]})),selected,value=>selected=value,{'data-game-set':''})];
  if(selected==='folder'&&folders.length)controls.push(select(t.folders.title,folders.map(x=>({value:x.id,label:`${x.name} · ${x.count??0}`})),folder,value=>folder=value));
  if(selected==='topic'&&packs.length)controls.push(select(t.packs.title,packs.map(x=>({value:x.id,label:`${x.label} · ${x.wordCount??0}`})),pack,value=>pack=value,{'data-game-topic-pack':''}));
  const status=h('p',{class:id?'text-xs text-ink-500 sm:col-span-2':'mt-3 text-xs text-ink-500',
   'data-game-set-status':'','aria-live':'polite'},
   loading?dict.common.loading:failed?g.loadError:`${source()} · ${data?.total??0} ${t.packs.words}${!id&&data?` · ${data.due??0} ${t.summary.dueToday}`:''}`);
  const back=id?h('a',{href:'/app/vocabulary/games?'+setQuery(selected,folder,pack),
   class:'btn-ghost w-fit','data-game-back':''},'← '+g.backToGames):null;
  const heading=h('header',{class:id?'flex flex-wrap items-end justify-between gap-3':''},
   h('div',{},h('h1',{class:'font-display text-2xl text-ink-900'},id?g[id]:g.title),
    h('p',{class:'mt-1 text-sm text-ink-500',...(id?{'data-game-source':''}:{})},
     id?g.source+': '+source():g.hint)),
   ...(id&&data?[h('div',{class:'flex flex-wrap items-center gap-2'},
    h('span',{class:'text-xs text-ink-500'},String(data.total??0)+' '+t.packs.words),
    ...(attempt?[h('button',{type:'button',class:'btn-secondary','data-game-restart':'',
     onClick:()=>void restartAttempt()},ctx.locale==='uz'?'Qayta urinish':'Try again')]:[]))]:[]));
  const picker=id
   ?h('section',{class:'card grid gap-2 p-4 sm:grid-cols-2','aria-label':g.set.label,'data-game-set-controls':''},controls,status)
   :h('section',{class:'card p-4','aria-label':g.set.label},
     h('div',{class:'grid gap-2 sm:grid-cols-2'},controls),status);
  head.replaceChildren(...(back?[back]:[]),heading,picker);
 }
 function library(data){
  const total=data?.total??0;
  const cards=h('div',{class:'vocabulary-game-grid','data-vocabulary-games':''},
   GAMES.map(key=>h('a',{
    href:gameURL(key,selected,folder,pack),'data-game':key,
    'data-available':String(total>0),class:'vocabulary-game-tile'
   },h('span',{class:'vocabulary-game-tile-icon','aria-hidden':'true'},GAME_ICONS[key]),
      h('strong',{class:'vocabulary-game-tile-title'},g[key]),
      h('span',{class:'vocabulary-game-tile-hint'},g[key+'Hint']),
      ...(!total?[h('span',{class:'vocabulary-game-tile-status'},g.noWordsInSet)]:[]))));
  const tip=ctx.locale==='uz'
   ?{
    title:'O‘yinlar orqali mashq qiling',
    body:'Server tasdiqlagan to‘g‘ri javoblar kunlik reytingga ball berishi mumkin. Har bir so‘z barcha o‘yinlarda kuniga faqat bir marta ball oladi. Takrorlash vaqti kelgan so‘zga to‘g‘ri javob bersangiz, u takrorlangan deb hisoblanadi.'
   }:{
    title:'Practise words through games',
    body:'Server-verified correct answers may earn daily leaderboard points. Each word can earn points only once per day across all games. A verified correct answer also counts as a review if the word is due.'
   };
  game.replaceChildren(cards,
   ...(!total?[h('p',{class:'text-sm text-ink-500'},g.noWords)]:[]),
   h('aside',{class:'vocabulary-games-practice-note','data-games-practice-note':'',
    'aria-label':tip.title},
    h('h2',{class:'text-sm font-medium text-ink-900'},tip.title),
    h('p',{class:'mt-2 text-sm text-ink-500'},tip.body)));
 }
 async function restartAttempt(){
  if(!id||!attempt||roundLife?.signal.aborted)return;
  const button=head.querySelector('[data-game-restart]');if(button)button.disabled=true;
  if(scheduledSet()){await load({newRound:true});return;}
  try{
   const old=attempt;
   const state=sectionData?mergeHandoffState(id,{_handoff:{completed:old.state?._handoff?.completed??[]}},sessionDeck,sessionBatch):{};
   const newAttempt=await request('/api/vocabulary/games',{method:'POST',body:{...scope(),action:'start',deck:old.deck,state},signal:roundLife.signal});
   if(roundLife.signal.aborted)return;
   attempt=newAttempt.attempt;
   await load();
  }catch{
   if(button)button.disabled=false;
   game.prepend(h('p',{role:'alert',class:'text-sm text-band-bad'},g.loadError));
  }
 }
 function scope(){return {gameId:id,set:selected,...selected==='folder'?{folderId:folder}:{},...selected==='topic'?{topicPack:pack}:{},...(id==='cards'||sectionData)&&batch!==null?{batchIndex:batch}:{}};}

 function renderSections(){
  const visible=!!sectionData;
  sections.hidden=!visible;workspace.className=visible?'vocabulary-section-layout':'';
  node.classList.toggle('vocabulary-sectioned-page',visible);
  roundControls.hidden=true;roundControls.replaceChildren();
  if(!visible){sections.replaceChildren();return;}
  sections.replaceChildren(practiceSectionPanel(ctx,{groups:sectionData.batches,index:batch,
   busy:switching||busyAnswers>0,onSelect:changeSection}));
  const active=sections.querySelector('[aria-current=step]'),list=active?.closest('.flashcard-batch-list');
  if(list&&list.scrollWidth>list.clientWidth){
   const bounds=list.getBoundingClientRect(),item=active.getBoundingClientRect();
   list.scrollLeft+=item.left<bounds.left?item.left-bounds.left:Math.max(0,item.right-bounds.right);
  }
  const panel=active?.closest('.flashcard-batches');
  if(panel&&panel.scrollHeight>panel.clientHeight){
   const bounds=panel.getBoundingClientRect(),item=active.getBoundingClientRect();
   panel.scrollTop+=item.top<bounds.top?item.top-bounds.top:Math.max(0,item.bottom-bounds.bottom);
  }
  if(!groupEnded&&!practiceRoundComplete(id,attempt?.state))return;
  const completed=new Set(completedHandoffWords(id,attempt,sessionDeck));
  const remaining=sessionDeck.filter(wordId=>!completed.has(wordId));
  const next=sectionData.batches.find(group=>group.index>batch&&group.count>0);
  const uz=ctx.locale==='uz';
  roundControls.hidden=false;
  roundControls.append(h('section',{class:'card flex flex-col gap-3 p-4','data-game-section-continuation':'','aria-live':'polite'},
   h('p',{class:'text-sm text-ink-700'},remaining.length
    ?(uz?'Bu bo‘limda qolgan so‘zlar: ':'Words remaining in this section: ')+remaining.length
    :uz?'Bu bo‘limdagi barcha so‘zlar mashq qilindi.':'Every word in this section has been practised.'),
   remaining.length?h('button',{type:'button',class:'btn-primary w-fit','data-game-next-round':'',
    disabled:switching||busyAnswers>0,onClick:()=>void nextSectionRound()},uz?'Bo‘limdagi keyingi so‘zlar':'Next words in this section'):
    next?h('button',{type:'button',class:'btn-primary w-fit','data-game-next-batch':next.index,
     disabled:switching||busyAnswers>0,onClick:()=>void changeSection(next.index)},uz?'Keyingi bo‘lim':'Next section'):null));
 }
 async function changeSection(next){
  if(switching||busyAnswers>0||!sectionData?.batches.some(group=>group.index===next&&group.count>0))return;
  switching=true;renderSections();renderSwitcher();
  try{
   if(await pendingSave===false)throw Error('unsaved_attempt');
   batch=next;from=null;cursor=null;address();await load();
  }catch{game.prepend(h('p',{role:'alert',class:'text-sm text-band-bad','data-game-section-error':''},g.answerUnverified));}
  finally{switching=false;renderSections();renderSwitcher();}
 }
 async function nextSectionRound(){
  if(!attempt||switching||busyAnswers>0)return;
  switching=true;renderSections();renderSwitcher();
  try{
   if(await pendingSave===false)throw Error('unsaved_attempt');
   const continuation={sourceDeck:sessionDeck,completed:completedHandoffWords(id,attempt,sessionDeck)};
   await load({newRound:true,continuation});
  }catch{game.prepend(h('p',{role:'alert',class:'text-sm text-band-bad','data-game-section-error':''},g.answerUnverified));}
  finally{switching=false;renderSections();renderSwitcher();}
 }

 function renderSwitcher(){
  if(!id)return;
  const title=ctx.locale==='uz'?'Boshqa o‘yinda davom ettirish':'Continue in another game';
  const helper=ctx.locale==='uz'
   ?'Shu to‘plamdagi qolgan so‘zlardan davom eting. Natijalar va o‘yin ballari saqlanadi.'
   :'Continue with the remaining words in this set. Saved results and game scores stay intact.';
  switcher.replaceChildren(h('h2',{class:'text-base font-medium text-ink-900'},title),
   h('p',{class:'text-xs text-ink-500'},helper),
   ...(sectionData?.flashcardBatchUnlocked===false?[h('p',{class:'text-xs text-ink-500','data-game-cards-locked':''},
    ctx.locale==='uz'?'Kartochkalarda bu bo‘limni ochish uchun avvalgi bo‘limlarni o‘rganing.':
     'Complete the earlier flashcard sections to open this section in Cards.')]:[]),
   h('div',{class:'vocabulary-game-switch-grid'},GAMES.filter(key=>key!==id).map(key=>h('button',{
    type:'button',class:'vocabulary-game-switch-button','data-game':key,'data-game-switch':key,
    disabled:switching||busyAnswers>0||!attempt||groupEnded||(key==='cards'&&sectionData?.flashcardBatchUnlocked===false),
    onClick:()=>void switchGame(key)
   },h('span',{class:'vocabulary-game-switch-icon','aria-hidden':'true'},GAME_ICONS[key]),
      h('span',{class:'vocabulary-game-switch-label'},gameContinueLabel(ctx.locale,key,g[key]))))));
 }
 async function switchGame(nextGame){
  if(!id||!attempt||switching||busyAnswers>0||roundLife?.signal.aborted)return;
  switching=true;renderSwitcher();
  try{
   if(await pendingSave===false)throw Error('unsaved_attempt');
   const full=handoffSourceDeck(attempt,sessionDeck);
   const completed=new Set(completedHandoffWords(id,attempt,full));
   const preferred=nextHandoffWord(id,attempt.state??{},full);
   const next=preferred&&!completed.has(preferred)?preferred:
    full.find(wordId=>!completed.has(wordId))??null;
   if(!full.length)throw Error('empty_attempt');
   const extras={
    ...(Number.isSafeInteger(sessionBatch)?{batch:sessionBatch}:{}),
    from:id,cursor:next??'end'
   };
   await ctx.navigate(gameURL(nextGame,selected,folder,pack,extras));
  }catch{
   if(!roundLife?.signal.aborted)game.prepend(h('p',{role:'alert',class:'text-sm text-band-bad','data-game-switch-error':''},
    ctx.locale==='uz'?'Davom etish uchun natijani saqlab bo‘lmadi. Qayta urinib ko‘ring.':'Could not save this position. Please try again.'));
  }finally{switching=false;if(!roundLife?.signal.aborted)renderSwitcher();}
 }
 async function load({newRound=false,continuation=null}={}){
  const current=++sequence;roundLife?.abort();roundLife=new window.AbortController();
  const roundSignal=anySignal([signal,roundLife.signal]);
  attempt=null;sessionDeck=[];sessionBatch=null;pendingSave=Promise.resolve(true);sectionData=null;verifiedSectionWords=new Set();
  switching=false;busyAnswers=0;groupEnded=false;renderHead(null,true);
  renderSections();
  switcher.replaceChildren();
  game.replaceChildren(h('p',{class:'card p-4 text-sm text-ink-500',role:'status','aria-busy':'true'},dict.common.loading));
  try{
   const query=setQuery(selected,folder,pack);
   const options={signal:roundSignal,timeoutMs:12000};
   let data,handoff=null,initialGroup=null;
   if(sectionedSet()){
    const section=await request('/api/vocabulary/games?'+query+'&game='+id+'&batches=1'+(batch!==null?'&batch='+batch:''),options);
    if(roundSignal.aborted||current!==sequence)return;
    if(Array.isArray(section.batches)&&Number.isSafeInteger(section.batchIndex)){
     sectionData=section;batch=section.batchIndex;address();
     verifiedSectionWords=new Set(section.completedEntryIds??[]);
     initialGroup=section;renderSections();
    }
   }
   if(id&&from){
    const sourceScope={
     gameId:from,set:selected,
     ...selected==='folder'?{folderId:folder}:{},
     ...selected==='topic'?{topicPack:pack}:{},
     ...(from==='cards'||['topic','folder'].includes(selected))&&batch!==null?{batchIndex:batch}:{}
    };
    let source=await request('/api/vocabulary/games?'+params({...sourceScope,attempt:1}),options);
    if(!source.attempt&&from!=='cards'&&batch!==null){
     const {batchIndex,...legacyScope}=sourceScope;
     const legacy=await request('/api/vocabulary/games?'+params({...legacyScope,attempt:1}),options);
     if(legacy.attempt?.state?._handoff?.batchIndex===batch)source=legacy;
    }
    if(roundSignal.aborted||current!==sequence)return;
    if(!source.attempt)throw Error('handoff_source_missing');
    let full=handoffSourceDeck(source.attempt);
    const completed=completedHandoffWords(from,source.attempt,full);
    let section=sectionData;
    if(batch!==null){
     section??=await request('/api/vocabulary/games?'+query+'&game=cards&batches=1&batch='+batch,options);
     if(roundSignal.aborted||current!==sequence)return;
     const present=new Set(guardArray(section,'words').map(w=>w.id));
     full=full.filter(wordId=>present.has(wordId));
     if(!full.length)full=section.words.map(w=>w.id);
    }
    if(cursor==='end'){
     sessionDeck=full;sessionBatch=batch;groupEnded=true;attempt=null;
     renderHead(section??{total:full.length});
     game.replaceChildren(h('section',{class:'card flex flex-col gap-3 p-5','data-game-group-complete':'',role:'status'},
      h('h2',{class:'text-lg font-medium text-ink-900'},ctx.locale==='uz'?'Guruhdagi so‘zlar tugadi':'This word group is complete'),
      h('p',{class:'text-sm text-ink-500'},ctx.locale==='uz'
       ?'Bu guruhda qolgan so‘z yo‘q. Keyingi bo‘limni tanlang.'
       :'No words remain in this group. Choose the next section.'),
      !sectionData?h('a',{class:'btn-primary w-fit',href:gameURL('cards',selected,folder,pack,batch!==null?{batch}:{})},actionLabel(g.cards,'forward')):null));
     // This handoff has completed the whole section, including its earlier rounds.
     attempt={state:{_handoff:{sourceDeck:full,completed:full}}};
     renderSections();renderSwitcher();return;
    }
    if(!cursor||!full.includes(cursor)||completed.includes(cursor))throw Error('handoff_cursor_changed');
    handoff={sourceDeck:full,cursor,batchIndex:batch,completed:completed.filter(wordId=>full.includes(wordId))};
    if(id==='cards'){
     data=section??await request('/api/vocabulary/games?'+query+'&game=cards&batches=1'+(batch!==null?'&batch='+batch:''),options);
    }else{
     const ids=[cursor,...full.filter(wordId=>wordId!==cursor&&!handoff.completed.includes(wordId))].slice(0,24);
     if(!ids.length)throw Error('handoff_deck_empty');
     data=await request('/api/vocabulary/games?'+query+'&limit=24&game='+id+'&entryIds='+encodeURIComponent(ids.join(',')),options);
     if(!guardArray(data,'words').some(word=>word.id===cursor))throw Error('handoff_word_not_eligible');
    }
   }else if(sectionData){
    const complete=new Set(continuation?.completed??[]);
    data={...sectionData,words:sectionData.words.filter(word=>!complete.has(word.id)).slice(0,24)};
   }else{
    data=await request('/api/vocabulary/games?'+query+
     (id==='cards'?'&game=cards&batches=1'+(batch!==null?'&batch='+batch:'')
      :id?'&limit=24&random=1&game='+id:'&limit=1'),options);
   }
   if(roundSignal.aborted||current!==sequence)return;
   if(id==='cards'&&Number.isSafeInteger(data.batchIndex)){batch=data.batchIndex;address();}
   if(id&&!handoff&&!newRound){
    const saved=await request('/api/vocabulary/games?'+params({...scope(),attempt:1}),options);
    if(roundSignal.aborted||current!==sequence)return;
    attempt=saved.attempt??null;
    if(!attempt&&sectionData){
     const {batchIndex,...legacyScope}=scope();
     const legacy=await request('/api/vocabulary/games?'+params({...legacyScope,attempt:1}),options);
     const prior=legacy.attempt,present=new Set(sectionData.words.map(word=>word.id));
     if(prior&&Array.isArray(prior.deck)&&prior.deck.length&&prior.deck.every(wordId=>present.has(wordId))&&
        (prior.state?._handoff?.batchIndex===undefined||prior.state._handoff.batchIndex===batch)){
      const adopted=await request('/api/vocabulary/games',{method:'POST',body:{...scope(),action:'start',deck:prior.deck,
       state:mergeHandoffState(id,prior.state??{},sectionData.words.map(word=>word.id),batch)},signal:roundSignal,timeoutMs:12000});
      attempt=adopted.attempt;
     }
    }
    if(attempt&&sectionData){
     const present=new Set(sectionData.words.map(word=>word.id));
     if(!Array.isArray(attempt.deck)||attempt.deck.some(wordId=>!present.has(wordId)))attempt=null;
     else data={...sectionData,words:sectionData.words.filter(word=>attempt.deck.includes(word.id))};
    }else if(attempt&&id!=='cards'){
     data=await request('/api/vocabulary/games?'+query+'&limit=24&game='+id+
      (scheduledSet()?'&attemptId='+encodeURIComponent(attempt.attemptId):
       '&entryIds='+encodeURIComponent(attempt.deck.join(','))),options);
    }
   }
   if(roundSignal.aborted||current!==sequence)return;
   if(!id){renderHead(data);library(data);return;}
   if(!sectionData&&!handoff&&!attempt&&id!=='cards'&&['topic','folder'].includes(selected)){
    initialGroup=await request('/api/vocabulary/games?'+query+'&game=cards&batches=1',options);
    if(roundSignal.aborted||current!==sequence)return;
    const all=guardArray(initialGroup,'words').map(word=>word.id);
    // A matching game's source deck must remain in the same authored section.
    if(all.length){
     data=await request('/api/vocabulary/games?'+query+'&limit=24&game='+id+
      '&entryIds='+encodeURIComponent(all.slice(0,24).join(',')),options);
    }
   }
   let words=guardArray(data,'words');
   if(id==='cards'&&Array.isArray(attempt?.deck)){
    const currentIds=new Set(words.map(word=>word.id));
    const changingSet=['due','weak'].includes(selected);
    if((changingSet&&attempt.deck.length!==words.length)||attempt.deck.some(entry=>!currentIds.has(entry)))attempt=null;
   }
   if(attempt){
    const lookup=new Map(words.map(w=>[w.id,w]));
    if(!Array.isArray(attempt.deck)||attempt.deck.some(entry=>!lookup.has(entry)))throw Error('attempt_deck_changed');
    words=attempt.deck.map(entry=>lookup.get(entry));
   }
   sessionBatch=Number.isSafeInteger(data.batchIndex)?data.batchIndex:
    Number.isSafeInteger(attempt?.state?._handoff?.batchIndex)?attempt.state._handoff.batchIndex:
    Number.isSafeInteger(initialGroup?.batchIndex)?initialGroup.batchIndex:batch;
   sessionDeck=handoff?.sourceDeck??(initialGroup?initialGroup.words.map(w=>w.id):handoffSourceDeck(attempt,words.map(w=>w.id)));
   if(!words.length){
    renderHead(data);game.replaceChildren(h('p',{class:'card p-4 text-sm text-ink-500',role:'status','data-game-empty':''},
     data.total?g.noEligible:g.noWordsInSet));renderSections();renderSwitcher();return;
   }
   if(!attempt){
    const initial=handoff
     ?mergeHandoffState(id,id==='cards'
       ?{deck:[handoff.cursor,...handoff.sourceDeck.filter(wordId=>wordId!==handoff.cursor&&!handoff.completed.includes(wordId))],
         index:0,_handoff:{completed:handoff.completed}}
       :{_handoff:{completed:handoff.completed}},sessionDeck,sessionBatch)
     :initialGroup?mergeHandoffState(id,{...(continuation?{_handoff:{completed:continuation.completed}}:{})},sessionDeck,sessionBatch):{};
    const created=await request('/api/vocabulary/games',{method:'POST',body:{
     ...scope(),action:'start',deck:words.map(w=>w.id),state:initial
    },signal:roundSignal,timeoutMs:12000});
    if(roundSignal.aborted||current!==sequence)return;
    attempt=created.attempt;
   }
   if(handoff){from=null;cursor=null;address();}
   renderHead(data);
   const gameCtx={...ctx,signal:roundSignal};
   let saveQueue=Promise.resolve(true);
   const save=state=>{
    const nextState=mergeHandoffState(id,{...state,_handoff:{...attempt.state?._handoff,...state._handoff}},sessionDeck,sessionBatch);
    saveQueue=saveQueue.catch(()=>false).then(async()=>{
     if(roundSignal.aborted||current!==sequence)return false;
     const payload=await request('/api/vocabulary/games',{method:'POST',body:{
      ...scope(),action:'save',attemptId:attempt.attemptId,revision:attempt.revision,state:nextState
     },signal:roundSignal,timeoutMs:12000});
     if(roundSignal.aborted||current!==sequence)return false;
     attempt=payload.attempt;sessionDeck=handoffSourceDeck(attempt,sessionDeck);
     renderSections();
     return true;
    });
    pendingSave=saveQueue.catch(()=>false);return pendingSave;
   };
   const answer=async(entryId,submission)=>{
    busyAnswers++;renderSections();renderSwitcher();
    try{
     const result=await request('/api/vocabulary/games',{method:'POST',body:{
      entryId,set:selected,gameId:id,
      ...(scheduledSet()?{attemptId:attempt.attemptId}:{}),
      ...(id==='cards'||sectionData)&&Number.isSafeInteger(batch)?{batchIndex:batch}:{},
      ...selected==='folder'?{folderId:folder}:{},
      ...selected==='topic'?{topicPack:pack}:{},submission
     },signal:roundSignal,timeoutMs:12000});
     if(roundSignal.aborted)return null;
     if(sectionData&&result.correct===true&&result.verified===true&&!verifiedSectionWords.has(entryId)){
      verifiedSectionWords.add(entryId);
      const section=sectionData.batches.find(group=>group.index===batch);
      if(section){section.known=Math.min(section.count,(section.known??0)+1);section.complete=section.known===section.count;if(section.complete)completedExercise('vocabulary/'+id+'/'+batch);}
     }
     privateScope.invalidate('vocabulary:');if(result.awarded>0||result.revisionPoints>0)notifyLedger();
     return result;
    }catch{return null;}
    finally{busyAnswers=Math.max(0,busyAnswers-1);if(!roundSignal.aborted){renderSections();renderSwitcher();}}
   };
   const props={id,words,source:source(),marks:data.selfAssessments??{},answer,
    batches:data.batches,batchIndex:data.batchIndex,ordered:id==='cards'?!!handoff:true,
    progress:attempt.state??{},save,onRetry:restartAttempt,choiceWords:sectionData?.choiceWords??sectionData?.words,
    onBatch:next=>{batch=next;from=null;cursor=null;address();void load();}
   };
   if(id==='cards')flashcards(gameCtx,game,props);
   else if(id==='race')typingRace(gameCtx,game,props);
   else if(id==='match')matchingGame(gameCtx,game,props);
   else classicGame(gameCtx,game,props);
   renderSections();renderSwitcher();
  }catch(error){
   if(!signal.aborted&&current===sequence){
    if(id==='cards'&&['due','weak'].includes(selected)&&batch!==null&&['batch_not_found','batch_locked'].includes(error?.code)){
     batch=null;from=null;cursor=null;address();await load();return;
    }
    renderHead(null,false,true);
    game.replaceChildren(h('div',{class:'card flex items-center gap-3 p-4 text-sm text-band-bad',role:'alert'},
     h('p',{},error?.message==='handoff_word_not_eligible'
       ?ctx.locale==='uz'
        ?'Joriy so‘z bu o‘yinga mos emas. Boshqa o‘yinni tanlang yoki Flashcards’da davom eting.'
        :'This word is not supported by this game. Choose another game or continue in Flashcards.'
       :g.loadError),
      h('button',{type:'button',class:'btn-secondary','data-game-load-retry':'',
      onClick:()=>metaFailed?void init():void load()},dict.errorPage.retry)));
   }
  }
 }
 async function init(){renderHead(null,true);try{const [f,p]=await Promise.all([request('/api/vocabulary/folders',{signal}),request('/api/vocabulary/packs',{signal,fresh:true})]);if(signal.aborted)return;metaFailed=false;folders=guardArray(f,'folders');
  packs=guardArray(p,'packs').filter(x=>x.added===true).map(x=>({...x,label:typeof x.label==='object'?x.label[ctx.locale]??x.label.en:x.label}));
  folder=folders.some(x=>x.id===folder)?folder:folders[0]?.id??'';
  const requestedPack=pack;
  pack=packs.some(x=>x.id===pack)?pack:packs[0]?.id??'';
  if(selected==='topic'&&(requestedPack!==pack||!pack)){
   if(!pack)selected='due';
   batch=null;from=null;cursor=null;address();
  }
  await load();}catch{if(!signal.aborted){metaFailed=true;renderHead(null,false,true);game.replaceChildren(h('div',{class:'card flex items-center gap-3 p-4 text-sm text-band-bad',role:'alert'},h('p',{},g.loadError),h('button',{type:'button',class:'btn-secondary','data-game-load-retry':'',onClick:()=>void init()},dict.errorPage.retry)));}}}
 signal.addEventListener('abort',()=>{sequence++;roundLife?.abort();},{once:true});void init();
}

