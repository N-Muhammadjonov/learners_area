// Both sources contain the same 89 frames. Portrait screens can retain
// the original 1360px-high transparent clip. The landscape edit is 1080p.
const WEBM='/images/riwi/welcome.webm';
const MP4='/images/riwi/welcome.mp4';
const POSTER='/images/riwi/welcome-poster.webp';
export function welcomeSources(video){
 const vp9=video.canPlayType?.('video/webm; codecs="vp9"');
 const hd=video.canPlayType?.('video/mp4; codecs="avc1.640032"');
 const portrait=globalThis.matchMedia?.('(max-aspect-ratio: 11/17)').matches;
 return vp9&&(portrait||!hd)?[WEBM,MP4]:[MP4,WEBM];
}

// Some browsers report VP9 support but discard transparency. During the
// opening second the top left pixel of the original is always transparent.
function missingAlpha(video){
 if(video.currentTime>=1||!video.videoWidth)return false;
 try{
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(video,0,0,1,1,0,0,1,1);
  return ctx.getImageData(0,0,1,1).data[3]===255;
 }catch{return false;}
}

export function snowWelcome(signal,burst,onEnd){
 const layer=document.createElement('div');
 layer.className='riwi-scene riwi-intro';
 layer.dataset.riwiScene='welcome';
 layer.setAttribute('aria-hidden','true');
 const video=document.createElement('video');
 video.className='riwi-throw';
 video.muted=true;video.defaultMuted=true;video.playsInline=true;
 video.setAttribute('playsinline','');video.setAttribute('webkit-playsinline','');
 video.preload='auto';video.poster=POSTER;video.disablePictureInPicture=true;
 layer.append(video);
 document.body.append(layer);
 const sources=welcomeSources(video);
 let deadline,fallbackTimer,index=-1,attempt=0,finished=false,started=false,posterOnly=false,resumeAt=0;
 function clearTimers(){clearTimeout(deadline);clearTimeout(fallbackTimer);}
 function dispose(){
  if(finished)return;
  finished=true;attempt++;clearTimers();
  signal.removeEventListener('abort',dispose);
  document.removeEventListener('visibilitychange',onVisibility);
  document.removeEventListener('keydown',onKey,true);
  video.pause();video.removeAttribute('src');video.load();
  layer.remove();
  onEnd?.();
 }
 signal.addEventListener('abort',dispose,{once:true});
 function onKey(event){if(event.key==='Escape')dispose();}
 document.addEventListener('keydown',onKey,true);
 function finish(){
  if(finished||layer.hasAttribute('data-burst'))return;
  clearTimers();
  if(!posterOnly)layer.dataset.video='ended';
  layer.setAttribute('data-burst','');
  burst(layer,innerWidth*.5,innerHeight*.48,true);
  deadline=setTimeout(dispose,660);
 }
 function showPoster(){
  if(finished||posterOnly)return;
  posterOnly=true;attempt++;clearTimers();
  video.pause();video.removeAttribute('src');video.load();video.remove();
  const poster=document.createElement('img');
  poster.className='riwi-entry-poster';poster.src=POSTER;poster.alt='';
  layer.append(poster);layer.dataset.video='fallback';
  // Bounded static fallback from the SAME source, never a different character.
  if(!document.hidden)deadline=setTimeout(finish,1250);
 }
 function startNext(){
  if(finished||posterOnly||layer.hasAttribute('data-burst'))return;
  resumeAt=Math.max(resumeAt,Number.isFinite(video.currentTime)?video.currentTime:0);
  if(++index>=sources.length){showPoster();return;}
  const token=++attempt;started=false;clearTimers();
  layer.dataset.format=sources[index]===MP4?'fullhd':'portrait';
  video.pause();video.src=sources[index];layer.dataset.video='loading';
  if(!document.hidden)play(token);
 }
 function play(token=attempt){
  if(finished||posterOnly||document.hidden||token!==attempt)return;
  clearTimers();
  fallbackTimer=setTimeout(startNext,2600);
  video.play().catch(()=>{if(token===attempt&&!document.hidden&&!finished)startNext();});
 }
 function onVisibility(){
  if(finished||layer.hasAttribute('data-burst'))return;
  clearTimers();
  if(document.hidden){if(!posterOnly)video.pause();return;}
  if(posterOnly){deadline=setTimeout(finish,1250);return;}
  play();
 }
 document.addEventListener('visibilitychange',onVisibility);
 video.addEventListener('loadedmetadata',()=>{
  if(resumeAt>0&&Number.isFinite(video.duration)){
   try{video.currentTime=Math.min(resumeAt,Math.max(0,video.duration-.06));}catch{}
  }
 });
 video.addEventListener('error',()=>{if(!document.hidden)startNext();});
 video.addEventListener('waiting',()=>{
  if(started&&!posterOnly&&!finished&&!document.hidden){
   clearTimeout(fallbackTimer);fallbackTimer=setTimeout(startNext,1800);
  }
 });
 video.addEventListener('playing',()=>{
  if(finished||posterOnly||document.hidden){video.pause();return;}
  if(!started&&sources[index]===WEBM&&missingAlpha(video)){startNext();return;}
  started=true;clearTimers();layer.dataset.video='playing';
  video.classList.add('is-playing');
  // Preserve natural playback (even when the viewport changes). Only a
  // genuinely stalled/failed decoder may use its alternate encoding.
  deadline=setTimeout(startNext,Math.max(4300,(Number.isFinite(video.duration)?(video.duration-video.currentTime)*1000:1500)+2300));
 });
 video.addEventListener('ended',finish,{once:true});
 startNext();
}
