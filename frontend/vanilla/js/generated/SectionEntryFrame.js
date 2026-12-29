import {h} from '../native.js';

/** One non-interactive placeholder. The shell already owns the real tabs,
 * breadcrumbs and heading. No previous account or lesson data is copied here. */
export function SectionEntryFrame({routeKey,frame,privateBoundary=false,stalled=false,slowMessage,retryLabel,onRetry}) {
    return h('section', {
        className:'la-entry',role:'status','aria-live':'polite','aria-atomic':'true','aria-busy':'true',
        'data-entry-frame':true,'data-section-entry-frame':routeKey,
        'data-private-loading-boundary':privateBoundary?'true':undefined
    },
    h('span',{className:'sr-only'},frame.title),
    h('div',{'aria-hidden':'true','data-entry-region':frame.shape,'data-async-loading':'entry-'+frame.shape},
        h('div',{className:'la-entry-track'},h('span',{})),
        h('div',{className:'la-entry-grid'},[0,1,2].map(()=>h('div',{className:'la-entry-panel'},
            h('i',{}),h('span',{}),h('span',{})))),
        h('div',{className:'la-entry-table'},[0,1,2].map(()=>h('div',{},
            h('i',{}),h('span',{}),h('span',{}))))),
    stalled&&slowMessage&&retryLabel&&onRetry&&h('div',{role:'alert','data-entry-retry':true},
        h('span',{},slowMessage),h('button',{type:'button',className:'btn-secondary',onClick:onRetry},retryLabel)));
}
