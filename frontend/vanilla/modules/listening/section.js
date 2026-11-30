import {render} from '../../js/generated/GeneralListeningSectionPage-v9.js';import {sectionDTO} from '../../js/adapters/listening-v9.js';import {sectionActivity} from './section-activity.js';import {startAttempt} from './start-attempt.js';
import {el} from '../../js/dom.js';
/** Both own section URL and own attempt consume the SAME server loader/discriminant. */
export function listeningSection(context,input,identity={}){
 const view=sectionDTO(input,identity);
 if(view.kind==='start'){
  const label=context.locale==='uz'?'Mashqni boshlash':'Start exercise';
  return el('section',{class:'flex flex-col items-start gap-4'},
   el('h1',{class:'text-xl font-semibold'},view.title),startAttempt(context,{testId:view.testId,label}));
 }
 return render({dict:context.dict,view,SectionListeningActivity:props=>sectionActivity(context,props),SectionRetakeButton:props=>startAttempt(context,{testId:props.sectionId,label:props.label,retake:true})});
}
