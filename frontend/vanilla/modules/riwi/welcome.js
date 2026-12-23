import {companion} from './companion.js';

// Some decoders play VP9 but ignore its alpha plane. Detect that on the first
// video frame, without user-agent sniffing. Sample only same-origin pixels.
export function renderWelcomeSurface(video,layer){
 const canvas=document.createElement('canvas');
 canvas.width=1;canvas.height=1;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)return null;
 ctx.drawImage(video,0,0,1,1,0,0,1,1);
 if(ctx.getImageData(0,0,1,1).data[3]===0)return video;
 const pixel=ctx.getImageData(0,0,1,1).data;
 // If a VP9 decoder omits the alpha plane, use the deliberately reserved
 // magenta background in the authored frames. Never key black or white
 // pixels out of RIWI's clothes, eyes or snowball.
 if(pixel[0]<155||pixel[2]<110||pixel[1]>100)return null;
 // Keep the full native video resolution on Safari; the former 440x680
 // canvas threw away detail and stretched the result on a Retina screen.
 const width=canvas.width=video.videoWidth,height=canvas.height=video.videoHeight;
 if(!width||!height||width*height>2_100_000)return null;
 canvas.className=video.className;
 layer.append(canvas);
 function paint(){
  if(!layer.isConnected||video.ended)return;
  ctx.drawImage(video,0,0,width,height);
  const pixels=ctx.getImageData(0,0,width,height);
  const data=pixels.data,r=pixel[0],g=pixel[1],b=pixel[2];
  for(let i=0;i<data.length;i+=4){
   const delta=Math.abs(data[i]-r)+Math.abs(data[i+1]-g)+Math.abs(data[i+2]-b);
   if(delta<55)data[i+3]=Math.max(0,Math.min(255,(delta-12)*6));
  }
  ctx.putImageData(pixels,0,0);
  if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(paint);
  else requestAnimationFrame(paint);
 }
 paint();
 return canvas;
}

export function snowWelcome(signal,burst,onEnd){
 const layer=document.createElement('div');
 layer.className='riwi-scene riwi-intro';
 layer.dataset.riwiScene='welcome';
 layer.setAttribute('aria-hidden','true');
 const still=companion({entry:true});
 const video=document.createElement('video');
 video.className='riwi-throw';
 video.muted=true;video.playsInline=true;video.preload='auto';video.disablePictureInPicture=true;
 layer.append(still,video);
 document.body.append(layer);
 let deadline,fallbackTimer,started=false,finished=false,usingFallback=false,surface;
 function dispose(){
  if(finished)return;
  finished=true;
  clearTimeout(deadline);clearTimeout(fallbackTimer);
  signal.removeEventListener('abort',dispose);
  document.removeEventListener('visibilitychange',dispose);
  document.removeEventListener('pointerdown',dispose,true);
  document.removeEventListener('keydown',dispose,true);
  video.pause();video.removeAttribute('src');video.load();
  layer.remove();
  onEnd?.();
 }
 signal.addEventListener('abort',dispose,{once:true});
 document.addEventListener('visibilitychange',dispose);
 document.addEventListener('pointerdown',dispose,true);
 document.addEventListener('keydown',dispose,true);
 function finish(){
  if(finished||layer.hasAttribute('data-burst'))return;
  layer.setAttribute('data-burst','');
  burst(layer,innerWidth*.5,innerHeight*.48,true);
  clearTimeout(deadline);clearTimeout(fallbackTimer);deadline=setTimeout(dispose,660);
 }
 function fallback(){
  if(usingFallback||finished||layer.hasAttribute('data-burst'))return;
  usingFallback=true;started=true;clearTimeout(fallbackTimer);
  if(surface&&surface!==video)surface.remove();
  video.classList.remove('is-playing');still.hidden=false;
  video.pause();video.removeAttribute('src');video.load();
  layer.dataset.video='fallback';
  // The fallback snowball is a separate prop: use the clean posed poster so
  // two snowballs can never overlap if decoding is unsupported.
  still.querySelector('img').src='/images/riwi/idle.webp';
  const ball=document.createElement('i');
  ball.className='riwi-snow';still.append(ball);
  ball.animate?.([{transform:'scale(.15)',opacity:0},{transform:'scale(1)',opacity:1,offset:.32},
    {transform:'translate(180%,135%) scale(8)',opacity:1}],{duration:800,fill:'both',easing:'ease-in'});
  fallbackTimer=setTimeout(finish,790);
 }
 video.addEventListener('error',fallback,{once:true});
 video.addEventListener('waiting',()=>{
  if(started&&!usingFallback&&!finished){clearTimeout(fallbackTimer);fallbackTimer=setTimeout(fallback,1600);}
 });
 video.addEventListener('playing',()=>{
  if(finished||usingFallback){video.pause();return;}
  if(started){clearTimeout(fallbackTimer);return;}
  try{surface=renderWelcomeSurface(video,layer);}catch{}
  if(!surface){fallback();return;}
  started=true;clearTimeout(fallbackTimer);
  // Startup and playback have separate bounded deadlines: a slow first
  // decode must not consume time reserved for the full animation.
  clearTimeout(deadline);deadline=setTimeout(dispose,Math.max(4300,(Number.isFinite(video.duration)?video.duration*1000:2300)+1200));
  still.hidden=true;
  surface.classList.add('is-playing');
  layer.dataset.video='playing';
  // The snowball and the throw are part of the 3D animation. Scaling
  // this video again only magnifies encoded pixels and cuts the actor off.
  // Native ended is the single timing source for the transition.
 });
 video.addEventListener('ended',finish,{once:true});
 // Playback never blocks navigation, even on a slow network.
 deadline=setTimeout(dispose,4300);
 fallbackTimer=setTimeout(fallback,2600);
 video.src='/images/riwi/welcome.webm';
 video.play().catch(fallback);
}
