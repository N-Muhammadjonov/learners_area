import {h,fragment} from '../../js/native.js';
import {rewardBadge} from '../shared/coin-reward.js';
import {sectionLinks} from './section-header.js';
import {render as sectionNav} from '../../js/generated/module-section-nav.js';
import {render as sectionHeading} from '../../js/generated/listening-section-heading.js';
/** Native counterpart of the three source layouts used by existing candidates.
 * Links to unimplemented sections remain real URLs, NOT completed destinations. */
export function moduleLayout(context,children){const {url,dict,signal,navigate}=context,module=url.pathname.split('/')[2];if(!['listening','reading','grammar','vocabulary'].includes(module))return fragment({children});
 const refs={current:[]},nav=sectionNav({module,label:dict.nav[module],links:sectionLinks(module,dict,context.uiLocale??context.locale),pathname:url.pathname,query:url.searchParams,refs});
 if(nav){refs.current=[...nav.querySelectorAll('a')];nav.addEventListener('click',e=>{if(signal.aborted||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;const a=e.target.closest?.('a[href]');if(!a||a.target||a.hasAttribute('download'))return;e.preventDefault();void navigate(a.getAttribute('href'),{scroll:false});});}
 const rewardKind=url.pathname==='/app/reading/academic'?'academicReading':
  url.pathname==='/app/listening/tests'?'listeningTest':module;
 const showReward=!url.pathname.endsWith('/history')&&(module==='vocabulary'||url.searchParams.get('tab')!=='history')&&!['/app/reading/articles','/app/reading/question-types'].includes(url.pathname);
 const titles=module==='listening'?Object.fromEntries(['lessons','mcq'].map(k=>[k,dict.listening[k==='mcq'?'mcqProgram':k].title])):null;
 return h('div',{className:'mx-auto flex w-full min-w-0 max-w-none flex-col gap-5','data-module-layout':module},titles?sectionHeading({titles,pathname:url.pathname}):null,nav,showReward?rewardBadge(context,rewardKind):null,children);
}
