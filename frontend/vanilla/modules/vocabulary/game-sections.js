import {h,gameButton} from './game-common.js';
import {vocabularyCopy,fillCopy} from './copy.js';

export function practiceRoundComplete(game,state={}) {
 if(game==='match')return Array.isArray(state.left)&&state.left.length>0&&
  state.left.every(id=>state.matched?.includes(id));
 if(game==='race')return state.finished===true;
 return Array.isArray(state.deck)&&state.deck.length>0&&state.index>=state.deck.length;
}

export function practiceSectionPanel(ctx,{groups,index,busy,onSelect}) {
 const copy=vocabularyCopy(ctx),uz=ctx.locale==='uz';
 return h('aside',{class:'flashcard-batches vocabulary-practice-sections','data-game-sections':'','aria-label':copy.batches},
  h('h3',{},copy.batches),
  h('p',{class:'vocabulary-section-note'},uz?'O‘yinlardagi to‘g‘ri javoblar':'Correct answers across games'),
  sectionList());

 function sectionList(){
  return h('ol',{class:'flashcard-batch-list'},groups.map(group=>h('li',{},
   gameButton([
    h('strong',{},group.label||fillCopy(copy.batch,{n:group.index+1})),
    h('span',{},group.count===0?(uz?'Bu o‘yinga mos so‘z yo‘q':'No eligible words for this game'):
     `${group.known??0} / ${group.count} · ${uz?'to‘g‘ri ishlangan':'answered correctly'}`),
    h('span',{'aria-hidden':'true'},group.complete?'✓':'→')
   ],()=>onSelect(group.index),{
    class:'flashcard-batch-button','data-game-batch':group.index,
    'aria-current':group.index===index?'step':null,disabled:busy||group.count===0
   })
  )));
 }
}
