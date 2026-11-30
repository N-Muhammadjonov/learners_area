import {ApiError} from '../api-client.js';import {uuid,examDTO} from './listening-v7.js';import {analysisDTO} from './listening-activity-v8.js';
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v),int=v=>Number.isSafeInteger(v)&&v>=0,str=v=>typeof v==='string'&&v.length<=20000,bad=()=>{throw new ApiError(502,'invalid_listening_v9');};
export function sectionDTO(v,{testId,attemptId}={}){
 if(!obj(v)||!uuid(v.testId)||testId&&v.testId!==testId||!str(v.title))bad();
 if(v.kind==='start'){if(attemptId||v.attemptId!==undefined)bad();return v;}
 if(!uuid(v.attemptId)||attemptId&&v.attemptId!==attemptId)bad();
 if(v.kind==='exercise'){if(typeof v.lexicalAssistance!=='boolean')bad();examDTO({...v,sectionMode:true});}
 else if(v.kind==='result'){analysisDTO({attempt:{id:v.attemptId,status:'completed',score:v.score,totalQuestions:v.total},test:{id:v.testId,title:v.title,transcript:null},section:true,questions:v.questions,answers:v.answers,materialBlocks:[]},v.attemptId);}
 else bad();
 return v;
}
export function generalCatalogueDTO(v){if(!obj(v)||!Array.isArray(v.cards)||typeof v.hasMore!=='boolean'||!int(v.total))bad();const seen=new Set();for(const c of v.cards){if(!obj(c)||!uuid(c.testId)||seen.has(c.testId)||!str(c.title)||!int(c.questionCount)||c.sectionNo!==null&&![1,2,3,4].includes(c.sectionNo)||c.durationSec!==null&&(!Number.isFinite(c.durationSec)||c.durationSec<0)||typeof c.started!=='boolean'||typeof c.completed!=='boolean'||c.lastScore!==null&&!int(c.lastScore)||c.lastTotal!==null&&!int(c.lastTotal)||c.lastScore!==null&&c.lastTotal!==null&&c.lastScore>c.lastTotal)bad();seen.add(c.testId);}return v;}
const paths={exam:'1',review:'2',script:'3',keyword1:'3',recall:'4',keyword2:'4',vocab:'5',mcq:'mcq',matching:'matching',completion:'completion',map:'map',retry:'retry'};
export function academicDTO(t,id){if(!obj(t)||t.testId!==id||!uuid(id)||!str(t.title)||!int(t.parts)||!int(t.questions)||t.minutes!==null&&!int(t.minutes)||typeof t.draft!=='boolean'||typeof t.transcriptAvailable!=='boolean'||!obj(t.progress)||!int(t.progress.completed)||!int(t.progress.total)||t.progress.completed>t.progress.total||!Array.isArray(t.activities))bad();if(t.progress.exam!==null&&(!obj(t.progress.exam)||t.progress.exam.score!==null&&!int(t.progress.exam.score)||t.progress.exam.total!==null&&!int(t.progress.exam.total)))bad();const seen=new Set();for(const a of t.activities){if(!obj(a)||!Object.hasOwn(paths,a.id)||a.path!==paths[a.id]||seen.has(a.id)||typeof a.complete!=='boolean'||a.latest!==null&&(!obj(a.latest)||a.latest.score!==null&&!int(a.latest.score)||a.latest.total!==null&&!int(a.latest.total)))bad();seen.add(a.id);}return t;}
