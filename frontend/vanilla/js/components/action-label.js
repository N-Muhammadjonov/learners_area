import {h} from '../native.js';

// Directional actions opt in when rendered. No copying form controls, listening
// for page mutations or changing the accessible name on hover.
export const accountSymbols={
  login:'M13 3h5a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-5M3 12h12m-5-5 5 5-5 5',
  register:'M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1m3-13v6m-3-3h6'
};
const artwork={
  ...accountSymbols,
  forward:'M4 12h16m-6-6 6 6-6 6',
  enter:'M5 19 19 5M6 5h13v13',
  plane:'M21 3 3 10l7 3 3 8 8-18ZM10 13 21 3',
  spark:'M10 3c.5 6 2.5 8 8 9-5.5.7-7.5 3-8 9-.7-6-2.5-8.3-8-9 5.5-1 7.3-3 8-9ZM19 2v6m-3-3h6',
  gift:'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C4 9 4 3 7.5 3 10 3 12 6 12 9Zm0 0c8 0 8-6 4.5-6C14 3 12 6 12 9Z',
  history:'M3 4v6h6M3.5 10a9 9 0 1 1 .9 7M12 7v5l3 2'
};
export function actionLabel(label,icon){
 const mark=icon&&h('svg',{class:'la-action-icon',viewBox:'0 0 24 24',width:20,height:20,
  'aria-hidden':'true',focusable:'false',stroke:'currentColor','stroke-width':1.85,
  'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'},h('path',{d:artwork[icon]}));
 return h('span',{class:'la-action-label','data-symbol':icon},
  h('span',{class:'la-action-window'},h('span',{class:'la-action-track'},
   h('span',{},label),h('span',{'aria-hidden':'true','data-face':label}))),mark);
}
