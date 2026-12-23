import {companion} from './companion.js';

// Some decoders play VP9 but ignore its alpha plane. Detect that on the first
// video frame, without user-agent sniffing. Sample only same-origin pixels.
function renderer(video,layer){
 const canvas=document.createElement('canvas');
 canvas.width=1;canvas.height=1;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)return null;
 ctx.drawImage(video,0,0,1,1,0,0,1,1);
 if(ctx.getImageData(0,0,1,1).data[3]===0)return video;
 const width=canvas.width=440,height=canvas.height=680;
 canvas.className=video.className;
 layer.append(canvas);
 function paint(){
  if(!layer.isConnected||video.ended)return;
  ctx.drawImage(video,0,0,width,height);
  if(video.currentTime<1.42){
   const pixels=ctx.getImageData(0,0,width,height);
   const data=pixels.data,r=data[0],g=data[1],b=data[2];
   for(let i=0;i<data.length;i+=4){
    const delta=Math.abs(data[i]-r)+Math.abs(data[i+1]-g)+Math.abs(data[i+2]-b);
    if(delta<18)data[i+3]=Math.max(0,(delta-5)*20);
   }
   ctx.putImageData(pixels,0,0);
  }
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
 video.muted=true;video.playsInline=true;video.disablePictureInPicture=true;
 layer.append(still,video);
 document.body.append(layer);
 let deadline,fallbackTimer,started=false,finished=false,frame=0;
 function dispose(){
  if(finished)return;
  finished=true;
  clearTimeout(deadline);clearTimeout(fallbackTimer);cancelAnimationFrame(frame);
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
  clearTimeout(deadline);deadline=setTimeout(dispose,660);
 }
 function fallback(){
  if(started||finished)return;
  started=true;video.pause();video.removeAttribute('src');video.load();
  const ball=document.createElement('i');
  ball.className='riwi-snow';still.append(ball);
  ball.animate?.([{transform:'scale(.15)',opacity:0},{transform:'scale(1)',opacity:1,offset:.32},
    {transform:'translate(180%,135%) scale(8)',opacity:1}],{duration:800,fill:'both',easing:'ease-in'});
  fallbackTimer=setTimeout(finish,790);
 }
 video.addEventListener('error',fallback,{once:true});
 video.addEventListener('playing',()=>{
  if(finished||started){if(!finished&&layer.querySelector('.riwi-snow'))video.pause();return;}
  let surface;
  try{surface=renderer(video,layer);}catch{}
  if(!surface){fallback();return;}
  started=true;clearTimeout(fallbackTimer);
  still.hidden=true;
  surface.classList.add('is-playing');
  layer.dataset.video='playing';
  const maxScale=Math.max(1,innerWidth/surface.offsetWidth,innerHeight/surface.offsetHeight)*1.26;
  function zoom(){
   if(finished)return;
   const t=Math.max(0,Math.min(1,(video.currentTime-1.29)/.18));
   const scale=1+t*t*(maxScale-1);
   surface.style.transform='translate(-50%,-50%) scale('+scale+')';
   if(video.ended||t===1)finish();
   else frame=requestAnimationFrame(zoom);
  }
  zoom();
 },{once:true});
 video.addEventListener('ended',finish,{once:true});
 // Playback never blocks navigation, even on a slow network.
 deadline=setTimeout(dispose,4300);
 fallbackTimer=setTimeout(fallback,1750);
 video.src='/images/riwi/welcome.webm';
 video.play().catch(fallback);
}
