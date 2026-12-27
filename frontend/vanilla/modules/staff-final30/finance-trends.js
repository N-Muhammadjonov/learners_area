import {el,listen} from '../../js/dom.js';
import {api} from '../../js/api-client.js';
import {API,action,box,copy,loading,money} from './finance-ui.js';

function svgElement(tag,attrs){
 const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 return node;
}
export function trends(ctx,overview=false){
 const t=copy(ctx),target=box('chart-body'),panel=overview?el('section',{class:'mw-chart'},target):el('details',{class:'fn-panel'},
  el('summary',{},t('Oylik tushum dinamikasi','Monthly collections')),target);
 let ticket=0,range,line=false;
 const keys=['cash','bank','provider'],labels=[t('Naqd','Cash'),t('Karta / bank','Card / bank'),t('Provayder','Provider')];
 const colors=['#315eff','#03bcd1','#8854ed'];
 function render(rows){
  const total=row=>keys.reduce((s,k)=>s+row[k],0);
  const sum=rows.reduce((v,row)=>v+total(row),0),max=Math.max(1,...rows.map(total));
  const switcher=(mode,title)=>action(ctx,title,()=>{line=mode;render(rows);},{'aria-pressed':String(line===mode)});
  const graph=box('bars'),active=el('p',{class:'fn-tooltip','aria-live':'polite'});
  if(line){
   const svg=svgElement('svg',{viewBox:'0 0 600 170',preserveAspectRatio:'none','aria-hidden':'true'});
   for(const [i,k] of [...keys,'total'].entries()){
    const points=rows.map((r,n)=>(n*100+50)+','+(164-158*(k==='total'?total(r):r[k])/max));
    svg.append(svgElement('polyline',{points:points.join(' '),fill:'none',stroke:colors[i]??'#0abb84','stroke-width':3,'stroke-linejoin':'round'}));
   }
   graph.append(svg);
  }
  const months=t('Yan Fev Mar Apr May Iyn Iyl Avg Sen Okt Noy Dek','Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec').split(' ');
  rows.forEach((r,n)=>{
   const desc=r.month+' · '+money(ctx,total(r))+' — '+keys.map((k,i)=>labels[i]+' '+money(ctx,r[k])).join(' · ');
   const mark=()=>{active.textContent=desc;};
   const button=action(ctx,[box('columns',line?null:[el('i',{style:{height:(total(r)*100/max)+'%',background:'#08ba82'}}),keys.map((k,i)=>el('i',{style:{height:(r[k]*100/max)+'%',background:colors[i]}}))]),
    months[Number(r.month.slice(-2))-1]],mark,{class:'fn-month','aria-label':desc});
   for(const event of ['pointerenter','focus'])listen(button,event,mark,ctx.signal);
   graph.append(button);if(n===rows.length-1)mark();
  });
  const ring=box('ring',el('strong',{},el('small',{},t('Jami','Total')),money(ctx,sum))),slices=[],legend=box('legend');
  let angle=0;
  keys.forEach((k,i)=>{
   const value=rows.reduce((v,r)=>v+r[k],0),share=sum?100*value/sum:0;
   slices.push(colors[i]+' '+angle+'% '+(angle+share)+'%');angle+=share;
   legend.append(box('split',el('i',{style:{background:colors[i]}}),labels[i],el('b',{},money(ctx,value)+' · '+Math.round(share)+'%')));
  });
  if(sum)ring.style.background='conic-gradient('+slices.join(',')+')';
  const heading=(title,detail)=>el('div',{},el('h3',{},title),el('p',{class:'fn-muted'},detail));
  const tags=box('keys', [t('Jami','Total'),...labels].map((label,i)=>el('span',{},el('i',{style:{background:i?colors[i-1]:'#08ba82'}}),label)));
  target.replaceChildren(box('trend',box('split',heading(t('Oylik tushum','Monthly collections'),t('So‘nggi 6 oy','Last 6 months')),box('chips',
   switcher(false,t('Ustun','Bars')),switcher(true,t('Grafik','Lines'))),overview?el('a',{href:'/app/management/finance?view=payments'},t('Moliya →','Finance →')):null),tags,graph,active),
    box('mix',heading(t('Tushum tarkibi','Payment breakdown'),t('So‘nggi 6 oy bo‘yicha','Across the last 6 months')),ring,legend));
 }
 async function load(){
  const seq=++ticket;
  target.replaceChildren(loading(ctx));
  try{
   const data=await api.request(API+'/register?'+new URLSearchParams({...range,view:'trends'}),{signal:ctx.signal,fresh:true});
   if(!ctx.signal.aborted&&seq===ticket)render(data.items);
  }catch{
   if(!ctx.signal.aborted&&seq===ticket)target.replaceChildren(action(ctx,t('Qayta urinish','Retry'),load));
  }
 }
 listen(panel,'toggle',()=>{if(panel.open)void load();},ctx.signal);
 return {panel,refresh(dates){range=dates;if(overview||panel.open)void load();}};
}
