import {speakAmerican} from '../shared/pronunciation.js';
import {h} from './shared.js';
export {h};
export const shuffle=items=>{const out=[...items];for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;};
export const normalizeGameAnswer=value=>String(value??'').toLowerCase().replace(/[‘’ʻʼ`´′]/g,"'").replace(/[^a-z0-9' ]+/g,' ').replace(/\s+/g,' ').trim();
export const acceptsAnswer=(word,value)=>{const text=normalizeGameAnswer(value);return !!text&&[word.term,...word.acceptedTranslations??[]].some(x=>normalizeGameAnswer(x)===text);};
export function gameTimers(ctx){const ids=new Set(),set=ctx.gameSetTimeout??window.setTimeout.bind(window),clear=ctx.gameClearTimeout??window.clearTimeout.bind(window);let epoch=0;
 const cancel=()=>{epoch++;for(const id of ids)clear(id);ids.clear();};ctx.signal.addEventListener('abort',cancel,{once:true});return {later(fn,ms){const current=epoch;const id=set(()=>{ids.delete(id);if(!ctx.signal.aborted&&current===epoch)fn();},ms);ids.add(id);return id;},cancel};}
export const gameButton=(label,action,attrs={})=>h('button',{type:'button',class:'btn-secondary',...attrs,onClick:action},label);
export function gameFrame(ctx,id,counter,children,compact=false){const g=ctx.dict.vocabulary.games;return h('div',{'data-game-frame':'',class:`card flex flex-col gap-3 p-4 ${compact?'game-frame--compact':''}`},h('div',{class:'flex flex-wrap items-center justify-between gap-2'},h('h2',{class:'text-sm font-medium text-ink-900'},g[id]),h('span',{class:'text-xs text-ink-500'},counter)),h('p',{class:'text-xs text-ink-500'},g[id+'Hint']),h('p',{class:'text-xs text-ink-300'},g.casualNote),children);}
export function repeatMissedButton(ctx,missed,restart){
 if(!missed.length)return null;
 const label=ctx.locale==='uz'?'Xato qilingan so‘zlarni takrorlash':'Repeat missed words';
 return gameButton(`${label} (${missed.length})`,()=>restart(missed),{'data-game-repeat-missed':''});
}
export function gameResult(ctx,correct,total,restart,missed=[],repeat){const g=ctx.dict.vocabulary.games;return h('div',{'data-game-result':'',class:'mt-3 flex flex-wrap items-center justify-between gap-2 rounded-sm bg-paper-sunken p-3'},h('span',{class:'text-sm text-ink-900'},`${g.result}: ${correct} ${g.resultLine} ${total}`),h('div',{class:'flex flex-wrap gap-2'},repeatMissedButton(ctx,missed,repeat),gameButton(g.again,restart)));}
export function pronounceButton(ctx,word){const g=ctx.dict.vocabulary.games;const b=gameButton('',event=>{event.stopPropagation();speakAmerican(word,{rate:.77});},{class:'flashcard-pronounce','data-flashcard-pronounce':'','aria-label':g.pronounce+': '+word,title:g.pronounce+': '+word});b.append(h('svg',{'aria-hidden':'true',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round'},h('path',{d:'M11 5 6 9H3v6h3l5 4V5Z'}),h('path',{d:'M15.5 8.5a5 5 0 0 1 0 7'}),h('path',{d:'M19 5a10 10 0 0 1 0 14'})));return b;}
