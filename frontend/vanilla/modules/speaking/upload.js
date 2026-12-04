/** Authenticated recording intent, bytes, and finalization with the shared upload lifecycle. */
import {api,ApiError} from '../../js/api-client.js';
import {startUpload} from '../../js/adapters/staff-final30/uploads.js';

export async function uploadRecording(file,attemptId,{signal,onProgress}={}){
 if(!file||!attemptId)throw Error('missing_upload');
 if(signal?.aborted)throw signal.reason;
 const handle=startUpload(file,{purpose:'speaking_recording',speakingAttemptId:attemptId,onProgress,verifySignature:false});
 const abort=()=>handle.cancel({discard:false});
 signal?.addEventListener('abort',abort,{once:true});
 if(signal?.aborted)abort();
 try{
  const result=await handle.promise;
  if(signal?.aborted)throw signal.reason;
  if(!result.ok)throw new ApiError(result.status??0,result.error);
  return {uploadId:result.uploadId,objectKey:result.objectKey};
 }finally{signal?.removeEventListener('abort',abort);}
}


/** Save a single answer as study-plan evidence using the normal private upload. */
export function practiceSubmission({promptId,part,file,durationMs}){
 let attemptId=null,uploaded=null,attached=false,saved=false;
 return {
  async submit(signal){
   if(saved)return;
   if(!attemptId){
    const data=await api.request('/api/speaking/attempts',{method:'POST',body:{promptId,part},signal});
    attemptId=data.attempt?.id;
    if(!attemptId)throw Error('missing_attempt');
   }
   const path='/api/speaking/attempts/'+encodeURIComponent(attemptId);
   uploaded??=await uploadRecording(file,attemptId,{signal});
   if(!attached){
    await api.request(path,{method:'PATCH',body:{uploadId:uploaded.uploadId,durationMs},signal});
    attached=true;
   }
   try{
    await api.request(path+'/submit?mode=practice',{method:'POST',body:{durationMs},signal});
   }catch(error){
    if(error.code!=='attempt_already_submitted')throw error;
   }
   saved=true;
  },
  discard(){
   if(attemptId&&!saved)void api.request('/api/speaking/attempts/'+encodeURIComponent(attemptId),
    {method:'DELETE',timeoutMs:5000}).catch(()=>{});
  }
 };
}
