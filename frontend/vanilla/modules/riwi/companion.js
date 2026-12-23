/** Transparent poster from the user-provided winter-character reference. */
export function companion(){
 const host=document.createElement('span');
 host.className='riwi-character';
 host.setAttribute('aria-hidden','true');
 const image=document.createElement('img');
 image.src='/images/riwi/companion.webp';
 image.alt='';image.width=672;image.height=640;image.draggable=false;
 host.append(image);
 return host;
}
