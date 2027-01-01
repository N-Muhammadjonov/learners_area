import {installDialogs} from './dialog-behavior.js';
import {rememberControlAction} from './control-help.js';
/** No untrusted HTML interpolation. Event handlers belong to a view AbortSignal. */
export function el(tag, attrs={}, ...children) {
 if(tag==='dialog')installDialogs(document);
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)){
  if(value==null||value===false)continue;
  if(key==='class')node.className=value;
  else if(key==='text')node.textContent=value;
  else if(key==='style')Object.assign(node.style,value);
  else node.setAttribute(key,value===true?'':String(value));
 }
 for(const child of children.flat(Infinity))if(child!=null)node.append(child instanceof Node?child:document.createTextNode(String(child)));
 return node;
}
const routeListeners=new WeakMap();
const collected=new FinalizationRegistry(({entries,entry})=>entries.delete(entry));

export function listen(node,event,fn,signal){
 if(signal?.aborted)return;
 node.addEventListener(event,fn);
 rememberControlAction(node,event,fn);
 if(!signal)return ()=>node.removeEventListener(event,fn);
 let entries=routeListeners.get(signal);
 if(!entries){
  entries=new Set();
  routeListeners.set(signal,entries);
  signal.addEventListener('abort',()=>{
   for(const entry of entries){
    const target=entry.node.deref(),listener=entry.fn.deref();
    if(target&&listener)target.removeEventListener(entry.event,listener);
    collected.unregister(entry);
   }
   entries.clear();
  },{once:true});
 }
 const entry={node:new WeakRef(node),fn:new WeakRef(fn),event};
 entries.add(entry);
 collected.register(node,{entries,entry},entry);
 return ()=>{
  node.removeEventListener(event,fn);
  entries.delete(entry);
  collected.unregister(entry);
 };
}
