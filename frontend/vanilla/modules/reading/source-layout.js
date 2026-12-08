import {el} from '../../js/dom.js';
import {readingHighlighted} from './lesson-text.js';
import {sourceTextRange} from './source-text.js';
const allowed=new Set('div p span strong b em i u sup sub br table thead tbody tfoot tr td th ul ol li h2 h3 h4 img label input select option fieldset legend'.split(' '));
/** Source HTML supplies layout only. No script, event, URL grant or answer key executes here. */
export function sourceDocument(html,{skipTitle=false,lexicalContext=null,sourceId=null,sourceBody='',occurrences=[],highlightScope=null}={}){
 const root=el('div',{'data-reading-source':''});const doc=new DOMParser().parseFromString(html,'text/html');
 for(const node of [...doc.body.querySelectorAll('*')]){
  if(!allowed.has(node.localName)){if(['script','style','iframe','object','embed','form','link'].includes(node.localName))node.remove();else node.replaceWith(...node.childNodes);continue;}
  for(const attr of [...node.attributes])if(!['class','type','value','placeholder','colspan','rowspan','alt','src','data-source-numbers'].includes(attr.name))node.removeAttribute(attr.name);
  if(node.localName==='img'&&!/^data:image\/(png|jpe?g|webp);base64,/i.test(node.getAttribute('src')||''))node.removeAttribute('src');
 }
 if(lexicalContext){
  for(const label of doc.body.querySelectorAll('.para-letter')){
   if(/^[A-Z]$/u.test(label.textContent)&&/^\p{L}/u.test(label.nextSibling?.textContent??''))label.after(doc.createTextNode(' '));
  }
 }
 if(skipTitle)doc.body.querySelector('.pass-title')?.remove();
 root.append(...doc.body.childNodes);
 if(lexicalContext&&sourceId&&typeof sourceBody==='string'){
  const walker=root.ownerDocument.createTreeWalker(root,root.ownerDocument.defaultView.NodeFilter.SHOW_TEXT);
  const textNodes=[];let node;
  while((node=walker.nextNode()))textNodes.push(node);
  const groups=new Set();
  for(const textNode of textNodes){
   const parent=textNode.parentElement;
   if(!/[A-Za-z]/.test(textNode.nodeValue??'')||!parent||parent.closest('input,select,option,button,label,[data-clickable-text]'))continue;
   const block=parent.closest('p,li,td,th,h2,h3,h4,.pass-sub');
   groups.add(block&&!block.querySelector('p,li,td,th,h2,h3,h4,input,select')?block:textNode);
  }
  let cursor=0,fragmentIndex=0;
  for(const group of groups){
   const value=group.textContent??'',range=sourceTextRange(sourceBody,value,cursor);
   const index=fragmentIndex++;
   // Highlighting is local to displayed text; verified dictionary lookups still require canonical offsets.
   const at=range?.start??0;
   const item=readingHighlighted(lexicalContext,{
    text:value,scope:highlightScope??sourceId,textKey:range?`html-fragment:${at}:${value.length}`:`html-unmapped:${sourceId}:${index}`,
    sourceId,inline:true,className:'',lexicalAssistance:Boolean(range),
    verifiedOnly:true,offsetBase:at,sourceOffsetExact:Boolean(range),
    sourceText:range?sourceBody:null,sourceMap:range?.map??null,
    markupRoot:group.nodeType===1?group.cloneNode(true):null,
    occurrences:range?occurrences.filter(row=>row.startChar<range.end&&row.endChar>range.start):[]
   });
   if(group.nodeType===1)group.replaceChildren(item);else group.replaceWith(item);
   if(range)cursor=Math.max(cursor,range.end);
  }
 }
 return root;
}
export function sourceQuestions({group,questions,answers,onChange}){
 const root=sourceDocument(group.sourceHtml),byNumber=new Map(questions.map(q=>[q.sourceQuestionNo??q.questionNo,q]));
 for(const control of root.querySelectorAll('input,select')){
  const nums=(control.dataset.sourceNumbers||'').split(',').map(Number),rows=nums.map(n=>byNumber.get(n));if(!rows.length||rows.some(q=>!q)){control.disabled=true;continue;}
  const q=rows[0];control.dataset.readingQuestionIds=rows.map(row=>row.id).join(' ');control.id='answer-'+q.id+(control.type==='radio'||control.type==='checkbox'?'-'+control.value:'');control.name='answer-'+q.id;control.autocomplete='off';const numberLabel=rows.map(q=>q.questionNo).join(', ');
  const choice=control.type==='radio'||control.type==='checkbox';
  const optionLabel=choice?(control.closest('label')?.textContent.trim()||control.value.replaceAll('_',' ')):'';
  control.setAttribute('aria-label',optionLabel?`Answer ${numberLabel}: ${optionLabel}`:`Answer ${numberLabel}`);
  const value=answers[q.id]??'',normalize=s=>String(s).replaceAll('_',' ').trim().toUpperCase();
  if(control.type==='checkbox')control.checked=rows.some(q=>normalize(answers[q.id])===normalize(control.value));
  else if(control.type==='radio')control.checked=normalize(value)===normalize(control.value);else control.value=value;
  control.closest('.qitem,.fill-field,.notes-li,tr,.hrow')?.setAttribute('data-question',q.id);
  control.addEventListener(control.localName==='input'&&control.type==='text'?'input':'change',()=>{
   if(control.type==='checkbox'){
    const same=[...root.querySelectorAll('input[type=checkbox]')].filter(n=>n.dataset.sourceNumbers===control.dataset.sourceNumbers),selected=same.filter(n=>n.checked).map(n=>n.value);
    if(selected.length>rows.length){control.checked=false;return;}rows.forEach((q,i)=>onChange(q.id,selected[i]??''));
   }else onChange(q.id,control.value.slice(0,200));
  });
 }
 for(const label of root.querySelectorAll('.qno,.fqn,.hqn,.qnum')){const q=byNumber.get(Number(label.textContent.trim()));if(q)label.textContent=String(q.questionNo);}
 return root;
}
