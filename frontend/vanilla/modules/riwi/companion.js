/** Snowball poster is entrance-only. Normal workspace motion is rendered from
 * the separate snow-free 3D mesh, not a flat picture being rotated. The live
 * WebGL turntable is available in RIWI chat without making every page use a GPU. */
export function companion({entry=false,live=false}={}){
 const host=document.createElement('span');
 host.className='riwi-character';
 host.setAttribute('aria-hidden','true');
 const image=document.createElement('img');
 image.src=entry?'/images/riwi/companion.webp':'/images/riwi/idle.webp';
 image.alt='';image.width=entry?672:400;image.height=entry?640:400;image.draggable=false;
 if(live&&!entry){
  const picture=document.createElement('picture');
  const motion=document.createElement('source');
  motion.media='(prefers-reduced-motion: no-preference)';
  motion.type='image/webp';
  motion.srcset='/images/riwi/idle-motion.webp';
  picture.append(motion,image);
  // A decoder/network failure must never result in a broken mascot.
  image.addEventListener('error',()=>motion.remove(),{once:true});
  host.append(picture);
 }else host.append(image);
 return host;
}
