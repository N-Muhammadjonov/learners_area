/** Rendered from the supplied Three.js scene. One loop waves and passes
 * the snowball between both hands without a WebGL context per mascot. */
export function companion({entry=false,live=false}={}){
 const host=document.createElement('span');
 host.className='riwi-character';
 host.setAttribute('aria-hidden','true');
 const image=document.createElement('img');
 image.src=entry?'/images/riwi/companion.webp':'/images/riwi/idle.webp';
 image.alt='';image.width=entry?1000:640;image.height=entry?1000:640;image.draggable=false;image.decoding='async';
 if(live&&!entry){
  host.dataset.riwiMotion='articulated';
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
