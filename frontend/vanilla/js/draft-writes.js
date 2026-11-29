// One write queue per learner and document survives SPA route changes.
const queues=new Map();

export function writeDraft(key,write){
 const previous=queues.get(key);
 const next=(previous??Promise.resolve()).catch(()=>{}).then(write);
 queues.set(key,next);
 const cleanup=()=>{if(queues.get(key)===next)queues.delete(key);};
 next.then(cleanup,cleanup);
 return next;
}
