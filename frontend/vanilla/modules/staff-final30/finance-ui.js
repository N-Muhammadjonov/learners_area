import {el,listen} from '../../js/dom.js';
import {paymentMoney} from '../payments/format.js';

export const API='/api/staff/finance';
export const copy=ctx=>(uz,en)=>ctx.locale==='uz'?uz:en;
export const money=(ctx,n)=>Number.isSafeInteger(n)?paymentMoney(n,ctx.locale).replace(/ UZS$/,ctx.locale==='uz'?' so‘m':' UZS'):'—';
export const field=(name,node)=>el('label',{class:'fn-field'},el('span',{},name),node);
export const input=(type,props={})=>el('input',{class:'input',type,required:true,...props});
export const option=(value,label)=>el('option',{value},label);
export const select=(...options)=>el('select',{class:'input'},options);
export const box=(cls,...kids)=>el('div',{class:'fn-'+cls},kids);

const icons={
 reload:'M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 14-1l1 5M4 12l1 5a8 8 0 0 0 14-1',
 calendar:'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 2v4m10-4v4M3 10h18',
 arrow:'M5 12h14m-5-5 5 5-5 5',
 download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 filter:'M4 6h16M7 12h10M10 18h4',
 add:'M5 12h14M12 5v14', close:'M6 6l12 12M6 18L18 6',
 bulk:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
 bill:'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1zM15 9h-4a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3H9m3-8v2m0 6v2',
 debt:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7v6m0 4v-.3',
 wallet:'M19 8V5a1 1 0 0 0-1-1H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h14V8H6A3 3 0 0 1 3 6m17 6h-4a2 2 0 0 0 0 4h4',
 card:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M2 10h20M6 15h3',
 message:'M20 11v6a2 2 0 0 1-2 2H8l-5 3V7a2 2 0 0 1 2-2h6m7-3 1.5 3.5L23 7l-3.5 1.5L18 12l-1.5-3.5L13 7l3.5-1.5zM7 11h5M7 15h8',
 up:'m3 17 6-6 4 4 8-9m-6 0h6v6',down:'m3 7 6 6 4-4 8 9m-6 0h6v-6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
};
export function icon(key){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:17,height:17,fill:'none',stroke:'currentColor',
  'stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 path.setAttribute('d',icons[key]);svg.append(path);return svg;
}
export function action(ctx,label,click,{symbol,primary=false,...attrs}={}){
 const node=el('button',{type:'button',class:'fn-button'+(primary?' fn-primary':''),...attrs},symbol?icon(symbol):null,label);
 if(click)listen(node,'click',click,ctx.signal);
 return node;
}
export function metric(ctx,label,value,hint,symbol,color){
 return el('div',{class:'fn-metric fn-'+color},box('metric-head',label,el('span',{},icon(symbol))),
  el('strong',{},money(ctx,value)),hint?el('small',{},hint):null);
}
export function person(row,subtitle){
 const name=row.name||'—';
 return box('person',el('span',{class:'fn-avatar','aria-hidden':'true'},name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()),
  el('div',{},el('b',{},name),subtitle?el('small',{},subtitle):null));
}
export function table(type,headers,items){
 const cells=(values,head)=>values.map((v,i)=>el('div',{role:head?'columnheader':'cell','data-title':headers[i]},v));
 return el('div',{class:'fn-table fn-'+type,role:'table','aria-label':headers.join(' · ')},
  el('div',{class:'fn-row fn-head',role:'row'},cells(headers,true)),
  items.map(values=>el('article',{class:'fn-row',role:'row'},cells(values,false))));
}
export function loading(ctx){
 return el('div',{class:'fn-pending',role:'status','aria-label':ctx.dict.common.loading},[1,2,3].map(()=>el('div',{})));
}
export function empty(message,symbol='bill'){
 return box('empty',icon(symbol),el('p',{},message));
}
export function modal(ctx,title,description,body){
 const close=action(ctx,'',()=>dialog.close(),{symbol:'close','aria-label':copy(ctx)('Yopish','Close')});
 const dialog=el('dialog',{class:'fn-dialog','aria-label':title},box('dialog-head',el('div',{},el('h2',{},title),el('p',{},description)),close),body);
 listen(dialog,'cancel',event=>{if(close.disabled)event.preventDefault();},ctx.signal);
 dialog.busy=value=>{close.disabled=value;};
 // Close once the confirmation has played. No waiting when motion is disabled.
 dialog.showResult=async()=>{
  const mark=dialog.querySelector('[data-task-state=ready] .la-task-mark');
  const check=mark?.getAnimations?.().find(a=>a.animationName==='la-task-check');
  if(check)await check.finished.catch(()=>{});
 };
 return dialog;
}
