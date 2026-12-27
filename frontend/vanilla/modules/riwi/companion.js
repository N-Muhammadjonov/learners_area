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
  // Put both candidates in the picture before the browser picks a resource.
  const hd=document.createElement('source');
  // Both placements fit within 220 CSS pixels. Keep the 1080px decoder
  // for very high-density displays and use the 640px loop elsewhere.
  hd.media=motion.media+' and (min-resolution: 3.5dppx)';
  hd.type='image/avif';
  hd.srcset='/images/riwi/idle-motion.avif';
  picture.append(hd,motion,image);
  // A decoder/network failure must never result in a broken mascot.
  image.addEventListener('error',()=>{
   if(image.currentSrc.endsWith('/idle-motion.avif'))hd.remove();
   else{hd.remove();motion.remove();}
  });
  host.append(picture);
 }else host.append(image);
 return host;
}
