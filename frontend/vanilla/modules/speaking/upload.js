/** Authenticated recording intent, bytes, and finalization with the shared upload lifecycle. */
import {ApiError} from '../../js/api-client.js';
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
