/** Delegate native dialog dismissal, including dialogs inserted after navigation.
 * Cancel listeners retain control of pending forms and confirmation actions. */
const documents=new WeakSet();
export function installDialogs(doc){
 if(!doc?.addEventListener||documents.has(doc))return;
 documents.add(doc);
 let pressed=null;
 const entered=new WeakSet();
 function outside(e){
  const d=e.target;
  if(d?.localName!=='dialog'||!d.open)return false;
  const r=d.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom;
 }
 doc.addEventListener('pointerdown',e=>{pressed=e.button===0&&outside(e)?e.target:null;},true);
 doc.addEventListener('pointercancel',()=>{pressed=null;},true);
 doc.addEventListener('click',e=>{
  const d=pressed;pressed=null;
  if(!d||d!==e.target||!outside(e)||e.defaultPrevented||d.getAttribute('closedby')==='none')return;
  if(d.querySelector('[aria-busy="true"],form[data-busy="1"]'))return;
  if(d.requestClose)d.requestClose();
  else if(d.dispatchEvent(new doc.defaultView.Event('cancel',{cancelable:true})))d.close();
 });
 doc.addEventListener('close',e=>entered.delete(e.target),true);
 doc.addEventListener('focusin',e=>{
  const b=e.target,d=b.closest?.('dialog[open]');
  if(!d||entered.has(d))return;
  entered.add(d);
  if(!b.matches('button'))return;
  const label=(b.getAttribute('aria-label')||b.textContent).trim();
  if(!b.matches('[data-close-shot],.mw-close,.riwi-close-drawer,.la-plans-close')&&
    !/^(×|✕|✖|x|close(\s.*)?|yopish|закрыть|rasmni yopish)$/i.test(label))return;
  // Move initial focus to the title, leaving the close button in the tab order.
  queueMicrotask(()=>{
   if(!d.open||doc.activeElement!==b)return;
   const heading=d.querySelector('h1,h2,h3,[role="heading"]');
   if(heading)heading.tabIndex=-1;
   (heading||d).focus({preventScroll:true});
  });
 },true);
}
installDialogs(globalThis.document);
