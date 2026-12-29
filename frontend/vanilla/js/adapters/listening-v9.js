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
