import {snowWelcome} from './welcome.js';
import {companion} from './companion.js';

export const prefersReducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
const palette=['#ffb32c','#ffeb85','#fff6c5','#ff774f','#00e1dd','#658bff','#ffcf37'];
function confetti(parent,x,y,snow=false){
 const canvas=document.createElement('canvas');
 const scale=Math.min(window.devicePixelRatio||1,2);
 const w=innerWidth,h=innerHeight;
 canvas.width=w*scale;canvas.height=h*scale;parent.append(canvas);
 const c=canvas.getContext('2d');if(!c)return;
 c.scale(scale,scale);
 const start=performance.now(),life=snow?740:2000;
 const particles=Array.from({length:snow?65:Math.min(180,w/3)},(_,n)=>{
  const theta=Math.random()*Math.PI*(snow?2:.94)+(snow?0:.03*Math.PI);
  const power=Math.random()*.8+.35;
  return {vx:Math.cos(theta)*power*Math.min(w*1.1,1350),
   vy:-Math.sin(theta)*power*(snow?620:Math.min(1160,h*1.4)),spin:Math.random()*19-9,
   r:Math.random()*5+3,color:snow?'#fff':palette[n%palette.length]};
 });
 function tick(now){
  if(!parent.isConnected)return;
  const elapsed=now-start,t=elapsed/1000,drag=(1-Math.exp(-1.7*t))/1.7;
  c.clearRect(0,0,w,h);
  c.globalAlpha=Math.min(1,Math.max(0,(life-elapsed)/350));
  for(const p of particles){
   c.save();c.translate(x+p.vx*drag+11*Math.sin(t*p.spin),y+p.vy*drag+430*t*t);
   c.fillStyle=p.color;c.rotate(t*p.spin);
   if(snow){c.beginPath();c.arc(0,0,p.r,0,Math.PI*2);c.fill();}
   else{c.scale(1,Math.cos(t*10+p.spin));c.fillRect(-p.r/2,-p.r,p.r,p.r*2);}
   c.restore();
  }
  if(elapsed<life)requestAnimationFrame(tick);else canvas.remove();
 }
 requestAnimationFrame(tick);
}

function scene(kind,signal,onWelcomeEnd){
 const intro=kind==='welcome',quiet=prefersReducedMotion();
 if(signal.aborted||document.hidden||(intro&&quiet))return;
 if(intro){snowWelcome(signal,confetti,onWelcomeEnd);return true;}
 const layer=document.createElement('div');
 layer.className='riwi-scene';layer.dataset.riwiScene=kind;
 const actor=companion({live:!quiet,signal});
 const w=innerWidth,h=innerHeight,size=Math.min(215,Math.round(w*.39),Math.round(h*.34));
 const transform=(x,y,s=1,a=0)=>`translate3d(${Math.round(x*w-size/2)}px,${Math.round(y*h-size/2)}px,0) rotate(${a}deg) scale(${s})`;
 const at=(offset,x,y,s,a)=>({offset,transform:transform(x,y,s,a)});
 actor.style.width=size+'px';
 const timers=[],later=(fn,ms)=>timers.push(setTimeout(fn,ms));
 function dispose(){
  for(const id of timers)clearTimeout(id);
  layer.remove();signal.removeEventListener('abort',dispose);
  document.removeEventListener('visibilitychange',dispose);
 }
 signal.addEventListener('abort',dispose,{once:true});
 document.addEventListener('visibilitychange',dispose,{once:true});
 const title=document.createElement('strong');
 title.setAttribute('role','status');
 layer.append(title);
 document.body.append(layer);
 if(quiet||!actor.animate){title.textContent='Congratulations!';later(dispose,1800);return;}
 layer.append(actor);
 const move=(node,frames,ms,delay=0,easing='ease-in-out')=>node.animate(frames,{duration:ms,delay,easing,fill:'both'});
  actor.classList.add('riwi-running');
  move(actor,[at(0,-.25,.71,.59,-24),at(.09,.23,.79,.62,-21),at(.18,.68,.8,.65,-17),
   at(.26,.91,.64,.74,-42),at(.34,.88,.31,.67,-80),at(.42,.61,.16,.62,-63),
   at(.5,.32,.17,.6,14),at(.58,.11,.35,.63,42),at(.66,.17,.55,.68,20),
   at(.76,.53,.45,1.1,-9),at(.88,.49,.48,.96,5),at(1,.5,.46,1,0)],1190,0,'cubic-bezier(.32,.15,.38,1)');
  const pop=document.createElement('i');pop.className='riwi-popper';
  pop.append(document.createElement('i'));actor.append(pop);
  later(()=>actor.classList.remove('riwi-running'),750);
  move(pop,[{opacity:0,transform:'translateY(20px) scale(.25)'},{opacity:1,transform:'rotate(-15deg) scale(1.05)'},{opacity:1,transform:'rotate(-12deg)'}],350,870);
  move(pop.firstChild,[{transform:'rotate(0)'},{transform:'rotate(28deg)'},{transform:'rotate(-20deg)',offset:.72},
   {transform:'translate(65px,-125px) rotate(170deg)',opacity:0}],480,1140);
  later(()=>{title.textContent='Congratulations!';confetti(layer,w*.5-size*.32,h*.46-size*.35);},1500);
  move(title,[{transform:'translateY(14px) scale(.8)',opacity:0},{transform:'translateY(-3px) scale(1.06)',opacity:1},{transform:'none',opacity:1}],360,1480,'ease-out');
  move(layer,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-15px)'}],280,3040,'ease-in');
  later(dispose,3350);
}

// One subscription per authorized workspace, including transitions through focus routes.
export function learningMotion({session,signal,onWelcomeEnd}){
 const user=session?.user;
 if(!['owner','student'].includes(user?.role)||user.accountStatus!=='active')return ()=>{};
 let welcomed=false,timer;
 const seen=new Map();
 let current;
 function play(kind){
  current?.abort();current=new AbortController();
  return scene(kind,current.signal,onWelcomeEnd);
 }
 const onComplete=e=>{
  const id=e.detail;
  if(typeof id!=='string'||signal.aborted)return;
  welcomed=true;
  const now=Date.now();
  for(const [key,at] of seen)if(now-at>6000)seen.delete(key);
  if(seen.has(id))return;
  seen.set(id,now);clearTimeout(timer);
  timer=setTimeout(()=>play('complete'),180);
 };
 window.addEventListener('la:exercise-complete',onComplete,{signal});
 signal.addEventListener('abort',()=>{clearTimeout(timer);current?.abort();},{once:true});
 return (ordinary,homeEntry=true)=>{
  if(welcomed)return;
  // Deep links into study, chat, progress or exams must be usable immediately
  // and must not replay a splash when navigating to the dashboard later.
  welcomed=true;
  if(ordinary&&homeEntry&&!document.hidden)return play('welcome');
 };
}
