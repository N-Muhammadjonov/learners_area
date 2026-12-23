/** Transparent poster rendered from the original RIWI 3D model. */
export function companion(){
 const host=document.createElement('span');
 host.className='riwi-character';
 host.setAttribute('aria-hidden','true');
 const image=document.createElement('img');
 image.src='/images/riwi/companion.webp';
 image.alt='';image.width=390;image.height=575;image.draggable=false;
 host.append(image);
 return host;
}
