import {createApi} from './api-client.js';
import {TTL_MS,markLandingPlanIntent,clearLandingPlanIntent} from './plan-entry-intent.js';

export const PUBLIC_LEVEL_KEY='la:level-check:v1';
const hintApi=createApi();
const imports=new Map();

export function clearPublicLevelHint(){
 try{sessionStorage.removeItem(PUBLIC_LEVEL_KEY);}catch{}
 // Discard unbound leftovers from the previous cross-tab implementation.
 try{localStorage.removeItem(PUBLIC_LEVEL_KEY);}catch{}
 clearLandingPlanIntent();
}

export function stagePublicLevelHint(data){
 clearPublicLevelHint();
 try{
  const raw=JSON.stringify(data);
  if(new TextEncoder().encode(raw).byteLength<=4096){
   sessionStorage.setItem(PUBLIC_LEVEL_KEY,raw);
   if(sessionStorage.getItem(PUBLIC_LEVEL_KEY)===raw&&markLandingPlanIntent())return true;
  }
 }catch{}
 clearPublicLevelHint();
 return false;
}

function readHint(storage){
 const raw=storage?.getItem(PUBLIC_LEVEL_KEY);
 if(!raw)return;
 const remove=()=>{if(storage.getItem(PUBLIC_LEVEL_KEY)===raw)storage.removeItem(PUBLIC_LEVEL_KEY);};
 if(new TextEncoder().encode(raw).byteLength>4096){remove();return;}
 let data;try{data=JSON.parse(raw);}catch{remove();return;}
 const age=Date.now()-Date.parse(data?.created_at);
 if(data?.version!==1||data.source!=='public-level-check'||!Number.isFinite(age)||age < -60000||age>=TTL_MS||
    !Array.isArray(data.raw_answers)||data.raw_answers.length!==17){remove();return;}
 return {raw,data,remove};
}

// Bind on the first authenticated session. Reading the draft never writes a profile.
export function publicStudyDefaults(user){
 try{
  const hint=readHint(sessionStorage);
  if(!hint)return;
  const {data}=hint;
  if(!user?.id||!['owner','student'].includes(user.role)||(data.account_id&&data.account_id!==user.id)){
   clearPublicLevelHint();return;
  }
  if(!data.account_id){
   data.account_id=user.id;
   sessionStorage.setItem(PUBLIC_LEVEL_KEY,JSON.stringify(data));
  }
  const values={};
  if([30,45,60,90,120].includes(data.daily_minutes))values.dailyStudyMinutes=data.daily_minutes;
  if([5.5,6,6.5,7,7.5,8,8.5,9].includes(data.goal_band))values.targetBand=data.goal_band;
  if(['A1','A2','B1','B2','C1','C2'].includes(data.level))values.currentLevel=data.level;
  const date=data.exam_date;
  if(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&
     new Date(date).toISOString().slice(0,10)===date&&date>=new Date().toISOString().slice(0,10))values.examDate=date;
  return values;
 }catch{return;}
}

// Only include a complete, unexpired test for the account that confirmed the form.
// The server grades the raw choices. No derived scores or client estimates are sent.
export function onboardingAssessment(userId){
 try{
  const hint=readHint(sessionStorage);
  if(!hint||!userId||hint.data.account_id!==userId)return;
  const {version,source,created_at,account_id,raw_answers}=hint.data;
  if(raw_answers.some(row=>!Number.isInteger(row?.answer)||row.answer<0))return;
  return {body:{version,source,created_at,account_id,raw_answers},remove:hint.remove};
 }catch{return;}
}

// Compatibility with the separate import endpoint and in-flight legacy submissions.
export async function consumePublicLevelHint(client=hintApi,storage,confirmedId){
 try{
  // Profile reads can wait for a confirmed import but must never initiate one.
  if(!storage&&!confirmedId){
   await Promise.allSettled(imports.values());
   return;
  }
  const hint=readHint(storage??sessionStorage);
  if(!hint)return;
  const {data,raw,remove}=hint;
  if(data.account_id!==confirmedId){remove();return;}
  if(imports.has(raw))return imports.get(raw);
  const request=client.request('/api/study-plan/monthly/sequence/level/landing/import',{method:'POST',body:data})
   .then(remove,error=>{if(error?.status===400||error?.status===409)remove();})
   .finally(()=>imports.delete(raw));
  imports.set(raw,request);
  await request;
 }catch{} // Optional storage or network failure cannot undo a saved profile.
}
