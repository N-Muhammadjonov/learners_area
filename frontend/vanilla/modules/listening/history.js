import {el} from '../../js/dom.js';
import {viewData} from '../../js/adapters/frontend.js';
import {historyDTO} from '../../js/adapters/listening-v10.js';
import {render} from '../../js/generated/views/listening-history.js';
import {RegionFailureNotice} from '../shared/presentation.js';

export function mount(context){
 const {root,url,dict,signal,session}=context;
 const host=el('div',{'data-native-view':'listening-history'});
 root.append(host);
 async function load(){
  if(signal.aborted||host.getAttribute('aria-busy')==='true')return;
  host.setAttribute('aria-busy','true');
  host.replaceChildren(el('div',{class:'la-history-pending',role:'status'},dict.common.loading));
  try{
   const raw=await viewData(url.pathname+url.search,signal);
   if(signal.aborted)return;
   const {rows}=historyDTO(raw,session.user.id);
   host.replaceChildren(render({dict,context,rows}));
  }catch{
   if(!signal.aborted)host.replaceChildren(RegionFailureNotice({region:'listening-history',
    message:dict.auth.errorServer,retryLabel:dict.globalDictionary.retry,refresh:load}));
  }finally{if(!signal.aborted)host.setAttribute('aria-busy','false');}
 }
 void load();
}
