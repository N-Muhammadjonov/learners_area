import {waves} from './placement-waves.js';

// The longer recordings are served by the existing published-MCQ route.
// Obtain the waveform and playback URL from the same response.
async function measure(blob){
 const context=new OfflineAudioContext(1,1,16000);
 const decoded=await context.decodeAudioData(await blob.arrayBuffer());
 const samples=decoded.getChannelData(0);
 const energy=Array.from({length:69},(_,i)=>{
  const start=Math.floor(i*samples.length/69),end=Math.floor((i+1)*samples.length/69);
  let sum=0;
  for(let j=start;j<end;j++)sum+=samples[j]**2;
  return Math.sqrt(sum/Math.max(1,end-start));
 });
 const peak=Math.max(.0001,...energy);
 return energy.map(v=>Math.max(7,Math.round(100*(v/peak)**.8)));
}

// A test has no seek control. Each started playback, including a paused one,
// is a single attempt. Review is unlimited and cannot affect the draft.
export function mountListening({root,question,review,plays,save,t,soundState,timeLabel}){
 const player=root.querySelector('.player'),trigger=player.querySelector('button');
 const time=player.querySelector('.clipTime'),wave=player.querySelector('.wave');
 const note=root.querySelector('#audioInfo'),local=waves[question.id];
 const scope=new AbortController(),{signal}=scope;
 const bars=Array.from({length:69},()=>document.createElement('i'));
 wave.replaceChildren(...bars);
 let audio,resource,started=false,pending=false,lit=0,loading=false;
 const limit=()=>!review&&plays>=3;
 const counter=()=>review?'':t('Urinish','Plays','Прослушивания')+' · '+plays+' / 3';
 function heights(samples){
  bars.forEach((bar,k)=>bar.style.setProperty('--h',(samples?.[k]??7)+'%'));
 }
 function paint(position=0){
  const length=Number.isFinite(audio?.duration)?audio.duration:local?.duration;
  const count=length?Math.min(bars.length,Math.floor(position/length*bars.length)):0;
  while(lit<count)bars[lit++].classList.add('lit');
  while(lit>count)bars[--lit].classList.remove('lit');
  time.textContent=length?timeLabel(Math.ceil(Math.max(0,length-position))):'–:––';
 }
 function release(){
  const old=audio;
  audio=null;
  if(old){old.pause();old.removeAttribute('src');old.load()}
  if(resource){URL.revokeObjectURL(resource);resource=null}
 }
 function failed(){
  if(signal.aborted)return;
  release();
  if(started&&!review)save(--plays);
  started=pending=loading=false;
  soundState(player,false);paint();
  trigger.disabled=limit();trigger.removeAttribute('aria-busy');
  note.textContent=t('Audio yuklanmadi. Qayta urinib ko‘ring.','Audio unavailable. Please try again.','Запись недоступна. Попробуйте ещё раз.');
 }
 function attach(src){
  const track=audio=new Audio();
  track.preload='metadata';
  const on=(event,fn)=>track.addEventListener(event,()=>{
   if(!signal.aborted&&audio===track)fn();
  });
  on('loadedmetadata',()=>paint(track.currentTime));
  on('timeupdate',()=>paint(track.currentTime));
  on('playing',()=>{
   pending=false;
   if(!started&&!review)save(++plays);
   started=true;note.textContent=counter();
   soundState(player,true);trigger.removeAttribute('aria-busy');
  });
  on('pause',()=>{pending=false;soundState(player,false)});
  on('ended',()=>{
   started=pending=false;
   soundState(player,false);paint();trigger.disabled=limit();
  });
  on('error',failed);
  track.src=src;
 }
 async function load(){
  if(local){attach(question.x);return}
  loading=true;trigger.disabled=true;trigger.setAttribute('aria-busy','true');
  note.textContent=t('Audio yuklanmoqda…','Loading audio…','Загружаем запись…');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  signal.addEventListener('abort',()=>controller.abort(),{once:true});
  try{
   const response=await fetch(question.x,{signal:controller.signal});
   if(!response.ok)throw new Error('audio unavailable');
   const blob=await response.blob();
   if(signal.aborted)return;
   resource=URL.createObjectURL(blob);
   attach(resource);
   const track=audio;
   measure(blob).then(samples=>{
    if(!signal.aborted&&track===audio)heights(samples);
   }).catch(()=>{}); // Playback also works without Web Audio.
   loading=false;trigger.disabled=limit();trigger.removeAttribute('aria-busy');
   note.textContent=counter();
  }catch{failed()}finally{clearTimeout(timeout)}
 }
 function pause(){
  if(audio&&!audio.paused)audio.pause();
 }
 function toggle(){
  if(loading||pending||(!started&&limit()))return;
  if(!audio){load();if(!audio)return}
  if(!audio.paused){pause();return}
  const track=audio;
  pending=true;trigger.setAttribute('aria-busy','true');
  try{
   track.play().catch(()=>{if(audio===track&&pending)failed()});
  }catch{failed()}
 }
 heights(local?.samples);paint();note.textContent=counter();
 trigger.disabled=limit();
 if(!limit())load();
 return {toggle,pause,destroy(){scope.abort();release()}};
}
