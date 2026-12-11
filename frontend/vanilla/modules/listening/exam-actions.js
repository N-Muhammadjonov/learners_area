export const examActionStyle = `
.exam-interface .submit-bar{display:flex;align-items:center;justify-content:flex-end;gap:12px;flex-wrap:wrap;padding-inline-end:calc(16px + 2cm)}
.exam-interface .exam-tools{position:static;display:flex;gap:8px;flex-wrap:wrap}
.exam-interface .bottom-navigation{padding-inline-end:calc(16px + 2cm)}
.exam-interface .parts-navigation{flex:1;min-width:0;overflow-x:auto}
.exam-interface [hidden]{display:none!important}
@media(max-width:600px){
 .exam-interface .submit-bar,.exam-interface .bottom-navigation{padding-inline-end:64px}
}

`;

export function installExamActions(frame){
 const submit=frame?.querySelector('#submitTest');
 if(!submit)return null;
 const tools=frame.querySelector('.exam-tools'),doc=frame.ownerDocument;
 let actions=submit.closest('.submit-bar');
 if(!actions){
  actions=doc.createElement('div');actions.className='submit-bar';
  submit.before(actions);actions.append(submit);
 }
 const next=doc.createElement('button');
 next.type='button';next.id='nextPartAction';next.className='submit-button';next.textContent='Next';
 submit.type='button';submit.hidden=true;
 if(tools)actions.prepend(tools);
 submit.after(next);
 return next;
}
