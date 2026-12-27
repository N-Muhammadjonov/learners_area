// The browser rotates IDs only. Content comes from one validated form at a time.
const names={g:'grammar',v:'vocabulary',r:'reading',l:'listening',u:'use'};
const levels=['A1','A2','B1','B2','C1','C2'];
const questions=levels.flatMap((level,l)=>Object.entries(names).flatMap(([s,skill])=>
 Array.from({length:5},(_,n)=>({id:level+'-'+skill+'-'+(n+1),l,s,size:s==='l'&&l>=3?3:4}))));
export const bank=new Map(questions.map(q=>[q.id,q]));
export const rotationKey='la:placement-rotation:v1';
const counts=[2,3,3,3,3,3];
const skills=['g','v','r','l','u'];

export function shuffle(items){
 const out=items.slice();
 const random=globalThis.crypto?.getRandomValues?.(new Uint32Array(out.length));
 for(let i=out.length-1;i>0;i--){
  const j=Math.floor((random?random[i]/2**32:Math.random())*(i+1));
  [out[i],out[j]]=[out[j],out[i]];
 }
 return out;
}

// Each row is one level. In every column A2–C2 cover all five skills.
// Taking three columns gives three of each skill, plus two different A1
// skills. The 25 IDs of a level must all appear before any can recur.
function newQueues(){
 const columns=shuffle(skills);
 const offsets=[0,...shuffle([0,1,2,3,4])];
 const starter=shuffle(skills);
 return counts.map((_,level)=>{
  const pools=Object.fromEntries(skills.map(s=>[s,shuffle(questions
    .filter(q=>q.l===level&&q.s===s).map(q=>q.id))]));
  return Array.from({length:25},(_,col)=>{
   const skill=level===0?starter[col%5]:columns[(col+offsets[level])%5];
   return pools[skill].pop();
  });
 });
}

function valid(rows){
 if(!Array.isArray(rows)||rows.length!==counts.length)return false;
 if(!rows.every((row,l)=>Array.isArray(row)&&row.length===25&&new Set(row).size===25&&
    row.every(id=>bank.get(id)?.l===l)))return false;
 const skill=id=>bank.get(id).s;
 return rows[0].every((id,k)=>skill(id)!==skill(rows[0][(k+1)%25])&&
   new Set(rows.slice(1).map(row=>skill(row[k]))).size===5);
}

// Keep only the rotation of question IDs between visits. Answers and play
// counts belong to the existing tab draft. Resuming never advances a queue.
export function createPlacementDraw(){
 let memory,volatile=false;
 return function draw(){
  let rows=memory;
  try{
   const saved=!volatile&&JSON.parse(localStorage.getItem(rotationKey));
   if(valid(saved))rows=saved;
  }catch{/* Storage may be denied in a private tab. */}
  rows??=newQueues();
  const chosen=rows.flatMap((row,l)=>{
   const ids=row.splice(0,counts[l]);
   row.push(...ids);
   return ids;
  });
  memory=rows;
  try{localStorage.setItem(rotationKey,JSON.stringify(rows))}catch{volatile=true}
  return shuffle(chosen).map(id=>bank.get(id));
 };
}

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function requestForm(qs,answers,signal){
 const body=answers?{raw_answers:qs.map((q,n)=>({id:q.id,answer:q.o[answers[n]]?.k??-1}))}
                   :{ids:qs.map(q=>q.id)};
 const response=await fetch('/api/study-plan/monthly/sequence/level/landing/attempt',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal,cache:'no-store'
 });
 if(!response.ok)throw Error('placement_unavailable');
 const data=await response.json();
 const items=answers?data.review:data.questions;
 if(!Array.isArray(items)||items.length!==17)throw Error('invalid_placement');
 return qs.map((q,n)=>{
  const item=items[n];
  if(item?.id!==q.id)throw Error('invalid_question_id');
  if(answers){
   if(typeof item.correct!=='boolean')throw Error('invalid_grade');
   const key=item.answer??(item.correct?q.o[answers[n]].k:-1);
   if(!Number.isInteger(key)||key< -1||key>=q.o.length||
      (key<0&&!answers.includes(-1)))throw Error('invalid_review');
   return {...q,key,why:item.why??'',o:q.o.map(o=>({...o,ok:o.k===key}))};
  }
  if(!item.q||item.options?.length!==q.o.length)throw Error('invalid_choices');
  let x='';
  if(q.s==='r'){
   if(!item.passage)throw Error('missing_passage');
   x=escape(item.passage);
  }
  if(q.s==='l'){
   if(item.clip===q.id||/^[012]$/.test(item.clip))x='/modules/ascent/assets/audio/'+item.clip+'.mp3';
   else if(/^\/api\/study-plan\/monthly\/sequence\/level\/landing\/audio\/\d+$/.test(item.audio))x=item.audio;
   else throw Error('invalid_audio');
  }
  return {...q,q:escape(item.q),x,o:q.o.map(o=>({...o,t:escape(item.options[o.k])}))};
 });
}
