import {withOverlays} from './i18n/with-overlays.js';
import {accountResult} from './adapters/account.js';
import {api,ApiError} from './api-client.js';
export function cookie(name){return document.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);}
// The server's teaching-language field accepts only Uzbek / English.
// Russian is a device-level UI preference and never changes the course language.
const uiKey='la:lang:v12';
export function readPreferences(){
 const theme=cookie('la_theme')==='night'?'night':'day';
 let locale=cookie('la_locale')==='en'?'en':'uz';
 try{if(localStorage.getItem(uiKey)==='ru')locale='ru';}catch{}
 return {theme,locale};
}
let russian;
export async function dictionary(locale){
 const base=locale==='ru'||locale==='en'?'en':'uz';
 const dict=withOverlays((await import(`./i18n/${base}.js`)).default,base);
 if(locale!=='ru')return dict;
 if(!russian){
  const {default:strings}=await import('./i18n/ru.js');
  russian={...dict};
  for(const [key,value] of Object.entries(strings))russian[key]={...dict[key],...value};
 }
 return russian;
}
export async function setPreference(key,value,signal){
 if(key==='locale'&&value==='ru'){
  if(signal?.aborted)return;
  localStorage.setItem(uiKey,'ru');
  return;
 }
 if(!({theme:['day','night'],locale:['uz','en']}[key]??[]).includes(value))throw Error('Invalid preference');
 const result=accountResult(await api.request('/api/'+key,{method:'POST',body:{[key]:value},signal}),'mutation');if(result[key]!==undefined&&result[key]!==value)throw new ApiError(502,'invalid_response');
 if(key==='locale')try{localStorage.setItem(uiKey,value);}catch{}
}
