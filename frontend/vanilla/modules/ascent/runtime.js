import {RIWI3D} from './rig.js';
import {stagePublicLevelHint,clearPublicLevelHint} from '../../js/public-level-hint.js';

export function initializeLanding(host,signal){
 // Tie every global handler, clock and pending frame to this router visit.
 function onPage(target,type,handler,options){
  target.addEventListener(type,handler,{...(typeof options==='boolean'?{capture:options}:options),signal})
 }
 const frames=new Set(),timeouts=new Set();
 function requestAnimationFrame(fn){
  if(signal.aborted)return 0;
  const id=window.requestAnimationFrame(time=>{frames.delete(id);if(!signal.aborted)fn(time)});
  frames.add(id);return id
 }
 function cancelAnimationFrame(id){frames.delete(id);window.cancelAnimationFrame(id)}
 function setTimeout(fn,delay,...args){
  if(signal.aborted)return 0;
  const id=window.setTimeout(()=>{timeouts.delete(id);if(!signal.aborted)fn(...args)},delay);
  timeouts.add(id);return id
 }
 function clearTimeout(id){timeouts.delete(id);window.clearTimeout(id)}
 const IE=['IELTS 4.0 dan past','IELTS 4.0 dan past','IELTS 4.0–5.0','IELTS 5.5–6.5','IELTS 7.0–8.0','IELTS 8.5–9.0'];
 onPage(host,'click',event=>{
   const a=event.target.closest('a[href]');
   if(!a||a.origin!==location.origin||!['/register','/login'].includes(a.pathname))return;
   if(!hasEstimate()){clearPublicLevelHint();return}
   const r=score();
   stagePublicLevelHint({version:1,source:'public-level-check',level:LV[r.idx],estimated_ielts:IE[r.idx],
    goal_band:Number(S.t),exam_date:S.d||null,daily_minutes:Number(S.mn),correct_answers:r.total,total_questions:S.qs.length,
    skill_results:Object.fromEntries(Object.entries(r.sk).map(([skill,[correct,total]])=>[skill,{correct,total}])),
    raw_answers:S.qs.map((q,i)=>({id:q.id,answer:q.o[S.a[i]]?.k??-1})),created_at:new Date().toISOString()});
 },true);
 signal.addEventListener('abort',()=>{
   edgeMutations.disconnect();lightObserver.disconnect();watcher?.disconnect();observer?.disconnect();ringObserver?.disconnect();
   stopSpeech();stopDemo();modal.close();
   for(const id of frames)window.cancelAnimationFrame(id);
   for(const id of timeouts)window.clearTimeout(id);
   actorCanvas?.removeEventListener('webglcontextlost',releaseGL);
   for(const canvas of [actorCanvas,journeyNode])canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
   cache=null;
 },{once:true});

const art={"banks":{"hero":["/modules/ascent/assets/bank/hero0.webp","/modules/ascent/assets/bank/hero1.webp","/modules/ascent/assets/bank/hero2.webp","/modules/ascent/assets/bank/hero3.webp","/modules/ascent/assets/bank/hero4.webp","/modules/ascent/assets/bank/hero5.webp","/modules/ascent/assets/bank/hero6.webp","/modules/ascent/assets/bank/hero7.webp","/modules/ascent/assets/bank/hero8.webp","/modules/ascent/assets/bank/hero9.webp"],"desk":["/modules/ascent/assets/bank/desk0.webp","/modules/ascent/assets/bank/desk1.webp","/modules/ascent/assets/bank/desk2.webp","/modules/ascent/assets/bank/desk3.webp","/modules/ascent/assets/bank/desk4.webp","/modules/ascent/assets/bank/desk5.webp","/modules/ascent/assets/bank/desk6.webp"],"win":["/modules/ascent/assets/bank/win0.webp","/modules/ascent/assets/bank/win1.webp"]},"skills":{"listening":"/modules/ascent/assets/skills/listening.webp","reading":"/modules/ascent/assets/skills/reading.webp","writing":"/modules/ascent/assets/skills/writing.webp","speaking":"/modules/ascent/assets/skills/speaking.webp","assignments":"/modules/ascent/assets/skills/assignments.webp","video-lessons":"/modules/ascent/assets/skills/video-lessons.webp","flame":"/modules/ascent/assets/skills/flame.webp","grammar":"/modules/ascent/assets/skills/grammar.webp","vocabulary":"/modules/ascent/assets/skills/vocabulary.webp"},"ridge":"/modules/ascent/assets/images/ridge.webp","dawn":"/modules/ascent/assets/images/daylight.webp","ice":"/modules/ascent/assets/images/glacier.webp","glacier":"/modules/ascent/assets/images/night.webp","lines":["The library usually closes at six. During the exams, you can stay until eight.","The fee is fifteen pounds, and that includes your lunch. You'll need to pay for the bus separately.","We'd booked a room for Tuesday, but the tutor can only come on Thursday. So Thursday it is.","Walk past the café, then turn left at the fountain. The studio is the second door on your right.","If you've already paid online, just bring your student card. There's no need to print a receipt.","I was going to cycle, but the tyres were flat, so I took the train instead.","The smaller boat takes twelve passengers. We've hired the larger one, with space for eighteen.","Although the exhibition opens in May, tickets go on sale in March and should sell out by April.","My first flat was close to college, but the noise kept me awake. That's why I moved.","The blue bags are for paper. Bottles go in the green ones, and we collect those on Fridays.","The museum tour takes an hour. Allow another twenty minutes if you'd like to visit the tower.","I found the graphs helpful. What I really struggled with was working out what the author believed.","We've added more seats to the hall, yet the number of people attending has hardly changed.","The plants by the window grew faster. They had the same amount of water, but considerably more light.","The path beside the river is shorter, though after heavy rain you're better off taking the hill route.","We recorded bird calls before sunrise to avoid traffic noise, rather than because there were more birds about.","I'd assumed the grant would cover equipment. It turns out we can only use it for travel.","The first interviews were done by phone. For the second round we invited everyone into the lab.","Most students preferred the evening sessions, whereas the teachers were almost evenly divided between mornings and evenings.","The roof was repaired last year. This year our priority is to make the entrance accessible to wheelchair users.","We expected the new timetable to reduce delays. What actually improved was the accuracy of our arrival estimates.","Visitors spent longer in the gallery once we removed half the labels, perhaps because they looked more closely.","The report suggests a link between sleep and memory, though it stops short of claiming that one causes the other.","Sales doubled in the first month, but higher delivery costs meant our profit barely rose.","The oldest trees survived the drought surprisingly well. It was the recently planted ones that needed constant attention.","The speaker acknowledged that surveys were inexpensive, but questioned how honestly people answered them.","The camera worked perfectly in the cold. The problem was that our spare batteries had been left at base camp.","We nearly cancelled the project when the sponsor withdrew. A much smaller local company then stepped in.","A second group repeated the experiment and obtained similar results, despite using a different measuring instrument.","If we ran the course again, I'd leave the lectures as they are and allow more time for discussion."],"speech":["/modules/ascent/assets/daily/1.mp3","/modules/ascent/assets/daily/2.mp3","/modules/ascent/assets/daily/3.mp3","/modules/ascent/assets/daily/4.mp3","/modules/ascent/assets/daily/5.mp3","/modules/ascent/assets/daily/6.mp3","/modules/ascent/assets/daily/7.mp3","/modules/ascent/assets/daily/8.mp3","/modules/ascent/assets/daily/9.mp3","/modules/ascent/assets/daily/10.mp3","/modules/ascent/assets/daily/11.mp3","/modules/ascent/assets/daily/12.mp3","/modules/ascent/assets/daily/13.mp3","/modules/ascent/assets/daily/14.mp3","/modules/ascent/assets/daily/15.mp3","/modules/ascent/assets/daily/16.mp3","/modules/ascent/assets/daily/17.mp3","/modules/ascent/assets/daily/18.mp3","/modules/ascent/assets/daily/19.mp3","/modules/ascent/assets/daily/20.mp3","/modules/ascent/assets/daily/21.mp3","/modules/ascent/assets/daily/22.mp3","/modules/ascent/assets/daily/23.mp3","/modules/ascent/assets/daily/24.mp3","/modules/ascent/assets/daily/25.mp3","/modules/ascent/assets/daily/26.mp3","/modules/ascent/assets/daily/27.mp3","/modules/ascent/assets/daily/28.mp3","/modules/ascent/assets/daily/29.mp3","/modules/ascent/assets/daily/30.mp3"],"waves":{"2":{"duration":13.16,"samples":[6,76,80,49,38,61,47,48,51,86,67,53,34,7,6,6,6,67,85,74,95,86,86,82,87,53,86,60,76,36,8,6,7,88,67,69,51,27,73,98,51,61,93,39,9,6,6,6,70,27,88,82,53,84,50,8,6,44,100,31,45,46,60,46,87,63,36,7,6]},"3":{"duration":10.07,"samples":[6,37,89,70,43,66,9,6,50,60,82,58,85,74,45,95,33,60,74,37,38,64,38,19,6,6,6,6,6,6,56,100,97,74,90,76,50,76,42,47,71,52,17,6,6,6,64,59,59,79,23,45,68,49,10,6,6,74,41,75,10,60,51,11,40,28,17,6,6]},"101":{"duration":6.78,"samples":[7,9,76,100,77,27,46,31,23,17,35,65,50,36,55,16,39,55,43,34,36,18,40,47,21,10,23,16,9,8,7,7,7,8,21,86,71,44,39,33,22,51,46,39,34,25,14,9,8,8,48,59,61,28,70,66,44,39,34,43,49,19,45,56,23,9,15,9,8]},"102":{"duration":7.98,"samples":[7,20,66,51,76,28,10,9,14,40,27,65,17,66,52,38,82,53,28,23,23,12,7,7,7,63,84,100,69,52,22,77,46,28,40,57,37,66,41,20,29,15,7,8,7,7,9,88,78,96,45,37,49,68,23,48,38,56,23,27,12,41,79,40,33,19,26,11,7]},"103":{"duration":8.54,"samples":[7,59,97,29,64,20,65,88,76,54,24,42,58,54,22,37,34,16,9,8,9,8,48,48,34,54,75,39,51,20,43,65,73,80,29,89,64,40,51,18,62,81,40,31,31,19,9,8,7,7,11,35,85,54,21,9,10,93,100,26,81,50,15,38,46,48,33,12,8]},"104":{"duration":8.52,"samples":[7,40,100,29,17,96,69,24,43,62,65,58,37,20,8,7,7,8,76,59,33,99,73,77,39,12,13,47,26,35,79,45,23,33,20,7,7,7,7,12,59,42,86,50,52,33,11,7,7,44,31,42,65,34,76,68,45,82,54,34,32,56,58,62,53,85,29,11,12]},"105":{"duration":7.98,"samples":[7,17,54,57,33,71,100,67,59,51,14,54,43,46,51,40,82,57,27,21,10,7,7,7,8,58,56,17,41,75,64,71,48,18,50,39,32,18,76,46,22,10,8,7,7,7,44,60,55,68,66,69,51,29,14,28,13,68,40,19,31,39,46,34,39,21,15,10,9]},"106":{"duration":6.9,"samples":[7,8,96,76,72,30,96,92,67,52,58,95,53,16,36,25,10,8,8,7,7,7,66,31,52,30,48,100,87,42,33,35,57,12,63,70,26,9,11,8,7,7,8,50,85,87,62,17,9,57,63,39,50,34,42,26,72,56,46,33,39,51,39,30,55,36,20,9,7]},"107":{"duration":8.04,"samples":[7,32,69,42,100,92,78,40,60,33,19,8,8,49,56,30,18,69,87,63,14,67,28,41,28,28,14,11,8,7,7,16,63,90,57,70,100,64,17,66,86,91,31,40,41,30,20,8,7,8,62,28,40,77,60,35,23,9,10,53,77,63,67,23,56,37,24,10,8]},"108":{"duration":8.4,"samples":[7,33,89,76,96,58,61,59,28,37,67,45,47,41,38,100,36,64,45,61,61,75,39,20,9,7,7,7,16,69,52,37,43,76,79,65,55,66,61,48,48,70,70,58,21,19,16,7,7,7,49,82,64,84,33,35,75,79,69,22,15,85,48,63,25,25,27,13,7]},"109":{"duration":7.14,"samples":[7,10,100,62,28,87,66,26,15,93,48,16,55,36,31,92,53,35,40,68,70,44,19,16,9,7,7,7,7,58,76,67,93,93,92,85,38,21,65,13,54,78,73,72,72,34,12,10,7,7,7,8,63,95,19,39,76,96,59,49,88,70,74,63,44,20,14,9,7]},"110":{"duration":7.86,"samples":[9,21,70,83,100,73,57,47,23,27,28,92,40,52,16,62,47,29,29,10,7,7,7,7,15,86,61,36,43,25,28,77,73,70,44,73,79,59,43,38,33,18,16,8,7,7,7,71,64,60,39,64,78,34,27,65,75,44,66,51,36,81,58,44,43,27,26,9,9]},"111":{"duration":5.8,"samples":[7,8,59,88,99,85,69,100,83,33,29,69,53,37,20,34,36,20,38,45,37,27,18,10,8,7,7,8,8,8,57,62,45,35,36,33,17,25,16,66,60,25,44,39,43,22,16,12,20,29,22,30,26,39,30,16,24,62,40,17,26,22,32,33,21,14,12,8,9]},"112":{"duration":6.44,"samples":[9,9,72,42,74,96,72,59,19,74,59,25,28,21,68,53,10,14,38,24,10,9,8,8,8,8,44,66,53,64,45,44,34,27,34,50,31,30,16,26,28,11,11,9,23,64,41,100,88,19,63,45,32,25,13,38,23,57,84,58,14,30,28,32,47,28,19,13,14]},"113":{"duration":5.68,"samples":[8,8,45,98,72,94,78,62,45,47,84,88,68,40,67,68,28,29,20,39,17,46,48,38,25,11,9,8,8,51,54,48,80,86,86,67,81,15,47,77,17,40,48,23,78,100,75,46,46,39,53,23,19,71,79,49,50,57,25,55,69,51,36,28,20,17,13,10,9]},"114":{"duration":7.58,"samples":[8,26,56,75,94,50,29,55,53,46,65,100,74,65,67,22,68,56,14,89,86,34,37,49,13,9,9,9,9,9,62,52,49,43,39,89,76,59,58,39,35,71,71,22,33,29,10,9,10,10,32,57,81,62,90,32,63,36,48,65,75,82,70,76,51,19,14,11,9]},"115":{"duration":7.12,"samples":[8,10,60,52,42,17,32,61,54,80,56,58,63,90,41,31,13,19,47,35,53,92,43,31,42,15,9,9,8,8,8,34,95,100,89,22,71,82,56,79,79,77,40,40,24,9,9,11,92,40,78,22,69,51,47,18,66,51,76,75,57,82,61,45,48,21,18,11,9]},"116":{"duration":7.94,"samples":[8,28,100,89,72,73,77,68,33,73,94,49,18,45,31,26,13,59,15,90,82,31,58,56,48,44,43,13,51,72,33,95,60,23,19,62,19,34,35,43,41,17,9,8,8,9,65,75,65,73,63,55,54,46,53,49,47,60,64,51,52,70,43,19,35,43,33,9,14]},"117":{"duration":6.42,"samples":[9,8,67,75,59,29,40,96,100,84,18,58,50,67,54,29,23,38,16,45,58,55,59,14,56,27,36,45,28,14,8,8,8,8,8,9,28,11,57,90,80,60,73,47,22,16,10,50,17,59,71,82,85,64,56,71,41,51,26,12,41,18,62,49,40,38,21,9,8]},"118":{"duration":6.86,"samples":[8,9,61,14,92,79,21,60,78,39,41,49,41,49,17,73,79,84,81,75,61,83,51,38,100,74,64,50,18,9,9,9,10,46,70,60,58,67,17,77,53,63,65,59,63,13,10,61,82,81,66,82,39,84,85,61,85,69,72,73,74,37,55,67,66,56,36,11,9]},"119":{"duration":8.54,"samples":[8,55,100,46,22,23,89,51,47,18,47,48,83,51,57,70,50,59,25,52,40,49,35,15,9,9,10,73,75,44,41,45,39,22,49,31,45,61,60,58,26,28,65,52,86,76,66,50,65,45,44,39,35,44,55,59,59,63,58,13,63,72,80,53,52,45,26,13,8]},"120":{"duration":8.3,"samples":[8,33,65,100,40,57,53,70,51,79,46,61,54,20,59,54,38,8,8,8,8,9,71,54,38,66,57,34,40,63,27,68,74,70,29,48,39,17,42,43,73,63,15,74,82,40,46,41,29,16,29,36,51,43,52,46,35,51,76,59,38,65,41,47,34,49,26,11,8]},"121":{"duration":8.42,"samples":[8,38,63,32,33,54,35,41,54,57,20,48,53,22,44,39,27,45,48,49,29,54,58,49,32,32,19,10,10,9,34,80,37,44,26,34,35,45,24,61,65,28,13,11,11,63,72,100,41,25,64,62,70,64,68,50,14,67,95,87,51,37,43,48,68,36,33,20,10]},"122":{"duration":8.58,"samples":[9,27,67,63,65,50,29,68,32,63,100,65,61,62,37,47,41,38,37,9,50,53,27,48,48,69,64,17,18,65,44,43,60,74,56,43,35,25,19,9,9,8,9,53,55,20,44,16,37,25,21,40,21,11,42,40,18,15,10,9,46,26,31,61,36,40,31,12,9]},"123":{"duration":8.7,"samples":[10,54,79,19,83,43,43,55,45,21,39,76,89,76,16,46,62,72,40,48,70,10,55,60,93,96,58,31,9,9,9,40,100,63,10,9,9,48,32,38,50,16,29,70,50,23,40,50,66,63,61,26,28,48,55,85,79,22,35,78,52,52,44,42,70,48,42,17,9]},"124":{"duration":8.38,"samples":[8,22,43,86,63,63,40,50,59,49,53,42,83,76,27,76,47,22,77,62,27,15,12,8,8,48,57,20,59,100,90,61,81,80,49,59,18,48,27,18,31,12,8,8,93,90,56,20,52,55,28,61,54,37,64,19,9,71,67,54,68,68,82,75,64,52,36,15,8]},"125":{"duration":8.84,"samples":[8,56,84,75,62,51,19,57,53,35,44,71,67,18,30,57,56,26,49,38,59,100,72,82,71,63,80,51,32,9,8,8,8,42,39,54,27,42,68,62,49,26,47,26,65,49,45,35,48,54,44,39,56,76,57,38,18,76,43,28,61,42,31,61,55,37,60,17,9]},"126":{"duration":8.5,"samples":[8,22,30,18,45,12,61,48,68,67,48,29,28,19,46,23,48,78,59,54,36,23,55,52,26,70,44,28,29,70,29,42,35,18,10,8,8,8,33,18,39,41,36,25,49,40,21,45,48,13,79,100,35,29,45,26,49,27,44,15,60,60,31,43,24,44,37,11,8]},"127":{"duration":7.88,"samples":[8,36,15,56,100,72,48,58,55,19,13,47,70,33,37,15,52,49,53,61,18,51,43,30,21,9,8,8,8,8,35,44,83,35,51,45,22,59,39,44,56,56,32,59,65,41,42,15,43,46,35,19,36,37,68,69,70,26,13,41,30,67,42,25,60,63,48,10,8]},"128":{"duration":8.42,"samples":[8,52,97,100,86,75,40,53,60,21,45,32,17,34,44,39,41,27,14,76,64,28,63,61,32,50,45,13,58,69,46,8,8,8,8,8,59,78,46,20,23,35,65,91,70,53,51,74,38,48,36,49,49,50,50,58,15,9,44,84,58,23,62,17,61,73,55,12,8]},"129":{"duration":8.74,"samples":[9,46,48,71,33,76,39,57,54,46,39,63,43,54,77,39,25,85,78,72,47,15,9,8,81,92,29,70,99,81,39,100,73,69,54,69,70,73,12,40,19,9,8,9,66,43,90,73,36,61,51,49,62,22,66,51,47,79,51,74,63,59,72,38,90,70,32,16,8]},"130":{"duration":6.46,"samples":[8,8,75,15,56,91,69,94,100,50,45,57,36,45,37,64,54,35,39,28,8,8,8,9,60,36,69,76,31,58,53,18,21,50,50,28,46,54,63,48,27,33,18,8,8,12,59,53,57,58,63,67,63,52,22,64,58,43,36,43,32,23,58,26,45,53,25,9,8]}},"audio":["/modules/ascent/assets/audio/0.mp3","/modules/ascent/assets/audio/1.mp3","/modules/ascent/assets/audio/2.mp3","/modules/ascent/assets/audio/3.mp3","/modules/ascent/assets/audio/4.mp3"],"screens":["/modules/ascent/assets/gallery/show1.webp","/modules/ascent/assets/gallery/show2.webp","/modules/ascent/assets/gallery/show3.webp","/modules/ascent/assets/gallery/show4.webp","/modules/ascent/assets/gallery/show5.webp","/modules/ascent/assets/gallery/show6.webp","/modules/ascent/assets/gallery/show7.webp","/modules/ascent/assets/gallery/show8.webp","/modules/ascent/assets/gallery/show9.webp"],"logo":"/modules/ascent/assets/brand/learners-area-la-glass.svg","points":[[0.32151,0.6819],[0.31465,0.66542],[0.29098,0.61819],[0.26328,0.54441],[0.24822,0.47204],[0.24095,0.43256],[0.24086,0.42939],[0.23962,0.42949],[0.23681,0.42827],[0.23323,0.42479],[0.22977,0.41932],[0.22764,0.41357],[0.22765,0.40964],[0.22966,0.40878],[0.23439,0.41204],[0.26204,0.45531],[0.30884,0.54082],[0.36088,0.62236],[0.40962,0.66792],[0.46962,0.68299],[0.53211,0.68737],[0.58319,0.68687],[0.61313,0.68599],[0.61436,0.6869],[0.57987,0.683],[0.52332,0.67929],[0.46372,0.66717],[0.41126,0.65136],[0.3732,0.64053],[0.35542,0.63538],[0.36029,0.63605],[0.38707,0.64266],[0.43146,0.65508],[0.48518,0.67217],[0.54148,0.67684],[0.58587,0.68076],[0.61121,0.6828],[0.61532,0.68064],[0.60388,0.6829],[0.57166,0.67991],[0.52255,0.67556],[0.46427,0.66843],[0.40997,0.6507],[0.36641,0.63764],[0.34146,0.63059],[0.33878,0.63021],[0.35463,0.63716],[0.36788,0.64912],[0.35704,0.65931],[0.32379,0.65291],[0.3016,0.64531],[0.31128,0.65778],[0.35282,0.67755],[0.44649,0.68719],[0.4988,0.6678],[0.50715,0.64605],[0.48853,0.62932],[0.45583,0.61938],[0.4172,0.61467],[0.37889,0.61263],[0.35023,0.61264],[0.33553,0.61587],[0.33175,0.62499],[0.3326,0.63908],[0.33245,0.6528],[0.32735,0.66483],[0.31929,0.67442],[0.31122,0.68252],[0.30538,0.69109],[0.30488,0.7041],[0.30584,0.71056],[0.30618,0.69838],[0.30615,0.67431],[0.30602,0.65265],[0.30596,0.63971],[0.30615,0.63319],[0.30684,0.62752],[0.30765,0.62002],[0.30803,0.60963],[0.30725,0.59666],[0.30464,0.58201],[0.29974,0.56679],[0.29254,0.55213],[0.28361,0.53901],[0.27393,0.52806],[0.26472,0.51956],[0.25717,0.51349],[0.25218,0.50985],[0.25017,0.50857],[0.24877,0.50775],[0.24737,0.50737],[0.24599,0.50856],[0.24482,0.51276],[0.24489,0.51997],[0.24655,0.52739],[0.24721,0.53124],[0.24451,0.52884],[0.23951,0.51982],[0.23725,0.50639],[0.23651,0.49444],[0.2358,0.48649],[0.23512,0.4817],[0.23452,0.47859],[0.234,0.47622],[0.2336,0.47421],[0.23329,0.47247],[0.2331,0.471],[0.23301,0.46983],[0.23303,0.46898],[0.23315,0.46847],[0.23338,0.46831],[0.23372,0.46852],[0.23417,0.46909],[0.23471,0.47002],[0.23536,0.47131],[0.23611,0.47293],[0.23695,0.47486],[0.23788,0.47708],[0.23889,0.47955],[0.23998,0.48223],[0.24114,0.48508],[0.24235,0.48806],[0.2503,0.49773],[0.26837,0.51978],[0.28996,0.55281],[0.30771,0.5917],[0.3173,0.62737],[0.31985,0.6524],[0.31929,0.66579],[0.31897,0.6708],[0.32013,0.67166],[0.32128,0.67233],[0.32223,0.67291],[0.32284,0.67336],[0.32331,0.67373],[0.32375,0.67405],[0.32416,0.67429],[0.32452,0.67445],[0.32483,0.67384],[0.32498,0.66547],[0.3252,0.64444],[0.32618,0.60964],[0.32744,0.5692],[0.32741,0.53588],[0.32591,0.51704],[0.32445,0.51342],[0.32303,0.51292],[0.32148,0.51239],[0.31981,0.51185],[0.31645,0.51529],[0.30755,0.53283],[0.30021,0.54686],[0.29473,0.55645],[0.29207,0.55867],[0.29014,0.55668],[0.28707,0.55319],[0.28301,0.54859],[0.27825,0.54323],[0.27267,0.53451],[0.26653,0.52312],[0.26023,0.51136],[0.25412,0.50078],[0.24843,0.49203],[0.24326,0.48497],[0.23891,0.48035],[0.23572,0.47878],[0.23402,0.48059],[0.23346,0.48371],[0.23695,0.47486],[0.23767,0.4742],[0.23838,0.47352],[0.23909,0.47282],[0.23978,0.47211],[0.24045,0.47138],[0.24123,0.47079],[0.24229,0.4704],[0.24383,0.46973],[0.24575,0.46872],[0.24787,0.46739],[0.25004,0.46576],[0.25211,0.46383],[0.25392,0.46162],[0.25548,0.45936],[0.25685,0.4573],[0.25792,0.45555],[0.25859,0.45419],[0.25869,0.45321],[0.25838,0.45243],[0.25792,0.45163],[0.25732,0.45084],[0.25662,0.45009],[0.25583,0.44941],[0.25499,0.44883],[0.2541,0.44839],[0.25321,0.44811],[0.25215,0.44822],[0.25087,0.44884],[0.24943,0.44994],[0.24783,0.4514],[0.24608,0.45312],[0.24424,0.45505],[0.24237,0.45712],[0.2405,0.45928],[0.2387,0.46148],[0.23701,0.46365],[0.23546,0.46572],[0.2341,0.46763],[0.23296,0.46932],[0.23208,0.47072],[0.23144,0.47185],[0.23085,0.47294],[0.23031,0.474],[0.22976,0.47496],[0.22913,0.47571],[0.22844,0.47626],[0.22775,0.47668],[0.2271,0.47699],[0.22652,0.47724],[0.22607,0.47748],[0.22577,0.47774],[0.22568,0.47808],[0.2257,0.4784],[0.22578,0.47863],[0.22592,0.47876],[0.22611,0.47882],[0.22635,0.47879],[0.22665,0.4787],[0.22706,0.4786],[0.22758,0.47852],[0.22819,0.47843],[0.22888,0.47833],[0.22964,0.47822],[0.23045,0.47808],[0.2313,0.47791],[0.23216,0.47768],[0.23303,0.47741],[0.23389,0.47706],[0.23472,0.47663],[0.2355,0.47612],[0.23623,0.47551]]};
const $=s=>host.querySelector(s),all=s=>Array.from(host.querySelectorAll(s)),page=$('#page'),modal=$('#modal');
const site=location.origin,telegram='https://t.me/Learnersareaaccessbot',motion=matchMedia('(prefers-reduced-motion: reduce)');
let locale='uz',openPanel='',currentSlide=3,step=-1,example=0,revised=false,pending=false;
try{if(localStorage.getItem('la:lang:v12')==='en')locale='en'}catch{}
const t=(uz,en)=>locale==='uz'?uz:en;
const ico={
 tiles:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',moon:'M21.4 14.6A10 10 0 0 1 9.2 2.5a10 10 0 1 0 12.2 12.1Z',
 sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
 arrow:'M4 12h16m-7-7 7 7-7 7',external:'M5 19 19 5M5 5h14v14',less:'M19 12H5m7 7-7-7 7-7',down:'m6 9 6 6 6-6',up:'M12 20V4M5 11l7-7 7 7',
 globe:'M21.5 12A9.5 9.5 0 1 1 12 2.5a9.5 9.5 0 0 1 9.5 9.5Zm-19 0h19M12 2.5c-5 4-5 15 0 19 5-4 5-15 0-19Z',
 play:'M6.7 5.8q0-1.6 1.4-.8l11 6.2q1.4.8 0 1.6L8.1 19q-1.4.8-1.4-.8Z',pause:'M7 5h3v14H7zM14 5h3v14h-3z',
 spark:'M10 3q1 7.5 8 9-7 1-8 9-1.3-8-8-9 7.1-1 8-9Zm9-2v6M16 4h6m-2 12v4m-2-2h4',
 wand:'m4 20 12-12-3-3L1 17l3 3Zm5-11 3 3m5-10h4m-2-2v4m1 7v6m-3-3h6M5 2v4M3 4h4',plus:'M5 12h14M12 5v14',x:'m5 5 14 14M5 19 19 5',
 volume:'M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6M19 5q7 7 0 14',menu:'M3 8h18M3 16h18',
 tick:'m4 12 5 5L20 6',shield:'M12 2Q8 5 4 5v6q0 7 8 11 8-4 8-11V5q-4 0-8-3Zm-3.5 9 2.5 2.5 5-5',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6.8V12l3 2',expand:'M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5',refresh:'M5 6a9 9 0 1 1-1.5 10M4 2v6h6',download:'M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5',
 note:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',mouse:'M5 10a7 7 0 0 1 14 0v4a7 7 0 0 1-14 0zm7-3v3'
};
const i=k=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="${['play','pause'].includes(k)?'currentColor':'none'}" stroke="currentColor" stroke-width="${['play','pause'].includes(k)?1:1.65}" stroke-linejoin="round" stroke-linecap="round"><path d="${ico[k]}"/></svg>`;
const button=(cmd,label,cls='simple')=>`<button type="button" class="${cls}" data-cmd="${cmd}">${label}</button>`;
const circle=(cmd,label,icon,cls='')=>`<button type="button" class="circle ${cls}" data-cmd="${cmd}" title="${label}" aria-label="${label}">${i(icon)}</button>`;
const prism=(cmd,text,icon='arrow',cl='')=>button(cmd,`<span>${text}${i(icon)}</span>`,'prism '+cl);
const startLabel=()=>S.m===1?t('Testni davom ettirish','Resume test'):S.m===2?t('Natijamni ko‘rish','My result'):t('Bepul testni boshlash','Start free test');
const testCta=()=>prism('test',startLabel(),'arrow','start');
const brand=()=>`<a class="brand" data-native href="#top" aria-label="Learners Area"><img width="59" height="40" alt="" src="${art.logo}">Learners Area</a>`;
const label=(text)=>`<span class="caption"><b></b>${text}</span>`;
const pages=()=>[['plan',t('Qanday ishlaydi?','How it works')],['days',t('30 kunlik reja','30-day plan')],['overview',t('Natija','Results')],['platform',t('Mashqlar','Practice')],['faq','FAQ']];
const sections=()=>pages().map(([k,s])=>`<a class="tepa-havola" data-native href="#${k}">${s}</a>`).join('');
let systemStill=motion.matches;const prefersStill=()=>systemStill;
function nav(){
 return `<header id="bar"><div class="wrap nav">${brand()}<nav aria-label="${t('Asosiy menyu','Main menu')}">${sections()}</nav>
 <div class="tools">${skyToggle()}<div class="locales"><button class="lang" data-cmd="language" aria-expanded="false" aria-controls="loc">${i('globe')} ${locale.toUpperCase()} ${i('down')}</button><div id="loc" hidden>${['uz','en'].map((lang,k)=>button('set:'+lang,(k?'English':'O‘zbekcha')+(lang===locale?i('tick'):''))).join('')}</div></div>
 <a href="${site}/login" class="login">${t('Kirish','Sign in')}</a>
 <a href="${site}/register" class="prism signup"><span>${t('Hisob yaratish','Create account')}${i('external')}</span></a>
 <button data-cmd="menu" class="mobileNav" aria-label="${t('Menyu','Menu')}" aria-expanded="false" aria-controls="drawer">${i('menu')}</button></div></div>
 <div id="drawer" hidden>${sections()}${shortcuts("menuLesson")}</div><div class="scrollLine"></div></header>`
}
function steps(){return [
 [t('Darajangizni aniqlang','Find your level'),t('17 ta savolga javob bering. Natijangizdan qaysi ko‘nikmalarni rivojlantirish kerakligini bilib olasiz.','Answer questions in five areas, from Listening to Use of English. See which skills need more attention.')],
 [t('Maqsadingizni belgilang','Set your goal'),t('Testdan so‘ng maqsad ballingizni tanlang. Imtihon sanasini va kuniga qancha vaqt ajratishingizni kiriting.','Choose your target band, exam date and how much time you can set aside each day.')],
 [t('Reja bo‘yicha mashq qiling','Follow your plan'),t('Bugungi vazifalarni bajaring. Keyin xatolaringizni ko‘rib chiqing va yangi so‘zlarni takrorlang.','Open a task from your study plan each day. Review your mistakes after a test and revisit new vocabulary.')]
]}
const stepList=()=>steps().map(([a,b],k)=>`<div class="step ${step===k?'active':''}"><button data-cmd="step:${k}" aria-controls="step-note-${k}" aria-expanded="${step===k}"><span>0${k+1}</span>${a}${i('arrow')}</button><div class="detail" id="step-note-${k}" aria-hidden="${step!==k}"><div><p>${b}</p></div></div></div>`).join('');
const lessonList=()=>[
 ['Listening','Listening MCQ',t('Audioni tinglang. Javobni tanlaganingizdan so‘ng izohni o‘qing.','Listen to a recording, choose your answer and check the explanation.'),3],
 ['Reading','Academic Reading',t('Matndan javobingizni tasdiqlaydigan jumlani toping.','Find evidence in the passage to support your answer.'),4],
 ['Writing','Writing',t('Inglizcha jumlani davom ettiring. Keyin tahrirdan oldingi va keyingi misollarni solishtiring.','Finish the sentence in English. Then compare examples before and after editing.'),9],
 ['Speaking','Speaking',t('Savolga 30 soniya davomida ovoz chiqarib javob bering.','Answer the question aloud for 30 seconds.'),8],
 ['Vocabulary','Vocabulary',t('So‘zning ma’nosini eslashga harakat qiling. Javobni ochib, misolni o‘qing.','Try to recall the meaning, then reveal the definition and example.'),6],
 ['TED','TED & Podcasts',t('Xotira haqidagi qisqa audioni tinglang va savolga javob bering.','Listen to a short talk on memory and answer the question.'),2],
 ['Articles','Reading Articles',t('Parchani o‘qing va ajratilgan so‘zning ma’nosini aniqlang.','Use context to work out the meaning of the highlighted word.'),5],
 ['Speak or Die','Speak or Die',t('Bir daqiqa to‘xtamasdan gapirishga harakat qiling.','Try to speak for a full minute without stopping.'),7],
 [t('Reja','Plan'),t('30 kunlik reja','30-day plan'),t('Kunni tanlab, qanday tinglash mashqi rejalashtirilganini ko‘ring.','Choose a day to preview its listening task.'),1]
];
const examples=()=>[
 ['I think that public transport is very good because it helps to make traffic less bad.','Public transport reduces traffic congestion.',t('“Reduces traffic congestion” fikrni aniq ifodalaydi. “I think” va “very good” bu gapga yangi ma’no qo‘shmaydi.','“Reduces traffic congestion” gives a precise benefit. The original fillers add no new information.')],
 ['The number of people who used the train went up a lot between 2015 and 2020.','Rail passenger numbers rose sharply from 2015 to 2020.',t('“Rose sharply” yo‘lovchilar soni keskin oshganini bildiradi. Gapda ikkala sana ham saqlanadi.','“Rose sharply” captures both the direction and the scale of the change. The dates are still explicit.')],
 ['Many students use the internet for the purpose of learning new words.','Many students use the internet to expand their vocabulary.',t('Bu gapda maqsadni ifodalash uchun “to” yetarli. “Expand their vocabulary” ingliz tilida tabiiy eshitiladi.','“To” expresses purpose on its own. “Expand their vocabulary” is a natural collocation.')]
];
function exercise(){
 const [a,b,c]=examples()[example];
 return `<div class="trial"><div class="try-top"><span>${revised?t('RIWI taklifi','RIWI’s version'):t('Asl jumla','Example sentence')}</span>${button('sample','0'+(example+1)+' / 03 '+i('arrow'),'sample')}</div>
 <div class="sentence" aria-live="polite"><q lang="en">${revised?b:a}</q></div>
 ${revised?`<p class="why">${c}</p>`:''}
 <div class="trial-actions">${prism('rewrite',revised?t('Asl jumla','Original sentence'):t('Jumlani yaxshilash','Improve sentence'),revised?'refresh':'wand','mini')}\n${revised?button('sample',t('Keyingisi','Next')+' '+i('arrow'),'textual'):''}</div></div>`
}
const answers=()=>[
 [t('Testni hisob ochmasdan topshirsam bo‘ladimi?','Can I take the test without an account?'),t('Ha. 17 savollik test bepul. Barcha savollarga javob bergach, taxminiy darajangiz va har bir yo‘nalishdagi natijangizni ko‘rasiz.','Yes. The free 17-question test, once completed, gives you an estimated level and a breakdown by skill.')],
 [t('Natija rasmiy IELTS balli hisoblanadimi?','Is this an official IELTS band score?'),t('Yo‘q. Qisqa test qaysi darajadan boshlashni ko‘rsatadi. Rasmiy ball uchun IELTS imtihonini topshirish kerak.','No. This short test suggests a starting level for practice. An official band score requires an IELTS exam.')],
 [t('30 kunlik rejani qanday boshlayman?','How do I start the 30-day plan?'),t('Avval 17 ta savolga javob bering. Natija chiqqach, kunlik vaqt, maqsad ball va imtihon sanasini tanlang. Reja uch turdagi qisqa mashq va mustaqil shug‘ullanish uchun vaqt taklif qiladi.','Answer all 17 questions, then choose your daily study time, target band and optional exam date. The plan combines three short exercises with suggested time for independent work.')],
 [t('Mashqlar qanday tekshiriladi?','How is practice checked?'),t('Listening va Reading javoblari matndagi dalil bilan tekshiriladi. Writing’da berilgan fikrlarni bog‘laysiz. Javob saqlangan namunalar bilan solishtiriladi. Boshqa to‘g‘ri ifodalar ham bo‘lishi mumkin.','Listening and Reading answers include evidence. In Writing you link the ideas and compare your sentence with stored models. Other valid versions may exist.')],
 [t('Platformaga qanday kiraman?','How do I sign in?'),t('“Kirish” tugmasini bosing va Telegram orqali hisobingizni tasdiqlang. Yangi foydalanuvchi bo‘lsangiz, avval hisob yarating.','Select Sign in and verify your account through Telegram. If you are new, create an account first.')],
 [t('Savolim bo‘lsa, kimga murojaat qilaman?','Where can I get help?'),t('Savol va takliflaringizni Telegram orqali Learners Area administratoriga yuboring.','Contact the Learners Area administrator on Telegram.')]
];
Object.assign(ico,{flake:'M12 2v20M3.3 7l17.4 10m0-10L3.3 17M9 4l3 3 3-3M9 20l3-3 3 3M3 11l4-2-1-4m12 14-1-4 4-2M6 19l1-4-4-2m18-2-4-2 1-4',air:'M2 4l20-2-6 20-5-9L2 4Zm9 9L22 2',days:'M4 5h16v16H4zM8 2v5m8-5v5M4 10h16m-12 4h1m3 0h1m3 0h1M8 17h1m3 0h1',pencil:'M2 21l2-6L17 2l5 5L9 20zM14 5l5 5',lock:'M6 9h12v12H6zM9 9V6a4 4 0 0 1 8 0m-5 9v2',sound:'M2 11v2m4-6v10m4-14v18m4-15v12m4-9v6m4-4v2',star:'M12 1c1 8 3 10 11 11-8 1-10 3-11 11-1-8-3-10-11-11 8-1 10-3 11-11Z'});
let day=1,quizAnswers={},speakTimer,talkLeft=0,recall=false;
const pad=v=>String(v).padStart(2,'0');
const body3d=n=>`<div class="performer ${n}-model" aria-hidden="true"><canvas></canvas></div>`;
function headlineCopy(){
 if(S.m===2){
  if(!hasEstimate())return t('Javobsiz qolgan savollarni to‘ldiring. So‘ng qaysi mashqdan boshlashni bilib olasiz.','Answer the remaining questions to get your estimate and a suggested exercise.');
  const {idx,total}=score();
  return t(`Taxminiy darajangiz ${LV[idx]}. 17 ta savoldan ${total} tasiga to‘g‘ri javob berdingiz.`,`Your estimated level is ${LV[idx]}. You answered ${total} of 17 questions correctly.`)
 }
 if(S.m===1)return t(`${S.i+1}-savoldan davom eting. Test tugagach, natijangiz va mashq tavsiyasini ko‘rasiz.`,`Continue from question ${S.i+1}. Finish the test to see your results and a practice suggestion.`)
 return t('17 ta savolda darajangizni aniqlang. Rejangizda sizga qiyin bo‘lgan ko‘nikmalarga ko‘proq vaqt ajratiladi.','Answer 17 questions to see where you need practice. Get a daily plan that fits the time you have.')
}
function hero(){
 return `<section class="journey" id="top"><div class="stage">
 <div class="hero">
 <div class="plate"><img class="lake" fetchpriority="high" alt="" width="1672" height="941" src="${dawn?art.dawn:art.ice}"><div class="contact"></div>${body3d('hero')}</div>
 <canvas id="dust" aria-hidden="true"></canvas>
 <div class="wrap intro"><div class="copy">
 <div class="eyebrow"><b></b>${t('Ingliz tili darajasi','Level check')} <span></span>A1 – C2</div>
 <h1><span class="wordmark">IELTS</span> <em>${t('30 kunlik rejangiz','Your 30-day plan')}<svg viewBox="0 0 205 18" aria-hidden="true"><path d="M3 15Q72 -2 202 6Q104 4 31 14" /></svg></em></h1>
 <p>${headlineCopy()}</p>
 <div class="actions">${testCta()}${returnAction()}</div>
 <div class="trust">${progressCopy()}</div></div></div>
 <div class="base wrap"><div class="sceneBar"><button class="circle openTour" data-cmd="tour" aria-label="${t('Platforma bilan tanishish','Explore the platform')}" title="${t('Platforma bilan tanishish','Explore the platform')}">${i('tiles')}<span>${t('Platformani ko‘rish','Explore the platform')}</span></button></div><a class="explore"  aria-label="${t('Qanday ishlaydi?','How it works')}" data-native href="#plan">${i('mouse')}${t('Qanday ishlaydi?','How it works')} <i></i></a>
 <a class="directPlan" aria-label="${t('Rejani ko‘rish','Explore plan')}" data-native href="#days"><span>${t('Rejani ko‘rish','Explore plan')}</span><b>${t('Reja','Plan')}</b>${i('down')}</a></div>
 <button class="touchRiwi" data-cmd="ball" aria-label="${t('Qor to‘pini o‘ynatish','Toss a snowball')}" title="${t('Qor to‘pini o‘ynatish','Toss a snowball')}"></button>
 </div>
 <div class="wrap how" id="plan"><div class="sequence">${label(t('Qanday ishlaydi?','How it works'))}
 <h2>${t('Testdan keyin<br><em>nima qilasiz?</em>','After the test,<br><em>what comes next?</em>')}</h2>
 <div id="stepList">${stepList()}</div>
 </div><div class="folio"><div id="report" role="img" aria-label="IELTS Academic · SAMPLE. Listening 8.5, Reading 8.0, Writing 7.5, Speaking 8.0. Overall 8.0."></div>
 </div></div>
 <canvas id="origami" aria-hidden="true"></canvas><canvas id="dustType" aria-hidden="true"></canvas>
 <div class="resolution"><div class="overline">${t('Rejangiz shu yerdan boshlanadi','Your plan starts here')}</div>
 <div class="word">LEARNERS AREA</div>
 <div class="metrics">${[[17,t('ta savol','questions')],[10,t('daqiqa','minutes')],[5,t('yo‘nalish','skills')],[30,t('kunlik reja','days of practice')]].map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div><a data-native href="#days" class="toDays">${t('Rejani ochish','Open plan')} ${i('down')}</a>
 </div></div></section>`
}
let marks=new Set();
const minutes=()=>Number(S.mn)||60;
function clockSplit(){return routine(day).split}
function dayTitle(n){return locale==='uz'?n+'-kun':'Day '+n}
function dayLabel(n){return dayTitle(n)+", "+dailyLessons[n-1][0]+(marks.has(n)?t(', bajarildi',', completed'):'')}
const minuteOptions=()=>['30','45','60','90','120'].map(x=>`<option value="${x}" ${x===S.mn?'selected':''}>${x}${t(' daqiqa',' min')}</option>`).join('');
function setMinutes(value){
 S.mn=value;
 const chooser=$('#dailyTime');
 if(!chooser){savePublicDraft();return}chooser.value=value;storePlan();
 $('.dayHeading span').innerHTML=i('clock')+' '+minutes()+' '+t('daqiqa','min');
 all('.tasks .tasktime').forEach(node=>node.textContent=clockSplit()[+node.closest('.entry').dataset.task]+' min');
 if(currentSlide===1&&$('.demo .activity'))$('.demo .activity').innerHTML=activity(1)
 savePublicDraft()
}
onPage(document,'change',ev=>{
 if(ev.target.id==='dailyTime')setMinutes(ev.target.value)
});
function pop(el){if(!prefersStill())el.animate([{opacity:.25,transform:'translateY(9px)'},{opacity:1,transform:'none'}],{duration:410,easing:'cubic-bezier(.12,.64,.2,1)'})}
function tutor(){return `<section id="riwi" class="block"><div class="wrap study">
 <div class="indoor"><div class="window"></div>${body3d('desk')}</div>
 <div class="tutor reveal">${label(t('Writing · Jumla tahriri','Writing · Sentence editing'))}<h2>${t('Bir fikrni<br><em>aniqroq yozing.</em>','One idea.<br><em>A clearer sentence.</em>')}</h2>
 <div id="practice">${exercise()}</div></div></div></section>`}
function toolIcon(n){
 const source=[null,'assignments','video-lessons','listening','reading','grammar','vocabulary','flame','speaking','writing'][n];
 return `<img class="toolArt" alt="" width="48" height="48" src="${art.skills[source]}">`
}
function lab(){
 return `<section id="platform" class="block wrap">
 <div class="center">${label(t('Platforma ichida','Explore the platform'))}<h2>${t('Mashqni <em>tanlang.</em>','Choose <em>an exercise.</em>')}</h2></div>
 <div class="modes">${lessonList().map(([s,name,d,idx])=>`<button data-cmd="shot:${idx}" aria-pressed="${idx===currentSlide}">${toolIcon(idx)}${s}</button>`).join('')}</div>
 ${slideDeck()}<div class="demo reveal">${gallery()}</div><div class="moreTools">${shortcuts()}${button('tour',i('tiles')+t('Mashqlarni ochish','Explore lessons'),'textual')}</div></section>`
}
const clips={3:'The workshop was originally due to start at nine. To give everyone time to travel, we have moved the start to half past ten.',2:'What is the secret of a strong memory? Instead of reading a new word five times, close the book and try to recall it. Each time you retrieve it, the connection becomes stronger.'};
function activity(n){
 const q={3:['When will the workshop start?',['9:00','10:00','10:30'],2,'Half past ten = 10:30.'],
 4:['Why did the team move the sensors?',['To avoid the shade','To get more sunlight for plants','To record the wind'],0,'“In the shade” explains why the first readings were lower.'],
 2:['What does the speaker recommend?',['Copying the book','Recalling a word from memory','Reading the same word five times'],1,'“Try to recall it” means actively retrieving the word.'],
 5:['What does “retain” mean here?',['Keep','Hide','Lose'],0,'The plants keep water available for later use.']};
 let extra='';
 if(clips[n])extra=`${soundBar(n)}<details class="trans"><summary>${t('Matnni ko‘rish','Transcript')}${i('down')}</summary><p lang="en">${clips[n]}</p></details>`;
 if(n===4||n===5)extra=`<blockquote lang="en">${n===4?'The first temperature readings were unexpectedly low. The team discovered that the sensors were in the shade for most of the day, so they moved them to an open field.':'During dry spells, some alpine plants <strong>retain</strong> water in their thick leaves. They can survive for weeks without fresh rainfall.'}</blockquote>`;
 if(q[n]){
 const [title,answers,ok,why]=q[n],a=quizAnswers[n];
 return extra+`<h3 lang="en">${title}</h3><div class="options">${answers.map((label,k)=>`<button data-cmd="pick:${k}" class="${a!==undefined&&k===ok?'yes':a===k?'no':''}" aria-pressed="${a===k}">${a!==undefined&&k===ok?i('tick'):a===k?i('x'):''}${label}</button>`).join('')}</div><div class="feedback" aria-live="polite">${a===undefined?'':(a===ok?t('To‘g‘ri. ','Correct. '):t('Izoh. ','Explanation. '))+why}</div>`;
 }
 if(n===1&&!profile)return `<h3>${t('30 kunlik shaxsiy reja','Your 30-day plan')}</h3><p>${t('17 ta savolga javob bering. Natijangizga qarab mavzular va kunlik mashqlarni tanlaymiz.','Answer 17 questions to match your daily practice and topics to your skills.')}</p>${testCta()}`;
 if(n===1)return `<div class="miniCal">${[1,2,3].map(d=>button('miniDay:'+d,t(d+'-kun','Day '+d),d===Math.min(day,3)?'yes':'')).join('')}</div><h3>Listening Test ${Math.min(day,3)}</h3><p>${tasklist(Math.min(day,3))[0][2]} · ${routine(Math.min(day,3)).split[0]} min</p>${button('allDays',t('30 kunni ko‘rish','View 30 days')+i('arrow'),'textual')}`;
 if(n===6)return `<small>Academic vocabulary</small><h3>${recall?t('dalil, isbot','proof or supporting facts'):'evidence'}</h3><p lang="en">${recall?'The study provides evidence of a link between sleep and memory.':'/ˈev.ɪ.dəns/ · noun'}</p>${button('flip',i('refresh')+(recall?t('So‘zga qaytish','Show word'):t('Ma’nosini ochish','Reveal meaning')),'textual')}`;
 if(n===9)return `<label>${t('Ingliz tilida bitta gap yozing.','Write a sentence in English.')}<textarea rows="3" maxlength="450" placeholder="I learn best when…" class="writingBox"></textarea></label><div class="wc"></div>${button('writing',t('Tahrir misollarini ko‘rish','See editing examples')+i('arrow'),'textual')}`;
 return `<small>IELTS Speaking · ${n===8?'Part 1':'Part 2'}</small><h3 lang="en">${n===8?'What is your favourite time of day to study? Why?':'Describe a place where you feel inspired. Where is it and what makes it special?'}</h3>
 <div class="speaking">${button('talk',i('clock')+(talkLeft?t('To‘xtatish','Stop'):t('Vaqtni boshlash','Start timer')),'textual')}<output>${pad(talkLeft|| (n===8?30:60))} s</output></div>`
}
// Each module has its own persistent textured plane. Selecting a new one
// changes the camera-space poses without swapping the exposed screenshots.
function shotImage(index,title,zoom=false){
 return `<img draggable="false" width="1190" height="625" decoding="async" loading="${zoom?'eager':'lazy'}" src="${art.screens[index-1]}" alt="${title}">`
}
function slideDeck(){
 const list=lessonList();
 return `<div class="viewer" role="region" aria-label="${t('Platforma galereyasi','Platform gallery')}">
  <div class="gallery-stack" tabindex="0" aria-label="${t('Chapga yoki o‘ngga suring','Swipe left or right')}" aria-keyshortcuts="ArrowLeft ArrowRight">${list.map(([,title,,id])=>`<button class="frame" data-cmd="view:${id}" aria-label="${title} · ${t('Ko‘rish','View')}">${shotImage(id,title)}<span class="circle">${i('expand')}</span></button>`).join('')}</div>
  <div class="readout">${circle('backImage',t('Oldingi rasm','Previous image'),'less')}<div class="slide-label"><strong aria-live="polite"></strong><span class="scrub-track" aria-hidden="true"><i></i></span></div>${circle('nextImage',t('Keyingi rasm','Next image'),'arrow')}</div>
 </div>`
}
function lightbox(){
 const [short,title,desc,index]=lessonList().find(a=>a[3]===currentSlide);
 return `<div class="zoom-head"><h2 id="dialogTitle">${title}</h2></div><div class="wide-shot">${shotImage(index,title,true)}</div><div class="shot-line">${circle('backImage',t('Oldingi rasm','Previous image'),'less')}<p>${desc}</p>${circle('nextImage',t('Keyingi rasm','Next image'),'arrow')}</div>`
}
// Interpolated camera poses. Distance is fractional during a drag.
function layoutSlides(pos,tracking=false){
 const stack=$('.gallery-stack');if(!stack)return;
 const cards=Array.from(stack.children),count=cards.length;
 const angles=[0,26,42,54,59],depth=[0,-130,-228,-310,-350],spread=[0,35,55,62,67];
 cards.forEach((node,j)=>{
  const d=(j-pos+1.5*count)%count-count*.5,side=Math.sign(d);
  const dist=Math.min(4,Math.abs(d)),k=Math.round(dist),a=Math.min(3,Math.floor(dist));
  const val=values=>values[a]+(values[a+1]-values[a])*(dist-a);
  const turn=Math.sin(Math.PI*Math.min(1,dist));
  const x=side*val(spread), y=dist*1.1-turn*3.8;
  node.style.transform=`translate3d(${x}%,${y}%,${val(depth)+turn*41}px) rotateY(${side*(-val(angles)+turn*10)}deg) rotateZ(${side*dist*1.9}deg)`;
  node.style.zIndex=String(60-Math.round(12*dist));
  node.dataset.layer=k;
  if(tracking){
    node.style.opacity=String(Math.max(0,Math.min(1,3-dist)));
    node.style.visibility=dist<3?'visible':'hidden';
  }else{
    node.style.removeProperty('visibility');node.style.removeProperty('opacity');
    node.inert=k>2;node.tabIndex=k>1?-1:0;
    node.setAttribute('aria-current',String(!k));
  }
 })
}
function placeSlides(){
 const list=lessonList(),pos=list.findIndex(row=>row[3]===currentSlide);
 layoutSlides(pos);
 $('.readout strong').textContent=pad(pos+1)+' / '+pad(list.length)+'   ·   '+list[pos][1];
 if(openPanel==='image')$('.inside').innerHTML=lightbox();
 $('.scrub-track i').style.transform='translateX('+pos*100+'%)';
 const tab=$('.modes [aria-pressed="true"]');
 if(tab&&tab.parentElement.scrollWidth>tab.parentElement.clientWidth){
  const rail=tab.parentElement;
  rail.scrollTo({left:rail.scrollLeft+tab.getBoundingClientRect().left-rail.getBoundingClientRect().left+tab.offsetWidth/2-rail.clientWidth/2,behavior:prefersStill()?'instant':'smooth'})
 }
}
function gallery(zoom=false){
 const list=lessonList(),pos=list.findIndex(x=>x[3]===currentSlide),[short,title,desc,index]=list[pos];
 return `<div class="demoHead"><div class="caption"><b></b> ${t('Namuna','Sample')} · ${pad(pos+1)} / 09</div><div class="arrows">${circle('prev',t('Oldingi','Previous'),'less')}${circle('next',t('Keyingi','Next'),'arrow')}${zoom?'':circle('enlarge',t('Kattalashtirish','Enlarge'),'expand')}</div></div>
 <div class="demoBody"><div class="info">${zoom?'':toolIcon(index)}<h2 ${zoom?'id="dialogTitle"':''}>${title}</h2><p>${desc}</p>${zoom?'<div class="tour-preview">'+shotImage(index,title,true)+'</div>':''}</div><div class="activity">${activity(index)}</div></div>`
}
function closing(){
 return `<section class="wrap questions reveal block" id="faq"><div>${label('FAQ')}<h2>${t('Ko‘p beriladigan<br><em>savollar.</em>','Frequently asked<br><em>questions.</em>')}</h2></div>
 <div class="folds">${answers().map(([q,a],k)=>`<details name="faq"><summary>${q}${i('plus')}</summary><p>${a}${k===5?`<a href="${telegram}" target="_blank" rel="noopener">Telegram ${i('external')}</a>`:''}</p></details>`).join('')}</div></section>
 <section class="peak"><div class="summit">${body3d('win')}</div><div class="wrap reveal">
 <span class="awardLink">IELTS Academic · ${t('8.0 ball namunasi','Sample band 8.0')}</span>
 <h2>${t('Bugun nimani<br><em>mashq qilasiz?</em>','What will you<br><em>practise today?</em>')}</h2>
 <div class="actions">${testCta()}<a class="textual" href="${site}/register">${t('Hisob yaratish','Create account')}${i('external')}</a></div></div></section>
 <footer class="wrap">${brand()}<span>© 2026 Learners Area</span><div class="out"><a href="${site}/ielts">IELTS ${i('external')}</a><a target="_blank" rel="noopener" href="${telegram}">Telegram ${i('external')}</a></div><a data-native href="#top" aria-label="${t('Boshiga','Back to top')}" class="circle">${i('up')}</a></footer>`
}
function assemble(){
 document.documentElement.classList.toggle('dawn',dawn);
 document.documentElement.lang=locale;document.title=t('Learners Area — IELTS uchun kunlik reja','Learners Area — Your daily IELTS plan');
 page.innerHTML=nav()+`<main>${hero()}${studyPath()}${overview()}${lab()}${tutor()}${closing()}<div class="shard" aria-hidden="true"></div></main>`;
 page.style.setProperty('--mountains','url('+art.glacier+')');placeSlides();setupMotion();syncDemo();watchSummit();
}

// One connected Listening / Reading / Writing lesson per day.
// Store the right answer first in the authoring data. Order is rotated at display.
const dailyLessons=`Library|When does the library close during exams?|8 pm|6 pm|7 pm|During the exams|Odatdagi vaqt bilan imtihon davridagi vaqtni ajrating.|On Sundays, the library doors stay shut. Borrowed books can still be left in the box outside.|What can students do on Sunday?|Return a book|Browse the shelves|Use the study room|left in the box outside|The doors are shut. Students can still return books.|although|Although the doors are shut, students can still return books.
Course fees|What is included in the fee?|Lunch|Transport|Accommodation|includes your lunch|Includes so‘zidan keyin narxga kiradigan xizmat aytiladi.|The full price is £40. Students who book before Friday pay £10 less. Later bookings cost the full amount.|How much does a student pay on Wednesday before the deadline?|£30|£40|£10|£10 less|I booked early. My ticket was cheaper.|because|My ticket was cheaper because I booked early.
Timetables|When will the session take place?|Thursday|Tuesday|Friday|So Thursday it is|Yakuniy qarorni avvalgi rejadan ajrating.|The morning class has moved to Room 12. The afternoon class will stay in Room 8 until the end of term.|Which class has a new room?|The morning class|Both classes|The afternoon class|morning class has moved|The class moved. The teacher stayed the same.|but|The class moved, but the teacher stayed the same.
Directions|Where should you turn left?|At the fountain|At the café|At the studio|turn left at the fountain|Walk past biror joy yonidan o‘tib ketishni anglatadi.|The north gate opens directly onto the garden. Visitors with bicycles must use the east gate, where the racks are located.|Which gate should cyclists use?|The east gate|The north gate|Either gate|must use the east gate|Park your bike. Enter the garden.|before|Park your bike before you enter the garden.
Admission|What should online customers bring?|A student card|A printed receipt|A bank statement|just bring your student card|Just va no need iboralariga e’tibor bering.|Entry is free for members. Guests must buy a ticket unless they are under twelve.|Who can enter free without membership?|An eleven-year-old|A teenager aged fifteen|An adult guest|unless they are under twelve|Children can enter free. They must be under twelve.|if|Children can enter free if they are under twelve.
Transport|How did the speaker travel?|By train|By bicycle|By car|took the train instead|Instead so‘zi reja o‘zgarganini bildiradi.|After the cycle lane opened, fewer people drove to work. Train use stayed level, while bike journeys doubled.|Which form of travel saw no change?|Rail|Car|Bicycle|Train use stayed level|Car use fell. Rail use stayed level.|while|Car use fell while rail use stayed level.
Boat trips|How many people can travel on the boat they hired?|18|12|30|space for eighteen|Raqam qaysi qayiq haqida aytilganini aniqlang.|Each tour needs at least six passengers. If fewer people book, the operator offers a refund or another date.|What happens when only four people book?|They can choose a refund|The boat sails as usual|They lose the entire fee|offers a refund or another date|Six passengers are required. With fewer, the trip is cancelled.|unless|The trip is cancelled unless at least six passengers book.
Exhibitions|When can people first buy tickets?|March|April|May|go on sale in March|Savdo boshlanishi va ko‘rgazma ochilishi ikki xil sana.|The paintings will stay in the main hall until June. After that, only digital copies will be on display.|What will visitors see in July?|Digital reproductions|The original paintings|Empty walls|only digital copies|The show opens in May. Tickets go on sale earlier.|before|Tickets go on sale before the show opens in May.
Housing|Why did the speaker move?|It was too noisy|The rent went up|College was too far away|noise kept me awake|That’s why iborasidan oldingi sababni toping.|The new flats cost slightly more to rent. However, heating is included, so most tenants now spend less overall.|Why has total spending fallen?|Heating is covered|Rent has dropped|The flats are smaller|heating is included|The rent is higher. Total costs are lower.|despite|Despite the higher rent, total costs are lower.
Recycling|Which bags are for bottles?|Green|Blue|Both colours|Bottles go in the green ones|Ones so‘zi bu yerda bags o‘rnida kelgan.|Glass collections have changed from weekly to fortnightly. Paper is still collected every Monday.|How often is glass now collected?|Every two weeks|Twice a week|Every Monday|weekly to fortnightly|Paper is collected weekly. Glass is collected every two weeks.|whereas|Paper is collected weekly, whereas glass is collected every two weeks.
Museum|How long is the tour including the tower?|80 minutes|60 minutes|20 minutes|another twenty minutes|Another qo‘shimcha vaqtni anglatadi. Ikki muddatni qo‘shing.|Only the ground floor is open during repairs. The museum has reduced admission prices to reflect the limited access.|Why are tickets cheaper?|Some areas are closed|Demand has fallen|The museum is moving|limited access|Repairs have closed two floors. Ticket prices have fallen.|so|Repairs have closed two floors, so ticket prices have fallen.
Academic texts|What was difficult for the speaker?|Understanding the writer’s position|Reading the graphs|Locating the figures|what the author believed|Struggled with iborasi qiyinchilikni ko‘rsatadi.|The review praises the depth of the research but argues that the author dismisses alternative explanations too quickly.|What does the reviewer question?|The treatment of other explanations|The amount of research|The quality of the illustrations|dismisses alternative explanations too quickly|The research is thorough. The conclusion is too narrow.|although|Although the research is thorough, the conclusion is too narrow.
Attendance|What happened to attendance?|It stayed almost the same|It doubled|It fell sharply|hardly changed|Hardly changed deyarli o‘zgarmadi degani.|The hall gained 100 seats, raising capacity from 400 to 500. Average attendance remained at 300.|What percentage of the new capacity is used on average?|60%|75%|80%|raising capacity from 400 to 500|Capacity rose from 400 to 500. Attendance stayed at 300.|while|Capacity rose from 400 to 500 while attendance stayed at 300.
Plant growth|What differed between the two groups of plants?|Light exposure|Water supply|Soil type|considerably more light|The same amount o‘zgarmagan omilni bildiradi.|Two groups of seedlings received identical amounts of light. Only one group was given extra nutrients, and this group developed larger leaves.|Which variable did researchers change?|Nutrient supply|Light levels|Leaf size at the start|given extra nutrients|The seedlings received extra nutrients. They developed larger leaves.|which|The seedlings which received extra nutrients developed larger leaves.
Walking routes|Which route is recommended after a storm?|The hill route|The river path|The station road|better off taking the hill route|Better off tavsiyani bildiradi.|The coastal track is open all year, but the ferry back to the village only operates in summer. In winter walkers must return on foot.|What changes in winter?|The return journey|Access to the track|The length of the coast|must return on foot|The ferry stops in winter. Walkers return on foot.|when|When the ferry stops in winter, walkers return on foot.
Fieldwork|Why did the team start early?|To avoid traffic noise|To find more birds|To catch the sunrise|to avoid traffic noise|Rather than keyingi taxminni rad etadi.|Researchers counted nests instead of individual birds. Birds could move between sites and be recorded more than once.|Which problem did this method address?|Double counting|Missing equipment|Changes in weather|recorded more than once|The team counted nests. They wanted to avoid counting birds twice.|to avoid|The team counted nests to avoid counting birds twice.
Funding|What can the grant pay for?|Travel|Equipment|Tuition|only use it for travel|It turns out kutilgan va haqiqiy holatni ajratadi.|The award covers train tickets but excludes meals. Applicants must submit their receipts within four weeks of returning.|Which expense is eligible?|Rail fares|Lunch|A hotel room|covers train tickets|The grant covers rail fares. It excludes meals.|but|The grant covers rail fares but excludes meals.
Interviews|Where was the second round held?|In a laboratory|On the phone|At home|invited everyone into the lab|First va second round ketma-ketligini ajrating.|Before recording interviews, the team removed names from all files. Each participant was assigned a code to protect their identity.|Why were codes used?|To keep identities private|To check spelling|To sort people by age|to protect their identity|The team assigned codes. This protected participants’ identities.|so that|The team assigned codes so that participants could remain anonymous.
Preferences|Who clearly preferred evening classes?|Students|Teachers|Both groups|Most students preferred|Most ko‘pchilikni, evenly divided esa deyarli teng taqsimotni bildiradi.|Survey responses came mainly from full-time students. The researchers warned against applying the findings to part-time learners.|What limitation is highlighted?|One group was underrepresented|The survey was too long|The result was published late|mainly from full-time students|Few part-time learners replied. The findings may not apply to them.|since|Since few part-time learners replied, the findings may not apply to them.
Access|What is the priority this year?|Improving the entrance|Repairing the roof|Replacing the windows|make the entrance accessible|This year iborasi joriy vazifaga ishora qiladi.|A ramp was installed in January. By March the number of visitors using the side entrance had fallen, although total visits rose.|What fell after January?|Use of the side entrance|Total visitor numbers|The cost of admission|visitors using the side entrance had fallen|Total visits increased. Fewer people used the side entrance.|even though|Fewer people used the side entrance even though total visits increased.
Forecasts|What became more accurate?|Predicted arrival times|Passenger counts|Ticket prices|accuracy of our arrival estimates|Kutilgan foyda va amalda yaxshilangan jihatni adashtirmang.|The forecast correctly predicted that demand would rise. However, the actual increase was twice as large as expected.|What did the forecast underestimate?|The size of the increase|The initial cost|The direction of change|twice as large as expected|Demand rose by 20%. The forecast was 10%.|twice|The rise in demand was twice the predicted increase.
Visitor behaviour|Why might people have stayed longer?|They examined the exhibits more carefully|They read more labels|They waited for guides|perhaps because they looked more closely|Perhaps ehtimolni anglatadi.|Visitors who used audio guides spent longer at the exhibition. The study did not ask whether those visitors already had a stronger interest in art.|What possible explanation was overlooked?|Prior interest in art|Guide availability|Admission prices|stronger interest in art|Visitors stayed longer. They may have liked art already.|may have|Visitors who stayed longer may have had a greater interest in art.
Research claims|What does the report establish?|An association|A definite cause|No connection|a link between sleep and memory|A link bog‘liqlikni bildiradi. Sabab alohida isbot talab qiladi.|People living near parks reported greater wellbeing. The authors noted that the survey could not determine whether the parks were responsible.|Which conclusion is supported?|Proximity and wellbeing were linked|Parks always improve health|Parks had no effect|could not determine whether the parks were responsible|Living near parks is linked to wellbeing. The cause is unclear.|although|Although living near parks is linked to wellbeing, the cause remains unclear.
Business costs|Why did profit grow so little?|Delivery became more expensive|Sales declined|Prices doubled|higher delivery costs|Sales savdo hajmini, profit esa foydani anglatadi.|A shop sold fewer items following a price rise. Revenue still grew because the increase in price outweighed the fall in volume.|Why did revenue grow?|Higher prices offset lower sales volume|The shop sold more items|The shop cut prices|outweighed the fall in volume|Prices rose. Sales volume fell. Revenue grew.|despite|Despite selling fewer items, the shop earned more revenue after raising prices.
Drought|Which trees required the most care?|Newly planted ones|The oldest ones|All trees equally|recently planted ones|It was ... that urg‘u berilayotgan guruhni ajratadi.|Deep roots allowed older trees to reach water below the dry surface. Young trees depended on rainfall near the top of the soil.|What helped older trees survive?|Access to deeper water|A higher rate of rainfall|More surface moisture|reach water below the dry surface|Older trees had deep roots. They could reach water.|because|Older trees could reach water because their roots were deep.
Surveys|What worried the speaker about surveys?|Truthfulness of responses|The cost|The time required|how honestly people answered|But so‘zidan keyin asosiy e’tiroz keladi.|Participants answered sensitive questions more openly when their names were removed. The number of responses, however, did not change.|What improved with anonymity?|Openness|Response rate|Speed|more openly|Names were removed. Participants were more open.|once|Once their names were removed, participants answered more openly.
Expeditions|What went wrong on the trip?|Spare batteries were left behind|The camera froze|The tent broke|left at base camp|The problem was aniq muammoni ko‘rsatadi.|The team packed a second radio in case the first one failed. In the end, both devices worked throughout the expedition.|Was the extra radio needed as a replacement?|No, both worked|Yes, on the first day|Yes, in cold weather|both devices worked throughout|They packed a second radio. The first one might fail.|in case|They packed a second radio in case the first one failed.
Sponsorship|What saved the project?|A local company offered support|The first sponsor returned|Expenses disappeared|local company then stepped in|Stepped in yordam berishga kirishdi degan ma’noda.|After losing its main sponsor, the festival attracted many small donations. Together they covered half the shortfall, so the programme was shortened.|Why was the programme reduced?|Donations covered only part of the gap|The main sponsor requested it|There were no donations|covered half the shortfall|People donated money. The festival still had to cut events.|despite|Despite receiving donations, the festival had to cut events.
Replication|What differed in the second experiment?|The measuring instrument|The main finding|The subject of the study|different measuring instrument|Despite farqli jihatni ta’kidlaydi.|Two teams used the same method in different cities. Both found a slight increase in cycling, although the increase was larger in the second city.|What did the results have in common?|The direction of change|The exact percentage|The location|Both found a slight increase|The size of the change varied. Both cities saw more cycling.|although|Although the size of the change varied, cycling increased in both cities.
Course review|What would the speaker change?|Time for discussion|Lecture content|The course venue|allow more time for discussion|Leave ... as they are o‘zgarishsiz saqlashni anglatadi.|At the end of the course, most learners requested more practice time. The tutors decided to replace one weekly lecture with a workshop.|How will the tutors respond?|They will substitute a workshop for a lecture|They will add a lecture|They will shorten every lesson|replace one weekly lecture with a workshop|Students wanted more practice. The tutors replaced a lecture.|in response to|In response to requests for more practice, the tutors replaced a lecture with a workshop.`.split('\n').map(row=>row.split('|'));

// Dock and the score map open the same lessons as the platform gallery.
function shortcuts(prefix='quick'){
 return `<div class="subjects" role="group" aria-label="${t('Mashqni tanlang','Choose a lesson')}">${lessonList().slice(0,4).map(([name,,,id])=>`<button data-cmd="${prefix}:${id}"><img width="40" height="40" src="${art.skills[name.toLowerCase()]}" alt="">${name}</button>`).join('')}</div>`
}
function profileData(){
 if(S.m===2)return score();
 return {sk:{l:[3,3],r:[3,4],u:[3,4],g:[3,4],v:[1,2]},total:13,rk:[['v',.5]]}
}
function suggestion(k){
 const [text,action]={
  l:[t('Audioda ikkita vaqt aytiladi. Uchrashuv qaysi vaqtga ko‘chirilganini tinglab toping.','Listen for two different times. Which one is the new start time for the workshop?'),3],
  r:[t('Avval savolni o‘qing. Keyin matndan javobingizni tasdiqlovchi jumlani toping.','Read the question first. Then find the sentence that supports your answer.'),4],
  u:[t('Matndagi “retain” so‘zini boshqa so‘z bilan almashtiring. Jumla ma’nosi o‘zgarmasligi kerak.','Replace “retain” with another word. Check that the sentence still has the same meaning.'),5],
  g:[t('“I learn best when…” jumlasini davom ettiring. “When”dan keyin ega va fe’lni ishlating.','Finish “I learn best when…” with a subject and a verb. Check that the two verbs agree with their subjects.'),9],
  v:[t('Inglizcha so‘zning ma’nosini eslang. Kartani oching va so‘z misolda qanday ishlatilganini tekshiring.','Recall the meaning of the word. Turn over the card to see how it works in a sentence.'),6]
 }[k];
 return `<div><strong>${SK[k]}</strong><span>${t('Mashq tavsiyasi','Suggested exercise')}</span></div><p>${text}</p>${button('rec:'+action,t('Mashqni ochish','Open exercise')+i('arrow'),'recAction')}`
}
function chooseSkill(k){
 const root=$('#overview');
 for(const btn of root.querySelectorAll('[data-cmd^="skill:"]'))btn.setAttribute('aria-pressed',btn.dataset.cmd==='skill:'+k);
 for(const node of root.querySelectorAll('[data-point]'))node.classList.toggle('selected',node.dataset.point===k);
 const tip=root.querySelector('.skillNote');
 tip.innerHTML=suggestion(k);pop(tip)
}
function profileMap(){
 const sample=S.m!==2,{sk,total,rk}=profileData();
 const selected=rk[0][0];
 const axes=['l','r','g','u','v'];
 const point=(k,s=1)=>{
   const a=axes.indexOf(k)*Math.PI*.4;
   return [200+141*s*Math.sin(a),200-141*s*Math.cos(a)].map(x=>x.toFixed(2))
 };
 const data=k=>point(k,sk[k]?.[1]?sk[k][0]/sk[k][1]:0);
 return `<div class="mapFrame">
 <div class="mapPlot">
 <svg viewBox="0 0 400 400" aria-hidden="true" fill="none">
 <defs>
  <linearGradient id="glaze" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#5dfcf1"/><stop offset=".64" stop-color="#64bbff"/><stop offset="1" stop-color="#b59eff"/></linearGradient>
  <radialGradient id="polar"><stop stop-color="#356ae8" stop-opacity=".07"/><stop offset=".75" stop-color="#5382f1" stop-opacity=".29"/><stop offset="1" stop-color="#55fff6" stop-opacity=".41"/></radialGradient>
 </defs>
 <g stroke="#aee2ff" stroke-width=".65">
 <circle cx="200" cy="200" r="164" opacity=".21"/><circle cx="200" cy="200" r="157" stroke-width="4" stroke-dasharray=".85 7.37" opacity=".4"/>
 ${[.2,.4,.6,.8,1].map(s=>`<polygon points="${axes.map(k=>point(k,s)).join(' ')}" opacity="${s===1?.48:.24}"/>`).join('')}
 ${axes.map(k=>`<path d="M200 200L${point(k)}" opacity=".4" stroke-dasharray="2 3"/>`).join('')}
 </g><g class="dataWave">
 <polygon points="${axes.map(data).join(' ')}" fill="url(#polar)" stroke="url(#glaze)" stroke-width="2.3" stroke-linejoin="round"/>
 ${axes.map(k=>`<g data-point="${k}" class="${k===selected?'selected':''}" transform="translate(${data(k)})"><circle r="12" fill="#82fbff" opacity=".2"/><circle r="4.1" fill="#03142d" stroke="#a4fdff" stroke-width="2"/></g>`).join('')}
 </g></svg>
 ${axes.map(k=>`<button data-cmd="skill:${k}" class="pin pin-${k}" aria-pressed="${selected===k}">${SK[k]}<strong>${(sk[k]||[0,0]).join('/')}</strong></button>`).join('')}
 </div></div>
 <div class="mapWords">${label(sample?t('Test natijasi · Namuna','Sample result'):t('Test natijangiz','Your test result'))}
 <h2>${t('Qaysi ko‘nikmani<br><em>kuchaytirasiz?</em>','Which skill<br><em>comes next?</em>')}</h2>
 <p>${sample?t('Namunada 17 ta savolga 13 ta to‘g‘ri javob berilgan. Mashq tavsiyasini ko‘rish uchun diagrammadan yo‘nalish tanlang.','This example shows 13 correct answers out of 17. Choose a skill on the chart for a practice task.'):`<b>${hasEstimate()?LV[score().idx]+' · ':''}${total} / 17</b> &nbsp;${!hasEstimate()?t('Baholash uchun barcha savollarga javob bering.','Answer all questions for an estimate.'):total===17?t('Barcha javoblaringiz to‘g‘ri. Mashq uchun yo‘nalish tanlang.','All correct. Choose a skill to practise.'):t('Avval '+SK[selected]+' bo‘yicha mashq qiling. Boshqa tavsiyalarni diagrammadan tanlashingiz mumkin.','Start with '+SK[selected]+'. Choose another skill on the chart for more practice.')}`}</p>
 <div class="skillNote" aria-live="polite">${suggestion(selected)}</div>
 </div>`
}
function overview(){
 return `<section id="overview" class="block"><div class="wrap reveal profile"><div class="chartAnchor" aria-hidden="true"></div><div class="profileInner">${profileMap()}</div></div></section>`
}
function refreshProfile(){
 $('.copy p').textContent=headlineCopy();
 const target=$('.profileInner');
 if(target)target.innerHTML=profileMap()
}

// The lake is an artwork. Lighting, powder, the plane and the character
// use the same measured bounds and clock, including the touch target.
let dawn=true;
try{dawn=localStorage.getItem('la:light')!=='night'}catch{}
function skyToggle(){
 return circle('sky',dawn?t('Tungi manzara','Night scene'):t('Tong manzarasi','Day scene'),dawn?'moon':'sun','skySwitch')
}
async function changeSky(){
 const next=!dawn,img=new Image();
 img.src=next?art.dawn:art.ice;
 try{await img.decode()}catch{return}
 if(signal.aborted||dawn===next)return;
 const render=()=>{if(signal.aborted)return;
 dawn=next;try{localStorage.setItem('la:light',dawn?'day':'night')}catch{}
 const hero=$('.hero'),btn=$('.skySwitch');
 document.documentElement.classList.toggle('dawn',dawn);
 $('.lake').src=img.src;
 btn.innerHTML=i(dawn?'moon':'sun');
 btn.title=dawn?t('Tungi manzara','Night scene'):t('Tong manzarasi','Day scene');
 btn.setAttribute('aria-label',btn.title);
 measure();
 };
 const root=document.documentElement;
 if(!prefersStill()&&document.startViewTransition){
  const bounds=$('.skySwitch').getBoundingClientRect();
  root.style.setProperty('--sunX',bounds.left+bounds.width/2+'px');
  root.style.setProperty('--sunY',bounds.top+bounds.height/2+'px');
  root.classList.add('skyWipe');
  const vt=document.startViewTransition(render);
  vt.ready.catch(()=>{});
  vt.finished.finally(()=>root.classList.remove('skyWipe'))
 }else render()
}
function daylight(g,t,x,y,w,h){
 g.save();
 const pos=[[.543,.435],[.624,.611],[.663,.716],[.722,.752],[.789,.418],[.91,.686],[.51,.74],[.859,.77],[.579,.652]];
 for(let j=0;j<pos.length;j++){
  const [a,b]=pos[j],k=Math.sin(j*14.2+t*.81);
  if(k<.84)continue;
  g.save();g.translate(x+a*w,y+b*h);g.rotate(.28*k+.28*t);
  const intensity=Math.pow((k-.84)/.16,2);
  const length=intensity*h*.031;
  g.globalAlpha=.8*intensity;g.fillStyle='white';g.shadowBlur=8;g.shadowColor='#b7ffff';
  g.beginPath();g.moveTo(0,-length);
  for(let n=0;n<4;n++){g.rotate(Math.PI*.5);g.quadraticCurveTo(0,0,0,-length)}
  g.fill();g.restore()
 }
 // Thin wind-blown powder on the near shore.
 for(let j=0;j<71;j++){
  const q=(j*.731+t*(.038+.001*(j%31)))%1;
  const r=(Math.sin(q*6+j)+1)*.5;
  g.globalAlpha=.4*Math.sin(Math.PI*q)*r;
  g.fillStyle='#fff';
  g.fillRect(x+w*q,y+h*(.82+.071*Math.cos(j*13)-.011*r),r*9+2,.65+.5*r)
 }
 g.restore()
}

// Follow the actual snow ridge in the wide image. The arc length is measured
// once, then the thirty stops are sampled at equal distances along it.
const climb='M231 780 Q344 762 389 718 Q444 653 501 650 Q541 661 625 632 T730 600 Q817 589 815 542 T853 486 Q956 477 1028 417 Q1065 396 991 368 Q892 345 961 295 Q1010 255 1053 255 Q1096 244 1170 188 L1260 114';
const curve=document.createElementNS('http://www.w3.org/2000/svg','path');
curve.setAttribute('d',climb);
const routeLength=curve.getTotalLength();
const stops=Array.from({length:30},(_,k)=>curve.getPointAtLength(k*routeLength/29));
function expedition(){
 const stop=stops[day-1];
 return `<div class="expedition">
 <div class="terrain"><img width="1672" height="941" loading="lazy" alt="" src="${art.ridge}">
 <div class="firstLight" aria-hidden="true" style="--rise:${(day-1)/29}"><div></div></div>
 <svg viewBox="0 0 1672 941" fill="none" aria-hidden="true" class="trail">
  <g class="pennant" transform="translate(1260,114)">
    <path d="M0 0V-73" stroke="#fff4ea" stroke-width="5" stroke-linecap="round"/>
    <path fill="#ff8152" stroke="#ffbb84" stroke-width="3" d="M3 -70 Q26 -84 47 -70T96 -73 L94 -31 Q68 -20 47 -31 T3 -29Z"/>
    <path d="M9 -42L23 -60 33 -47 40 -54 51 -39" stroke="white" stroke-width="4"/>
  </g>
  <path d="${climb}" class="trailShadow"/><path d="${climb}" class="trailBase"/>
  <path d="${climb}" class="travel" pathLength="29" style="stroke-dashoffset:${30-day}"/>
  ${stops.map(({x,y},n)=>`<circle cx="${x}" cy="${y}" class="cairn ${marks.has(n+1)?'done':''}" r="${[0,9,19,29].includes(n)?10:5.5}"/>`).join('')}
  <path d="${climb}" class="trailHit" stroke="transparent" stroke-width="96"/>
 </svg>
 <div class="waypoint ${day>=26?'high':''}" style="left:${stop.x/16.72}%;top:${stop.y/9.41}%"><span>${dayTitle(day)}</span></div>
 </div></div>`
}
let trek=0,runLength=0,terrainNode;
function slideToDay(){
 const marker=$('.waypoint'),stroke=$('.travel');
 const to=day-1;
 if(terrainNode!==marker){runLength=+marker.dataset.index||29-Number(stroke.style.strokeDashoffset);terrainNode=marker}
 const from=runLength;
 const start=performance.now(),duration=prefersStill()?0:240+Math.abs(to-from)*12;
 cancelAnimationFrame(trek);
 const rise=$('.firstLight');
 marker.firstElementChild.textContent=dayTitle(day);
 marker.classList.remove('arrive');
 marker.classList.toggle('high',day>=26);
 function move(now){
  if(!marker.isConnected)return;
  const n=duration?unit((now-start)/duration):1;
  runLength=mix(from,to,ease(n));
  const {x,y}=curve.getPointAtLength(runLength*routeLength/29);
  marker.classList.toggle('high',y<222);marker.style.left=x/16.72+'%';marker.style.top=y/9.41+'%';
  stroke.style.strokeDashoffset=29-runLength;
  rise.style.setProperty('--rise',runLength/29);
  if(n<1)trek=requestAnimationFrame(move);
  else if(duration)marker.classList.add('arrive')
 }
 move(start)
}
onPage(document,'click',e=>{
 if(!e.target.closest('.trailHit'))return;
 const b=$('.trail').getBoundingClientRect();
 let id=0,dist=Infinity;
 stops.forEach(({x,y},j)=>{
   const d=Math.hypot(e.clientX-b.x-x*b.width/1672,e.clientY-b.y-y*b.height/941);
   if(d<dist){id=j;dist=d}
 });
 setDay(id+1)
})

// The displayed amplitude comes from the bundled recording. Pausing retains
// the play head; moving to another lesson or closing the dialog resets it.
function timeLabel(n){return Math.floor(n/60)+':'+pad(Math.floor(n%60))}
function soundBar(n){
 const {duration,samples}=art.waves[n];
 return `<div class="player">${circle('listenDemo',t('Tinglash','Listen'),'play','audioBtn')}
 <div class="soundStrip"><div class="wave" aria-hidden="true">${samples.map(h=>`<i style="--h:${h}%"></i>`).join('')}</div>
 <input type="range" aria-label="${t('Audio vaqti','Audio position')}" step="0.01" max="${duration}" value="0"></div>
 <span class="clipTime">${timeLabel(duration)}</span></div>`
}
function paintSeek(holder,n){
 const slider=holder.querySelector('input'),v=Math.max(0,n);
 slider.value=v;
 const fraction=v/Number(slider.max);
 holder.querySelectorAll('.wave i').forEach((e,i,list)=>e.classList.toggle('lit',i<fraction*list.length));
 holder.querySelector('.clipTime').textContent=timeLabel(Number(slider.max)-v)
}
onPage(document,'input',e=>{
 if(!e.target.matches('.soundStrip input'))return;
 const time=+e.target.value;
 if(demoSpeech instanceof Audio)demoSpeech.currentTime=time;
 paintSeek(e.target.closest('.player'),time)
})
function soundState(root,on){
 root.classList.toggle('hearing',on);
 const btn=root.querySelector('.audioBtn');
 btn.innerHTML=i(on?'pause':'play');btn.title=on?t('Pauza','Pause'):t('Tinglash','Listen');
 btn.setAttribute('aria-label',btn.title)
}

// The route is indexed by study day, independent of the device calendar.
const nStart=d=>[0,1,2].some(k=>historyLog[d+'-'+k]);
function dayGrid(){
 return `<div class="dates" role="group" aria-label="${t('Reja kunlari','Study days')}">${dailyLessons.map((row,k)=>`<button data-cmd="day:${k+1}" data-count="${doneCount(k+1)}" class="${marks.has(k+1)?'checked':''}" aria-pressed="${day===k+1}" aria-label="${dayLabel(k+1)}" title="${dayTitle(k+1)} · ${row[0]}">${k+1}</button>`).join('')}</div>`
}
function studyPath(){
 if(!profile)return `<section id="days" class="block"><div class="wrap previewPlan" style="--ridge:url('${art.ridge}')">
 <div>${label(t('17 savol   /   5 yo‘nalish','17 questions   /   5 skills'))}
 <h2>${t('Sizning <em>30 kunlik rejangiz.</em>','Your <em>30-day plan.</em>')}</h2>
 <p>${t('Avval testni yakunlang. Qaysi mavzudan boshlash va har kuni nimani ko‘proq mashq qilishni javoblaringizga qarab belgilaymiz.','Finish the level check to see where to start and which skills to practise each day.')}</p>
 ${testCta()}</div></div></section>`;
 return `<section id="days" class="block"><div class="wrap itinerary">
 <div class="peakTitle"><div><h2>${t('30 kunlik <em>reja.</em>','Your <em>30-day plan.</em>')}</h2>
 <p>${LV[profile.level]+' · '+(storedFocus?t('Asosiy e’tibor — ','Priority — ')+SK[storedFocus]:t('Barcha ko‘nikmalarni mustahkamlang','Consolidate all five skills'))}</p></div>
 <div class="budget">${i('clock')}<label for="dailyTime">${t('Kuniga','Daily time')}</label><select id="dailyTime">${minuteOptions()}</select></div></div>
 <p role="status" class="volatile" ${localOnly?'':'hidden'}>${t('Saqlash o‘chirilgan. Oynani yopishdan oldin rejangizni yuklab oling.','Storage unavailable. Download your plan before closing this page.')}</p>
 <div class="cal"><div class="route">
 ${expedition()}
 <div class="tally"><div>${t('Bajarilgan kunlar','Days completed')}</div><span>${marks.size} / 30</span><progress max="30" aria-label="${t('Bajarilgan kunlar','Days completed')}" value="${marks.size}"></progress></div>
 <div class="pickDay"><div class="routeHead"><h3>${t('Kunni tanlang','Pick a day')}</h3><button class="openDay" data-cmd="openDay"><span>${dayTitle(day)} · ${dailyLessons[day-1][0]}</span>${i('down')}</button>
 ${circle('backDay',t('Avvalgi kun','Previous day'),'less')}${circle('forthDay',t('Keyingi kun','Next day'),'arrow')}</div>${dayGrid()}</div></div>
 <div class="tasks" role="region" tabindex="-1" aria-label="${t('Kunlik mashqlar','Daily exercises')}">${tasks()}</div></div></div></section>`
}
function dayControls(){
 $('.openDay span').textContent=dayTitle(day)+' · '+dailyLessons[day-1][0];
 $('[data-cmd=backDay]').disabled=day===1;
 $('[data-cmd=forthDay]').disabled=day===30;
}
let watcher;
function watchSummit(){
 if(!profile)return;
 dayControls();
 watcher?.disconnect();
 watcher=new IntersectionObserver(rows=>rows.forEach(r=>r.target.classList.toggle('onstage',r.isIntersecting)));
 watcher.observe($('.route'))
}
function moveSelection(old,selected){
 if(!old||!selected||old===selected||prefersStill())return;
 const a=old.getBoundingClientRect(),b=selected.getBoundingClientRect();
 const dot=document.createElement('i');dot.className='traveller';
 selected.append(dot);
 dot.animate([{transform:'translate('+(a.x-b.x)+'px,'+(a.y-b.y)+'px)'},{transform:'translate('+(a.x-b.x)*.45+'px,'+((a.y-b.y)*.45-8)+'px) scale(1.12,.96)',offset:.4},{transform:'none'}],{duration:330,easing:'cubic-bezier(.26,.7,.25,1)'}).onfinish=()=>dot.remove()
}
onPage(document,'keydown',e=>{
 const b=e.target.closest('.dates button');
 if(!b||e.altKey||e.metaKey||e.ctrlKey)return;
 const d=+b.dataset.cmd.split(':')[1],cols=getComputedStyle(b.parentNode).gridTemplateColumns.split(' ').length;
 const next=({ArrowRight:d+1,ArrowLeft:d-1,ArrowUp:d-cols,ArrowDown:d+cols,Home:1,End:30})[e.key];
 if(!next&&next!==0)return;
 e.preventDefault();setDay(Math.min(30,Math.max(1,next)));
 $('.dates [aria-pressed=true]').focus({preventScroll:true})
});
let dragDay;
onPage(document,'touchstart',e=>{
 dragDay=e.touches.length===1&&e.target.closest('.route')?e.touches[0]:null
},{passive:true});
onPage(document,'touchcancel',()=>dragDay=null,{passive:true});
onPage(document,'touchend',e=>{
 if(!dragDay)return;
 const touch=e.changedTouches[0],dx=touch.clientX-dragDay.clientX,dy=touch.clientY-dragDay.clientY;
 dragDay=null;
 if(Math.abs(dx)>40&&Math.abs(dx)>1.5*Math.abs(dy))setDay(day-Math.sign(dx))
},{passive:true})
function practiceFocus(k,d){
 const row=dailyLessons[d-1];
 if(+S.t>=7.5)return [
  t('Avval variantlarni o‘qimasdan tinglang. Javobni eslab, keyin variant tanlang.','Listen before reading the choices. Recall the answer, then select an option.'),
  t('O‘zingiz tanlagan javobni matnga qaramasdan boshqacha ifodalang.','Paraphrase your choice without looking back at the passage.'),
  t('Ikkala fikrni saqlang. Bog‘lovchi gapning qaysi qismiga urg‘u berishini tekshiring.','Preserve both ideas. Check which point the linking word emphasises.')
 ][k];
 if(+S.t<=6)return [
  t('Savolni o‘qing. Tinglayotganda javobga ishora qiladigan so‘zga e’tibor bering.','Read the question, then listen for a clue.'),
  t('Avval matndan shu iborani toping. ','Start by finding this phrase. ')+'“'+row[12]+'”',
  t('Bog‘lovchi bilan boshlanadigan qismni aniqlang. Gap oxiriga nuqta qo‘ying.','Find the clause that follows the linking word. End with a full stop.')
 ][k];
 return [t('Avval savolni o‘qing. Kerak bo‘lsa, yana bir marta tinglang.','Read the question first. Replay the clip if needed.'),t('Javobingizni tasdiqlovchi jumlani toping.','Find the sentence that supports your answer.'),t('Ikki fikrni bitta gapga birlashtiring.','Combine the two ideas into one sentence.')][k]
}

// Only a completed activity advances the study log.
const doneCount=d=>[0,1,2].filter(k=>historyLog[d+'-'+k]==='done').length;
function tickSymbol(checked){
 return `<span class="tickBox" aria-hidden="true" data-check="${checked}"><svg viewBox="0 0 28 28"><rect x="3" y="3" width="22" height="22" rx="7"/><path pathLength="1" d="M8 14l4 4 8-9"/><line x1="9" y1="14" x2="19" y2="14"/></svg></span>`
}
function tasks(){
 const times=clockSplit(),n=doneCount(day);
 return `<div class="dayHeading"><strong>${dayTitle(day)}</strong><span>${i('clock')} ${minutes()} ${t('daqiqa','min')}</span></div>
 <h3 lang="en" aria-live="polite" class="subjectTitle">${dailyLessons[day-1][0]}</h3>
 ${strategy(day)}
 <div class="checkHeader">${tickSymbol(n===3?'true':n?'mixed':'false')}<h4>${n===3?t('Kun yakunlandi','Day complete'):t('Kunlik mashqlar','Daily exercises')}</h4><span class="dayCount" aria-live="polite">${n} / 3</span></div>
 ${priorityOrder(day).map(j=>{
 const [icon,name,desc]=tasklist(day)[j];
 const flag=historyLog[day+'-'+j]||'';
 return `<div class="entry" data-task="${j}" data-status="${flag}"><button class="task ${flag}" aria-label="${name} · ${times[j]} min ${statusFor(day,j)}" data-cmd="jump:${[3,4,9][j]}">${tickSymbol(flag==='done')}<span class="disc">${i(icon)}</span><span class="rowTitle"><b>${j===0?name:practiceNames[j]}</b><small>${targetExercise(day,j)||(j===0?t('Tinglang va javobni tanlang','Listen and choose an answer'):desc)}<span class="miss">${t(' · Qayta urining',' · Try again')}</span></small></span><span class="tasktime">${times[j]} min</span>${i('external')}</button></div>`}).join('')}
 <div class="guide">${guideAction(day)}<div class="planExtras">${recap()}</div></div>
 <div class="record"><div class="planExtras">${button('adjust',i('days')+t('Rejani sozlash','Adjust plan'),'textual')}${button('exportPlan',i('download')+t('Yuklab olish','Download plan'),'textual')}</div></div>`
}
function markDay(){
 const count=doneCount(day);
 if(count===3)marks.add(day);else marks.delete(day);

 const cell=$('[data-cmd="day:'+day+'"]');
 cell.classList.toggle('checked',marks.has(day));
 cell.dataset.count=count;
 cell.setAttribute('aria-label',dayLabel(day));
 all('.cairn')[day-1].classList.toggle('done',marks.has(day));
 $('.tally span').textContent=marks.size+' / 30';$('.tally progress').value=marks.size;
 refreshReturn();storePlan()
}
function setDay(n){
 if(!Number.isInteger(n)||n<1||n>30||n===day)return;
 const last=$('.dates [aria-pressed=true]');
 day=n;refreshReturn();storePlan();slideToDay();dayControls();
 all('.dates button').forEach((b,k)=>b.setAttribute('aria-pressed',day===k+1));
 moveSelection(last,$('.dates [aria-pressed=true]'));
 $('.tasks').innerHTML=tasks();pop($('.tasks'))
}
function taskMessage(state,label){
 const icon=state==='busy'?'<i class="pulses"><b></b><b></b><b></b><b></b></i>':i(state==='ready'?'tick':'x');
 return '<i class="liquid"></i>'+icon+'<span>'+label+'</span>'
}
// Native downloads have no "saved" event. A success message refers only
// to preparation of a Blob and the browser handoff.
function runButton(b,run,busy,success,fail=t('Xatolik','Error')){
 if(!b||b.dataset.phase)return;
 const original=b.innerHTML,prev=b.style.minWidth;
 const span=b.getBoundingClientRect().width;if(!b.closest('dialog')&&innerWidth>650)b.style.minWidth=span+'px';
 b.setAttribute('aria-live','polite');b.setAttribute('aria-disabled','true');
 b.dataset.phase='busy';b.innerHTML=taskMessage('busy',busy);
 const start=performance.now();
 const settle=(ok)=>{
  setTimeout(()=>{
   if(!b.isConnected)return;
   b.dataset.phase=ok?'ready':'fail';b.innerHTML=taskMessage(b.dataset.phase,ok?success:fail);
   setTimeout(()=>{if(!b.isConnected)return;b.style.minWidth=prev;delete b.dataset.phase;b.removeAttribute('aria-disabled');b.innerHTML=original},1720)
  },Math.max(0,(prefersStill()?0:580)-(performance.now()-start)))
 };
 try{Promise.resolve(run()).then(()=>settle(true),()=>settle(false))}catch{settle(false)}
}
function deliverText(filename,body){
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));
 try{a.href=url;a.download=filename;a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),8000)}
}
function downloadButton(cmd,fn){
 runButton($('[data-cmd="'+cmd+'"]'),fn,t('Tayyorlash…','Preparing…'),t('Fayl tayyor','File ready'))
}

// Two vetted solutions per prompt. The local checker doesn't assign essay bands.
// Include practical rearrangements, not fuzzy bags of keywords.
const alternatives=`Students can still return books although the doors are shut.
Because I booked early, my ticket was cheaper.
The class moved but the teacher did not change.
Before you enter the garden, park your bike.
If they are under twelve, children can enter free.
While rail use stayed level, car use fell.
Unless at least six passengers book, the trip is cancelled.
Before the show opens in May, tickets go on sale.
Total costs are lower despite the higher rent.
Glass is collected every two weeks, whereas paper is collected weekly.
Two floors are closed for repairs, so tickets are cheaper.
The conclusion is too narrow although the research is thorough.
While capacity rose from 400 to 500, attendance stayed at 300.
The seedlings, which received extra nutrients, developed larger leaves.
Walkers return on foot when the ferry stops in winter.
To avoid counting birds twice, the team counted nests.
The grant covers rail fares but not meals.
The team assigned codes so that participants’ identities would be protected.
The findings may not apply to part-time learners since few of them replied.
Even though total visits increased, fewer people used the side entrance.
Demand rose by 20%, twice the forecast of 10%.
Visitors who stayed longer may have liked art already.
The cause is unclear although living near parks is linked to wellbeing.
Despite a fall in sales volume, revenue grew as prices rose.
Because older trees had deep roots, they could reach water.
Participants were more open once their names were removed.
They packed a second radio in case the first one stopped working.
Despite the donations, the festival still had to cut events.
Cycling increased in both cities although the size of the change varied.
The tutors replaced a lecture in response to students’ requests for more practice.`.split('\n')
const normalPhrase=s=>s.normalize('NFKC').trim().toLowerCase().replace(/[’‘]/g,"'").replace(/[,.;:!?“”"]/g,' ').replace(/\s+/g,' ').trim()
function matchesModel(s,d){
 if(!/^[^.!?]+[.]$/.test(s.trim()))return false;
 const canonical=line=>{
  let phrase=normalPhrase(line);
  if(dailyLessons[d-1]===library[0].row)phrase=phrase.replace(/\b(are|remain) closed\b/g,'are shut').replace(/\breturn (?:their |the |borrowed )books\b/g,'return books');
  return phrase
 };
 return [dailyLessons[d-1][15],alternatives[d-1]].some(m=>canonical(s)===canonical(m))
}
function checkWriting(){
 const s=modal.querySelector('textarea').value;
 feedback(matchesModel(s,practising))
}
function writingHint(){
 const s=modal.querySelector('textarea').value.trim(),row=dailyLessons[practising-1];
 if(!(' '+normalPhrase(s)+' ').includes(' '+row[14]+' '))return t('Ikkala fikrni “'+row[14]+'” bilan bog‘lang.','Connect the ideas with “'+row[14]+'”.');
 if(!s.endsWith('.'))return t('Gap oxiriga nuqta qo‘ying.','End the sentence with a full stop.');
 return t('Javobingiz saqlangan namunalardan farq qiladi. Gapdagi sabab, vaqt yoki qarama-qarshilik saqlanganini tekshiring.','Your answer differs from the stored examples. Check that it keeps the original relationship between the ideas.')
}
// Reuse the lesson text as a second, active recall task. The difficulty changes
// how much context is given and how much must be produced from memory.
function levelBand(){
 return profile?Math.floor(profile.level/2):+S.t>=7.5?2:+S.t<=6?0:1
}
function recallPrompt(k,d,band=levelBand()){
 const row=dailyLessons[d-1];
 let source=[art.lines[d-1],row[7],alternatives[d-1]][k],phrase=[row[5],row[12],row[14]][k];
 if(profile&&k===1&&dayFocus(d)==='v'){
  const word=source.match(/[a-z]{4,}/ig)?.sort((a,b)=>b.length-a.length)[0];
  if(word)return [t('Matndagi so‘zni tiklang.','Recall the missing word.'),source.replaceAll(word,word[0]+'___'),word]
 }
 if(profile&&k===2&&dayFocus(d)==='g'){
  const g=source.match(/\b(?:as|will|can|had|could|was|were|is|are|did|has|have|would|should|must|does|not|to|in|at|for|on|the|a)\b/i);
  if(g)return [t('Gapni grammatik jihatdan to‘ldiring.','Complete the sentence with the missing grammar word.'),source.slice(0,g.index)+'____'+source.slice(g.index+g[0].length),g[0]]
 }
 const start=source.toLowerCase().indexOf(phrase.toLowerCase());
 const from=source.slice(0,start),to=source.slice(start+phrase.length);
 if(band===2&&k===0)return [t('Audioni yana tinglang. Matnni to‘liq yozing.','Replay the recording. Write down the full transcript.'),'',source];
 const words=phrase.split(' '),longest=words.reduce((a,b)=>a.length>=b.length?a:b);
 const key=band===0?longest:phrase;
 const gap=band===0?phrase.replace(longest,longest[0]+'___'):'_____';
 const task= k===0?t('Tinglab, bo‘sh joyni to‘ldiring.','Listen and fill the gap.'):k===1?t('Matndagi iborani eslang.','Recall the missing words from the passage.'):t('Bog‘lovchini eslang.','Recall the linking expression.');
 return [task,from+gap+to,key]
}
function extraDrill(k,d){
 const [task,line]=recallPrompt(k,d);
 return `<div class="drill"><label>${task}<span lang="en">${line}</span>
 <input lang="en" maxlength="360" autocomplete="off" aria-label="${task}" type="text"></label>
 ${button('extraCheck',t('Tekshirish','Check')+i('arrow'),'simple-btn')}<div class="recallNote" role="status"></div></div>`
}
function gradeDrill(b){
 const holder=b.closest('.drill'),input=holder.querySelector('input'),note=holder.querySelector('.recallNote');
 const key=recallPrompt(practiceType,practising)[2],ok=normalPhrase(input.value)===normalPhrase(key);
 note.classList.toggle('hit',ok);
 note.textContent=ok?t('To‘g‘ri. Endi jumlani ovoz chiqarib ayting.','Correct. Now say the sentence aloud.'):t('Solishtiring va qayta yozing. ','Compare and try again. ')+key;
 if(!ok)input.focus();
 note.scrollIntoView({block:'nearest',behavior:'instant'})
}
modal.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.matches('.drill input')){e.preventDefault();gradeDrill(e.target)}
})
function guideAction(d){
 const k=skillIndex(d);
 const missed=[0,1,2].find(j=>historyLog[d+'-'+j]==='tried');
 const next=missed??(historyLog[d+'-'+k]!=='done'?k:[0,1,2].find(j=>historyLog[d+'-'+j]!=='done'));
 const due=[1,3,7,14].map(offset=>d-offset).filter(j=>j>0&&historyLog[j+'-'+k]==='done');
 const saved=due.length?button('recallDay:'+due.at(-1),i('refresh')+dayTitle(due.at(-1))+' · '+t('Takrorlash','Review'),'textual'):'';
 const open=next===undefined?(d===30?button('exportEnd',i('download')+t('Natijani olish','Get my plan'),'textual'):prism('advanceDate',dayTitle(d+1),'arrow','taskLaunch')):prism('coach:'+next,missed!==undefined?t('Qayta urinish','Try again'):t(nStart(d)?'Davom etish':'Mashqni boshlash',nStart(d)?'Continue':'Start practice'),'arrow','taskLaunch');
 return `<div class="guideActions">${open}${saved}</div>`
}

const closable=()=>circle('close',t('Yopish','Close'),'x','exit');
function showPanel(name){
 stopDemo();openPanel=name;modal.className=name;document.documentElement.classList.add('has-modal');modal.innerHTML=closable()+'<div class="inside"></div>';
 if(name==='test'){if(!S.m)launch();question()}
 else if(name==='lesson'){
  $('.inside').innerHTML=lesson();
  if(practiceType===2&&!previewing)modal.querySelector('textarea').value=noteDrafts[practising]||''
 }
 else if(name==='adjust')$('.inside').innerHTML=tune();
 else if(name==='image')$('.inside').innerHTML=lightbox();
 else if(name==='tour')$('.inside').innerHTML=gallery(true);
 if(!modal.open)modal.showModal();modal.scrollTop=0;if(name==="tour")syncDemo();
 if(name==='test')titleFocus();else $('.exit').focus({preventScroll:true})
}
function endPanel(){
 if(openPanel==='test'){reviewIndex=-1;refreshProfile();refreshSchedule()}
 stopDemo();stopSpeech();

 if(modal.open)modal.close();
 if(earned.size&&!prefersStill()){
   all('.entry').forEach(el=>{
    const j=+el.dataset.task;
    if(!earned.has(day+'-'+j))return;
    el.classList.add('earned');setTimeout(()=>el.classList.remove('earned'),900);
   })
 }
 earned.clear();
 modal.innerHTML='';openPanel='';document.documentElement.classList.remove('has-modal');
 shiftGallery(currentSlide,true);syncDemo();all('.start > span').forEach(el=>el.innerHTML=startLabel()+i('arrow'));
 requestFrame()
}
function stepTo(n){
 step=step===n?-1:n;
 all('#stepList .step').forEach((el,k)=>{el.classList.toggle('active',k===step);el.querySelector('button').setAttribute('aria-expanded',k===step);el.querySelector('.detail').setAttribute('aria-hidden',k!==step)});
}
let demoSpeech,voiceTimeout,lastTyped='';
const demoHome=()=>['lesson','tour'].includes(openPanel)?modal.querySelector('.inside'):$('.demo');
function stopDemo(){
 clearInterval(speakTimer);talkLeft=0;
 clearTimeout(voiceTimeout);
 if(demoSpeech){demoSpeech.ontimeupdate=null;haltVoice(demoSpeech);demoSpeech=null}
 all('.player').forEach(el=>{soundState(el,false);paintSeek(el,0)});
}
function syncDemo(){
 const el=demoHome(); if(!el)return;
 const activityRoot=el.querySelector('.activity');
 if(!activityRoot)return;
 const box=activityRoot.querySelector('textarea');
 if(box){
 box.value=lastTyped;
 box.oninput=()=>{
 lastTyped=box.value;const words=lastTyped.trim().split(/\s+/).filter(Boolean).length;
 activityRoot.querySelector('.wc').textContent=words+t(' ta so‘z',words===1?' word':' words')
 };box.oninput()
 }
}
function shiftGallery(n,byId=false){
 stopDemo();const list=lessonList(),pos=list.findIndex(x=>x[3]===currentSlide);
 currentSlide=byId?n:list[(pos+n+list.length)%list.length][3];
 const zoom=openPanel==='tour';
 if(zoom)modal.querySelector('.inside').innerHTML=gallery(true);
 $('.demo').innerHTML=gallery();all('.modes button').forEach((b,k)=>b.setAttribute('aria-pressed',list[k][3]===currentSlide));
 placeSlides();syncDemo();pop(demoHome().querySelector('.demoBody'))
}
function say(){
 const root=demoHome(),holder=root.querySelector('.player');
 if(!holder)return;
 if(demoSpeech instanceof Audio){
   if(demoSpeech.paused){playVoice(demoSpeech);soundState(holder,true)}
   else{clearTimeout(voiceTimeout);demoSpeech.pause();soundState(holder,false)}
   return
 }
 if(demoSpeech){stopDemo();return}
 const desc=root.querySelector('details'),voice=openPanel==='lesson'?fromMP3(art.speech[practising-1]):recording(clips[currentSlide]);
 const fallback=()=>{stopDemo();desc.open=true};
 if(!voice){fallback();return}
 demoSpeech=voice;
 soundState(holder,true);
 if(voice instanceof Audio){
   const slider=holder.querySelector('input');
   if(+slider.value>0&&+slider.value<+slider.max)voice.currentTime=+slider.value;
   voice.ontimeupdate=()=>{if(demoSpeech===voice)paintSeek(holder,voice.currentTime)};
   voice.onpause=()=>{if(demoSpeech===voice)soundState(holder,false)};
   voice.onplay=()=>{if(demoSpeech===voice)soundState(holder,true)}
 }
 voice.onend=()=>{if(demoSpeech===voice)stopDemo()};
 voice.onerror=()=>{if(demoSpeech===voice)fallback()};
 voice.onstart=()=>clearTimeout(voiceTimeout);
 // Native recordings notify us of playback failure. A slow decoder should
 // not cancel a valid playback request while the page is busy.
 if(!(voice instanceof Audio))voiceTimeout=setTimeout(fallback,3000);
 playVoice(voice)
}
function demoAction(action,v){
 const refresh=()=>{
 const el=demoHome().querySelector('.activity'),show=el.querySelector('details')?.open;el.innerHTML=activity(currentSlide);
 if(show)el.querySelector('details').open=true;
 pop(el);syncDemo()
 };
 if(action==='pick'){stopDemo();quizAnswers[currentSlide]=+v;refresh()}
 else if(action==='flip'){recall=!recall;refresh()}
 else if(action==='miniDay'){setDay(+v);refresh()}
 else if(action==='writing'||action==='allDays'){if(modal.open)endPanel();$(action==='writing'?'#riwi':'#days').scrollIntoView()}
 else if(action==='listenDemo'){say()}
 else if(action==='talk'){
 if(talkLeft){stopDemo();refresh();return true}
 talkLeft=currentSlide===8?30:60;refresh();speakTimer=setInterval(()=>{
  const left=--talkLeft;
  if(!left){stopDemo();refresh()}
  demoHome().querySelector('output').textContent=left?pad(left)+' s':t('Vaqt tugadi','Time’s up')
 },1000)
 }else return false;
 return true
}
function toggleMenu(name,show){
 const area=$(name==='language'?'#loc':'#drawer');const trigger=$('[data-cmd="'+name+'"]');
 area.hidden=!show;trigger.setAttribute('aria-expanded',String(show));if(name==='menu')trigger.innerHTML=i(show?'x':'menu');
 $('#bar').classList.toggle('expanded',!$('#drawer').hidden)
}
function useLanguage(v){
 if(locale===v)return;
 const pos=scrollY,fold=all('main section').find(s=>s.getBoundingClientRect().bottom>innerHeight*.3);
 const delta=fold?fold.getBoundingClientRect().top:0;
 stopDemo();locale=v;try{localStorage.setItem('la:lang:v12',v)}catch{}pending=false;assemble();scrollTo({top:fold&&fold.id?$('#'+fold.id).getBoundingClientRect().top+scrollY-delta:pos,behavior:'instant'})
}
function practice(action){
 if(pending)return;
 const next=action==='sample';
 if(next){example=(example+1)%examples().length;revised=false}
 const root=$('#practice');
 function refresh(){
 if(!root.isConnected)return;
 root.classList.remove('thinking');pending=false;root.innerHTML=exercise();
 if(revised&&!next&&!prefersStill()){
 const q=root.querySelector('q'),words=q.textContent;q.setAttribute('aria-label',words);q.innerHTML=Array.from(words).map((c,i)=>'<span aria-hidden="true" style="--delay:'+i*20+'ms">'+c+'</span>').join('');
 root.classList.add('inked')
 }else root.classList.remove('inked');
 root.querySelector(next?'.sample':'.prism').focus({preventScroll:true});
 }
 if(next){refresh();return}
 revised=!revised;
 if(!revised||prefersStill()){refresh();return}
 root.classList.add('thinking');pending=true;
 const edit=root.querySelector('.prism');
 edit.dataset.phase='busy';edit.setAttribute('aria-busy','true');
 edit.innerHTML=taskMessage('busy',t('Tahrirlanmoqda…','Rewriting…'));
 setTimeout(refresh,680)
}
onPage(document,'click',ev=>{
 const b=ev.target.closest('[data-cmd]'),[action,v]=(b?.dataset.cmd||'').split(':');
 if(action!=='language')toggleMenu('language',false);
 if(action!=='menu')toggleMenu('menu',false);
 if(!b||b.disabled||(b.dataset.phase&&action!=="adjust"))return;
 if(planCommands(action,v))return;
 if(action==='pick'&&openPanel==='lesson'){dailyPick(+v);return}
 if(action==='jump'&&b.matches('.task')){beginLesson([3,4,9].indexOf(+v));return}
 if(demoAction(action,v))return;
 switch(action){
 case 'menu':toggleMenu('menu',$('#drawer').hidden);break;
 case 'language':toggleMenu('language',$('#loc').hidden);break;
 case 'set':useLanguage(v);break;

 case 'sky':changeSky();break;
 case 'test':if(modal.open)endPanel();showPanel(action);break;
 case 'tour':showPanel('tour');break;
 case 'enlarge':showPanel('tour');break;
 case 'close':endPanel();break;
 case 'ball':toss();break;
 case 'extraCheck':gradeDrill(b);break;
 case 'backDay':setDay(day-1);break;
 case 'forthDay':setDay(day+1);break;
 case 'openDay':{
  const tasks=$('.tasks');
  tasks.focus({preventScroll:true});
  tasks.scrollIntoView({block:'start',behavior:prefersStill()?'instant':'smooth'});
  break
 }
 case 'day':setDay(+v);break;
 case 'skill':chooseSkill(v);break;
 case 'recommend':
  endPanel();
  if(matchMedia('(max-width:820px)').matches)$('.mapFrame').scrollIntoView();
  else jumpTo('#overview');
  $('.pin[aria-pressed=true]').focus({preventScroll:true});break;
 case 'menuLesson':
 case 'rec':
 case 'quick':
 case 'jump':shiftGallery(+v,true);showPanel('tour');break;
 case 'step':stepTo(+v);break;
 case 'view':if(+v===currentSlide)showPanel('image');else shiftGallery(+v,true);break;
 case 'backImage':shiftGallery(-1);break;
 case 'nextImage':shiftGallery(1);break;
 case 'shot':shiftGallery(+v,true);break;
 case 'prev':shiftGallery(-1);break;
 case 'next':shiftGallery(1);break;
 case 'rewrite':case 'sample':cue('desk',1.86);practice(action);break;
 default:if(openPanel==='test')testAction(action,v)
 }
});
onPage(document,'keydown',ev=>{
 if(ev.target.matches('input,textarea,select')||ev.altKey||ev.metaKey||ev.ctrlKey||ev.repeat)return;
 if(ev.key==='Escape'&&!modal.open){toggleMenu('language',false);toggleMenu('menu',false)}
 if((['tour','image'].includes(openPanel)||ev.target.closest('.viewer'))&&['ArrowRight','ArrowLeft'].includes(ev.key))shiftGallery(ev.key==='ArrowRight'?1:-1);
 if(openPanel==='test'&&S.m===1&&/^[1-4]$/.test(ev.key))testAction('select',Number(ev.key)-1)
});
modal.addEventListener('cancel',e=>{e.preventDefault();endPanel()});
modal.addEventListener('click',e=>{
 if(e.target!==modal)return;
 const r=modal.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)endPanel()
});

// Leave ordinary taps, text entry and vertical page scrolling to the browser.
// Capture on a stable parent once the pointer has shown horizontal intent.
let galleryGesture=null,ignoreTapUntil=0;
const dragRegion='.gallery-stack,.wide-shot,.demoBody';
function dragTarget(target){
 if(target.closest('textarea,input,select,summary,button:not(.frame),a,.soundStrip'))return null;
 return target.closest(dragRegion)
}
onPage(document,'dragstart',e=>{if(dragTarget(e.target))e.preventDefault()});
onPage(document,'click',e=>{
 if(e.detail&&performance.now()<ignoreTapUntil){e.preventDefault();e.stopImmediatePropagation()}
},true);
onPage(document,'pointerdown',e=>{
 ignoreTapUntil=0;
 if(!e.isPrimary||e.button!==0||galleryGesture)return;
 const el=dragTarget(e.target);
 if(!el)return;
 const pos=lessonList().findIndex(row=>row[3]===currentSlide);
 const stride=Math.max(116,Math.min(355,el.offsetWidth*.36));
 galleryGesture={el,id:e.pointerId,x:e.clientX,y:e.clientY,pos,stride,dist:0,deck:el.matches('.gallery-stack'),active:false}
},{passive:true});
onPage(document,'pointermove',e=>{
 const g=galleryGesture;
 if(!g||e.pointerId!==g.id)return;
 const dx=g.x-e.clientX,dy=g.y-e.clientY;
 if(!g.active){
   if(Math.max(Math.abs(dx),Math.abs(dy))<6)return;
   if(Math.abs(dx)<Math.abs(dy)*1.12){galleryGesture=null;return}
   g.active=true;g.el.setPointerCapture(g.id);g.el.classList.add('dragging');
   if(g.deck)g.el.parentElement.removeAttribute('style')
 }
 g.dist=dx;
 if(prefersStill())return;
 if(g.deck)layoutSlides(g.pos+Math.sign(dx)*Math.min(1,Math.abs(dx)/g.stride),true);
 else g.el.style.translate=(-Math.tanh(dx/g.stride)*48)+'px 0';
},{passive:true});
function finishSlide(e){
 const g=galleryGesture;if(!g||g.id!==e.pointerId)return;
 // A touch implicitly captures its child first. The child losing it to the stack is not a cancellation.
 if(e.type==='lostpointercapture'&&e.target!==g.el)return;
 galleryGesture=null;
 if(!g.active)return;
 ignoreTapUntil=performance.now()+390;
 if(g.el.hasPointerCapture(g.id))g.el.releasePointerCapture(g.id);
 g.el.classList.remove('dragging');
 g.el.style.removeProperty('translate');
 const dist=g.x-e.clientX;
 if(e.type==='pointerup'&&Math.abs(dist)>Math.min(48,g.stride*.19))shiftGallery(Math.sign(dist));
 else if(g.deck)layoutSlides(g.pos);
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])onPage(document,type,finishSlide);
let wheelDistance=0,latched=false,lastWheel=0;
onPage(document,'wheel',e=>{
 if(e.ctrlKey||e.metaKey||galleryGesture||!e.target.closest('.viewer,.wide-shot,.tour-preview')||(!e.shiftKey&&Math.abs(e.deltaX)<=Math.abs(e.deltaY)))return;
 const dx=(e.deltaX||e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?innerWidth:1);
 if(!dx)return;
 e.preventDefault();
 const now=performance.now();
 if(now-lastWheel>170||Math.sign(wheelDistance)!==Math.sign(dx)){latched=false;wheelDistance=0}
 lastWheel=now;wheelDistance+=dx;
 if(!latched&&Math.abs(wheelDistance)>=34){latched=true;shiftGallery(Math.sign(wheelDistance))}
},{passive:false});

const portrait=new Image();
portrait.src='data:image/webp;base64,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';
function printSheet(){
 const page=document.createElement('canvas');page.width=1000;page.height=1414;
 const c=page.getContext('2d'),ink='#171e2c',red='#b72a45',grey='#525865';
 const write=(s,x,y,size=18,weight=500,color=ink,align='left',font='Arial')=>{
  c.font=weight+' '+size+'px '+font;c.fillStyle=color;c.textAlign=align;c.fillText(s,x,y)
 };
 function box(x,y,w,h,fill='#f0f2f3',border='#6f7480'){
  c.fillStyle=fill;c.fillRect(x,y,w,h);c.strokeStyle=border;c.lineWidth=1.55;c.strokeRect(x,y,w,h)
 }
 function line(y,width=1.5,color='#444d58',x=48,x2=952){
  c.lineWidth=width;c.strokeStyle=color;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y);c.stroke()
 }
 c.fillStyle='#fffefa';c.fillRect(0,0,1000,1414);
 c.scale(1000/1064,1414/1458);
 const cell=(x,y,w,h,s='',bg='#fff',size=18)=>{
   box(x,y,w,h,bg,'#727276');write(s,x+12,y+h*.5+size*.34,size,500)
 },rule=y=>line(y,1,'#848487',32,1033),gray='#e5e5e5';
 c.save();c.scale(.95,1);write('IELTS',28,74,98,900,'#070911');c.restore();
 write('™',281,21,20,700);
 write('SAMPLE',1033,38,38,800,red,'right');write('PRACTICE COPY',1033,62,16,700,ink,'right');
 write('Test Report Form',32,121,27,700);
 cell(336,94,697,33);write('IELTS Academic',684,118,22,500,ink,'center');
 write('NOTE',32,154,18,700);write('This example illustrates a target score for IELTS Academic preparation. RIWI is a fictional mascot.',110,153,15);
 write('For practice with Learners Area only. This form cannot be used as evidence of language proficiency.',110,173,15);
 write('Centre Number',32,233);cell(184,203,141,45,'LA-DEMO');
 write('Test Date',400,233);cell(497,203,141,45,'15 SEP 2026');
 write('Candidate Number',708,233);cell(891,203,142,45,'RIWI-08');
 rule(265);write('Candidate Details',32,301,23,700);
 for(const [i,label,value] of [[0,'Family Name','LEARNERS AREA'],[1,'First Name(s)','RIWI'],[2,'Candidate ID','RIWI  /  LA-MASCOT']]){
  const y=316+65*i;write(label,32,y+34);cell(184,y,i===2?336:587,54,value,gray)
 }
 cell(806,285,226,216,'','#def1ff');
 if(portrait.naturalWidth)c.drawImage(portrait,811,289,216,208);
 else write('RIWI',920,406,44,900,ink,'center');rule(519);
 write('Date of Birth',32,564);cell(184,533,223,52,'N/A  (mascot)');write('Sex',487,564);cell(540,533,56,52,'—');
 write('Scheme Code',671,564);cell(809,533,224,52,'Practice');
 write('Country or',32,620);write('Region of Origin',32,642);cell(184,600,849,52,'LEARNERS AREA');
 write('Country of',32,686);write('Nationality',32,707);cell(184,665,849,53,'FICTIONAL CHARACTER');
 write('First Language',32,765);cell(184,732,849,52,'UZBEK');
 rule(802);write('Test Results',32,835,23,700);
 const results=[['Listening',32,125,'8.5'],['Reading',210,293,'8.0'],['Writing',379,455,'7.5'],['Speaking',540,629,'8.0'],['Overall|Band|Score',732,805,'8.0'],['CEFR|Level',912,974,'C1']];
 for(const [label,x,b,value] of results){
  label.split('|').forEach((w,k)=>write(w,x,869+21*k,18,700));
  box(b,854,59,60,gray);write(value,b+29.5,892,21,label.startsWith('Overall')?700:500,ink,'center')
 }
 rule(934);write('Administrator Comments',32,963,19,700);cell(32,973,559,163);
 write('RIWI  /  LEARNERS AREA',56,1018,20,700);
 write('Target band reached in this practice example.',56,1058,19);
 write('Next focus   ·   Writing Task 2',56,1094,18,600,'#24558a');
 cell(616,952,196,185);cell(838,952,195,185);
 ['Example only','This score is','not an official','IELTS result.'].forEach((s,k)=>write(s,714,1006+26*k,19,700,ink,'center'));
 write('Practice copy',935,978,19,700,ink,'center');
 c.save();c.translate(935,1056);c.rotate(-.16);c.strokeStyle=red;
 for(const r of [61,68]){c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke()}
 write('SAMPLE',0,7,26,800,red,'center');write('NOT VALID',0,32,13,700,red,'center');c.restore();
 write('Issue Date',314,1254);cell(427,1219,168,53,'16 SEP 2026');write('Test Report',627,1238);write('Form Number',627,1260);cell(789,1219,244,53,'LA-RIWI-SAMPLE',gray);
 write('BRITISH',274,1324,30,800,ink,'center');write('COUNCIL',274,1352,30,800,ink,'center');
 write('idp',466,1345,63,800,ink,'center');write('CAMBRIDGE',734,1335,42,600,ink,'center','Georgia');write('English',820,1366,25,500,ink,'center');
 write('IELTS is jointly owned by the British Council, IDP IELTS and Cambridge University Press & Assessment.',532,1401,15,500,ink,'center');rule(1424);
 write('LEARNERS AREA     /     SAMPLE     /     FOR PRACTICE ONLY',532,1445,15,700,red,'center');
 c.save();c.translate(548,680);c.rotate(-.56);write('SAMPLE',0,0,177,900,'#a22f421c','center');c.restore();
 return page
}

const mix=(a,b,s)=>a+(b-a)*s,range=(p,a,b)=>ease(unit((p-a)/(b-a))),TAU=2*Math.PI;
function paperSurface(canvas,texture,count){
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
 if(!gl){
  const ctx=canvas.getContext('2d');
  const copy=document.createElement('canvas');
  const refresh=()=>{
    copy.width=Math.min(1000,Math.round(canvas.width*.37)+145);
    copy.height=Math.round(copy.width*1.414);
    const low=copy.getContext('2d');low.imageSmoothingQuality='high';low.drawImage(texture,0,0,copy.width,copy.height)
  };
  let lastW=0;
  function render(tris,w,h){
   if(lastW!==canvas.width){lastW=canvas.width;refresh()}
   const d=canvas.width/w;ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.setTransform(d,0,0,d,0,0);
   tris.sort((a,b)=>a.depth-b.depth);
   for(const {points:[a,b,c],shade,opacity} of tris){
    const ux=(b.u-a.u)*copy.width,uy=(b.v-a.v)*copy.height,vx=(c.u-a.u)*copy.width,vy=(c.v-a.v)*copy.height;
    const det=ux*vy-uy*vx;
    const [m,n,p,q]=['x','y','x','y'].map((k,i)=>((b[k]-a[k])*(i<2?vy:-vx)+(c[k]-a[k])*(i<2?-uy:ux))/det);
    if(Math.abs(m*q-n*p)<1e-7)continue;
    const cx=(a.x+b.x+c.x)/3,cy=(a.y+b.y+c.y)/3;
    ctx.save();ctx.globalAlpha=opacity;ctx.beginPath();
    for(const v of [a,b,c]){let f=1+Math.min(.15,.95/(Math.hypot(v.x-cx,v.y-cy)+.1));ctx.lineTo(cx+(v.x-cx)*f,cy+(v.y-cy)*f)}
    ctx.closePath();ctx.clip();ctx.transform(m,n,p,q,a.x,a.y);ctx.translate(-a.u*copy.width,-a.v*copy.height);
    if(m*q-n*p<0){
      ctx.fillStyle='#f1f7ff';ctx.fillRect(0,0,copy.width,copy.height);
      ctx.globalAlpha=opacity*.09;ctx.drawImage(copy,0,0);ctx.globalAlpha=opacity
    }else ctx.drawImage(copy,0,0);
    if(shade<.98){ctx.fillStyle='rgba(4,21,53,'+(1-shade)+')';ctx.fillRect(0,0,copy.width,copy.height)}
    ctx.restore()
   }
  }
   render.refresh=refresh;return render
 }
 const program=gl.createProgram();
 function compile(type,src){
  const s=gl.createShader(type);gl.shaderSource(s,'#version 300 es\n'+src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(program,s)
 }
 compile(gl.VERTEX_SHADER,`in vec3 xyz;in vec4 cr;out vec4 v;void main(){gl_Position=vec4(xyz,1.);v=cr;}`);
 compile(gl.FRAGMENT_SHADER,`precision highp float;in vec4 v;uniform sampler2D paper;out vec4 outColor;
 void main(){
 vec3 ink=texture(paper,v.xy).rgb;
 vec3 base=gl_FrontFacing?ink:mix(vec3(.92,.96,1.),ink,.09);
 vec3 color=mix(vec3(.035,.12,.27),base,v.z);
 outColor=vec4(color*v.w,v.w);}`);
 gl.linkProgram(program);gl.useProgram(program);
 const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 const data=new Float32Array(count*21);gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
 for(const [name,n,offset] of [['xyz',3,0],['cr',4,12]]){
  const a=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,28,offset)
 }
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 const draw=(tris,w,h)=>{
  let index=0;
  for(const {points,shade,opacity} of tris){
   for(let k=2;k>=0;k--){const v=points[k];data[index++]=v.x/w*2-1;data[index++]=1-v.y/h*2;data[index++]=-v.z/4096;
   data[index++]=v.u;data[index++]=v.v;data[index++]=shade;data[index++]=opacity}
  }
  gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,index);
  gl.drawArrays(gl.TRIANGLES,0,index/7)
 };
 draw.refresh=img=>{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);gl.generateMipmap(gl.TEXTURE_2D)};
 draw.refresh(texture);return draw
}
// A connected, off-grid sheet. Its edge constraints resist compression,
// forcing the paper out of plane. Cache the solutions in scroll order so
// that dragging the scrollbar backwards retraces exactly the same creases.
function* crumpleTrack(nodes,faces,knots){
 const bars=[],seen=new Set();
 const length=(x,y,z)=>Math.sqrt(x*x+y*y+z*z);
 for(const p of nodes){
   p.x=p.u-.5;p.y=(p.v-.5)*Math.SQRT2;p.z=0;
   p.track=[[p.x,p.y,0]]
 }
 for(const f of faces){
   for(let k=0;k<3;k++){
     const i=f.ids[k],j=f.ids[(k+1)%3],key=Math.min(i,j)*nodes.length+Math.max(i,j);
     if(seen.has(key))continue;seen.add(key);
     const a=nodes[i],b=nodes[j];
     bars.push([a,b,length(a.x-b.x,a.y-b.y,0)])
   }
 }
 // Curl around two oblique creases first. Beyond each rolling contact
 // line the flat tangent continues along an arc at constant material length.
 function curl(p,angle,lip,amount,radius){
   const u=Math.cos(angle),v=Math.sin(angle),d=p.x*u+p.y*v-lip;
   if(d<=0||amount<=0)return;
   const k=amount/radius,bend=Math.min(2.86,k*d);
   const tail=d-bend/k;
   const over=Math.sin(bend)/k+Math.cos(bend)*tail;
   const h=(1-Math.cos(bend))/k+Math.sin(bend)*tail;
   p.x+=u*(over-d);p.y+=v*(over-d);p.z+=h
 }
 for(let k=1;k<=knots;k++){
   const q=k/knots,close=range(q,.38,.96),pinch=range(q,.25,.85);
   for(const p of nodes){
     const [x,y]=p.track[0],radius=length(x,y,0),a=Math.atan2(y,x);
     p.x=x;p.y=y;p.z=0;
     const first=range(q,0,.52),second=range(q,.12,.6);
     curl(p,-1.17,.60-.46*first,first,.141);
     curl(p,1.96,.57-.41*second,second,.159);
     curl(p,.28,.46-.32*pinch,pinch,.129);
     curl(p,3.44,.47-.38*pinch,pinch,.12);
     // Support a few broad ridges before the much smaller paper facets form.
     const fold=.039*Math.sin(x*16+y*7)*Math.cos(y*12-x*4)+.044*Math.sin(x*7-y*9);
     const ballRadius=.211+fold+.017*p.nz;
     const bend=radius*3.97+.063*Math.sin(21*a)*radius;
     const reach=Math.sin(bend)*ballRadius;
     const dir=a+radius*.8-.26*y;
     const crush=unit(close+Math.sin(close*Math.PI)*(.084*Math.cos(5*a+3*radius)));
     p.tx=mix(p.x,Math.cos(dir)*reach,crush)+pinch*p.nx*.008;
     p.ty=mix(p.y,Math.sin(dir)*reach*1.11,crush)+pinch*p.ny*.009;
     p.tz=mix(p.z-.12*second,Math.cos(bend)*ballRadius,crush)+pinch*(fold*.76+.018*p.nz);
     p.x=p.tx;p.y=p.ty;p.z=p.tz
   }
   for(let tick=0;tick<8;tick++){
     for(let b=0;b<bars.length;b++){
       const [a,c,l]=bars[tick%2?b:bars.length-b-1];
       const x=a.x-c.x,y=a.y-c.y,z=a.z-c.z;
       const stretch=.43*(1-l/Math.max(.00001,length(x,y,z)));
       a.x-=x*stretch;a.y-=y*stretch;a.z-=z*stretch;
       c.x+=x*stretch;c.y+=y*stretch;c.z+=z*stretch
     }
     for(const p of nodes){
       p.x+=(p.tx-p.x)*.12;p.y+=(p.ty-p.y)*.12;p.z+=(p.tz-p.z)*.095
     }
   }
   for(const p of nodes)p.track.push([p.x,p.y,p.z]);
   yield k
 }
}
function origami(canvas,sheet){
 const rnd=randomSeries(317),pi=Math.PI,cos=Math.cos,sin=Math.sin;
 const gpu=!!canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
 const cols=gpu?28:18,rows=gpu?40:26,grid=[],faces=[];
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
   const u=(i+(i>0&&i<cols?(rnd()-.5)*.65:0))/cols,v=(j+(j>0&&j<rows?(rnd()-.5)*.65:0))/rows;
   grid.push({u,v,nx:rnd()*2-1,ny:rnd()*2-1,nz:rnd()*2-1})
 }
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const a=i+j*(cols+1),b=a+1,c=a+cols+1,d=c+1;
  for(const ids of rnd()<.5?[[a,b,c],[b,d,c]]:[[a,b,d],[a,d,c]]){
    const r=rnd(),theta=rnd()*TAU;
    faces.push({ids,r,delta:rnd()*.037+.046*i/cols,dx:-.2+.16*cos(theta)+.096*(rnd()-.5),dy:.085+.24*sin(theta),dz:rnd()-.42,spin:(rnd()-.5)*18})
  }
 }
 const draw=paperSurface(canvas,sheet,faces.length),seeds=faces.map(()=>({}));
 // Prepare one fold at a time while the sheet is still unfolding. Seeking
 // directly to a later pose computes only the missing prefix of the track.
 const knots=34,track=crumpleTrack(grid,faces,knots);
 let ready=0,empty=false;
 const nextFold=()=>{ready=track.next().value};
 const idle=window.requestIdleCallback?fn=>window.requestIdleCallback(fn,{timeout:100}):fn=>setTimeout(fn,22);
 function prepare(){
  if(signal.aborted||!canvas.isConnected||ready>=knots)return;
  nextFold();
  if(ready<knots)idle(prepare)
 }
 idle(prepare);
 function paint(w,h,p,time,rect,mx,my){
  if((p<.194||p>.363)&&sheet.parentNode)sheet.remove();
  if(p<.194||p>.363)canvas.style.visibility='';
  if(p>.915||p<.03){if(!empty)draw([],w,h);empty=true;return}
  if(p<.194||p>.363)empty=false;
  const opening=range(p,.042,.194),squeeze=range(p,.363,.599),late=range(p,.55,.73);
  if(opening===1&&squeeze===0){
    if(!empty)draw([],w,h);
    canvas.style.visibility='hidden';
    const holder=document.getElementById('report');
    if(holder.firstChild!==sheet)holder.replaceChildren(sheet);
    sheet.style.transform='perspective('+(3.96*rect.width)+'px) rotateZ('+(-.169+mx*.097)+'rad) rotateX('+(-.09+my*.128)+'rad) rotateY('+(.119-mx*.145)+'rad)';
    empty=true;
    return
  }
  const f=Math.min(knots-1,Math.floor(knots*squeeze)),weight=squeeze*knots-f;
  while(ready<=f)nextFold();
  const s=mix(rect.size*1.46,rect.width,opening);
  const cx=mix(rect.ax,rect.x,opening),cy=mix(rect.ay,rect.y,opening)-sin(pi*opening)*h*.052;
  const yaw=mx*.145-.119+late*.47+(1-opening)*1.2;
  const pitch=my*.128-.09+squeeze*.24-.18*sin(pi*squeeze)-(1-opening)*1.24;
  const roll=-.169+mx*.097+.29*squeeze-.44*late+(1-opening)*1.64;
  const focal=3.96*s;
  for(const n of grid){
    const a=n.track[f],b=n.track[f+1];
    const x=mix(a[0],b[0],weight)*s,y=mix(a[1],b[1],weight)*s;
    const curve=Math.min(1,(1-opening+squeeze)*8)*(.027*sin(6*n.u+1.76*n.v)+.016*sin(4.6*n.v)+.062*mx*(n.v-.45));
    const z=s*(mix(a[2],b[2],weight)+(1-squeeze)*curve+(1-opening)*.22*Math.abs(n.u-.46));
    const qx=x*cos(yaw)-z*sin(yaw),qz=x*sin(yaw)+z*cos(yaw);
    const qy=y*cos(pitch)-qz*sin(pitch);
    n.x=qx*cos(roll)-qy*sin(roll);n.y=qx*sin(roll)+qy*cos(roll);n.z=y*sin(pitch)+qz*cos(pitch);
  }
  const tris=[];
  for(let ix=0;ix<faces.length;ix++){
   const face=faces[ix],a=grid[face.ids[0]],b=grid[face.ids[1]],c=grid[face.ids[2]];
   const cx0=(a.x+b.x+c.x)/3,cy0=(a.y+b.y+c.y)/3,cz0=(a.z+b.z+c.z)/3;
   const phase=unit((p-.576-face.delta)/.174),shrink=1-range(phase,.01,.94);
   const out=phase*(2-phase),dx=face.dx*s*out,dy=face.dy*s*out,dz=face.dz*s*out*.48;
   const seed=seeds[ix],k0=focal/(focal-cz0-dz);
   seed.x=cx+(cx0+dx)*k0;seed.y=cy+(cy0+dy)*k0;seed.out=phase;
   if(phase>=.94)continue;
   const spin=phase*face.spin,cs=cos(spin),sn=sin(spin),curl=cos(phase*(6+face.r*14));
   const points=[a,b,c].map(n=>{
    const x=(n.x-cx0)*shrink,y=(n.y-cy0)*shrink;
    const z=n.z*shrink+cz0*(1-shrink)+dz,k=focal/(focal-z);
    return {u:n.u,v:n.v,x:cx+(cx0+dx+(x*cs-y*sn)*curl)*k,y:cy+(cy0+dy+x*sn+y*cs)*k,z}
   });
   const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
   const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
   const len=Math.max(1e-7,Math.sqrt(nx*nx+ny*ny+nz*nz));
   const light=Math.max(0,Math.sign(nz)*(-.38*nx-.51*ny+.77*nz)/len);
   const shade=mix(.979+.016*cos(a.u*6+a.v*1.6),.575+.448*light+.17*cz0/s,range(squeeze,.02,.31))+.09*out;
   tris.push({points,shade,opacity:range(p,.04,.079)*(1-range(phase,.43,.87)),depth:cz0+dz})
  }
  draw(tris,w,h)
 }
 return {seeds,paint,refresh(img){sheet.getContext('2d').drawImage(img,0,0);draw.refresh?.(sheet)}}
}

function stardust(node,w,h,d){
 const r=randomSeries(1882),g=node.getContext('2d'),mobile=w<700;
 const text='LEARNERS AREA',wide=Math.min(w*.892,h*1.62,1680),high=wide*.108;
 const mask=document.createElement('canvas');mask.width=1650;mask.height=183;
 const q=mask.getContext('2d',{willReadFrequently:true});
 q.font='800 160px Bricolage Grotesque';const font=160*1624/q.measureText(text).width;
 q.font='800 '+font+'px Bricolage Grotesque';q.fillStyle='#fff';q.textAlign='center';q.fillText(text,825,92+font*.367);
 const pixels=q.getImageData(0,0,1650,183).data,targets=[];
 const num=mobile?4200:9920;
 while(targets.length<num){
   const x=Math.floor(r()*1650),y=Math.floor(r()*183);
   if(pixels[4*(1650*y+x)+3]<100)continue;
   const a=r()*TAU,rr=.06+.55*r()**.72;
   targets.push({x:(x/1650-.5)*wide,y:(y/183-.5)*high,rx:Math.cos(a)*rr,ry:Math.sin(a)*rr,l:r(),m:r(),n:r(),g:r(),z:r(),t:r()})
 }
 const shine=q.createLinearGradient(0,10,1590,164);['#a3fff6','#55f5ff','#97d9ff','#73a4ff','#ac96ff'].forEach((s,i)=>shine.addColorStop(i/4,s));
 q.globalCompositeOperation='source-in';q.fillStyle=shine;q.fillRect(0,0,1650,183);
 const pal=['#cafffa','#73fff7','#65e5ff','#85d4ff','#aaaaff','#d2c2ff','#fff'];
 g.setTransform(d,0,0,d,0,0);
 let wasEmpty=false;
 return function(p,time,fx,fy,seeds,nextTop){
   if(p<.592&&wasEmpty)return;
   g.clearRect(0,0,w,h);wasEmpty=p<.592;if(wasEmpty)return;
   const start=range(p,.601,.855),finish=range(p,.888,.977),settle=range(p,.773,.946);
   const y0=nextTop+h*(mobile?.177:.207),offset=w*.5;
   const bloom=g.createRadialGradient(offset,y0,0,offset,y0,w*.41);
   bloom.addColorStop(0,'rgba(119,239,255,'+(.104*Math.sin(start*Math.PI))+')');bloom.addColorStop(.26,'rgba(37,137,255,'+(.17*start)+')');bloom.addColorStop(1,'#074ed200');
   g.fillStyle=bloom;g.fillRect(0,0,w,h);
   const radius=Math.max(.8,Math.min(w*.00119,2.08)),reach=wide*.114;
   const touch=fx>-1&&p>.83;
   g.globalCompositeOperation='lighter';
   for(let k=0;k<targets.length;k++){
     const s=targets[k],seed=seeds[k%seeds.length];
     const u=unit((p-.594-.057*s.t)/(.233+s.g*.067));if(!u)continue;
     let split=Math.sin(Math.PI*u),join=range(u,.018,1);
     const angle=(u*.82+s.l*.41)*Math.PI,a=Math.sin(angle),b=Math.cos(angle);
     let x=join===1?offset+s.x:mix(seed.x,offset+s.x,join)+(s.rx*b-s.ry*a)*split*w*.234-split*w*(mobile?.074:.054);
     let y=join===1?y0+s.y:mix(seed.y,y0+s.y,join)+(s.rx*a+s.ry*b)*split*h*.222+split*h*(mobile?.038:.058);
     let force=0;
     if(touch){
       let dx=x-fx,dy=y-fy,dist=Math.hypot(dx,dy);
       force=Math.max(0,1-dist/reach)**2;
       x+=force*(dx*1.65+Math.cos(s.z*12+time)*reach*.55);
       y+=force*(dy*1.65+Math.sin(s.z*12+time)*reach*.55);
     }
     const tw=.5+.5*Math.sin(s.n*24+time*2.8),floater=s.z>.956;
     if(floater){
      x+=Math.sin(s.m*79+time*.46)*w*.08*join;
      y-=(.026+.29*s.l)*h*join*(.85+.15*tw)
     }
     g.globalAlpha=unit(u*7)*(p<.91?range(seed.out||0,.07,.64):1)*(.47+s.g*.53)*(floater?.24+.68*tw:1-.57*finish);
     g.fillStyle=s.n>.85||s.m>join*1.33?pal[6]:pal[Math.max(0,Math.min(5,Math.floor((s.x/wide+.5)*5+s.l*.9)))];
     const size=radius*(.49+1.07*s.m+1.6*force+.37*tw);
     g.fillRect(x,y,size,size);
     if(s.m>.986&&tw>.82){
      g.globalAlpha*=.64;g.fillRect(x-size*1.6,y+.5*size,size*4,.8);g.fillRect(x+.5*size,y-1.5*size,.8,size*4)
     }
     if(s.n>.66&&join>.76&&!floater){
       g.globalAlpha*=.28;
       g.fillRect(x+Math.sin(s.y*.42+time*1.4)*3,2*y0+high*.91-y,size*1.5,size*.65)
     }
   }
   g.globalCompositeOperation='source-over';
   g.globalAlpha=finish*.947;
   g.drawImage(mask,offset-wide/2,y0-high/2,wide,high);
   g.save();g.translate(offset,y0+high*.875);g.scale(1,-.73);
   for(let j=0;j<61;j++){g.globalAlpha=.235*finish*(j/61)**2;g.drawImage(mask,0,j*3,1650,3,Math.sin(j*.44+time*1.7)*(1-j/60)*7-wide/2,(j/61-.5)*high,wide,high/61+.4)}
   g.restore();g.globalAlpha=1
 }
}

const cast={hero:{clock:0,frames:240,len:12},desk:{clock:.31,frames:168,len:6.4},win:{clock:0,frames:48,len:3.2}};
let actor=null,actorCanvas=null,slow=0,failed=false,activeRole='',catchUp=0,scrollLift=0,clock=0;
function cue(role,span=1.15){
 const view=cast[role];view.reaction=span;view.span=span;
}
function scenes(){
 for(const [role,v] of Object.entries(cast)){
   v.node=$('.'+role+'-model');v.last=-1;v.alternate=v.node.querySelector('canvas');
   if(role==='desk')v.node.onpointerenter=()=>cue(role);
   if(role==='win')v.node.onclick=()=>{v.clock=0;requestFrame()};
   if(prefersStill())animateRole(role,0,0,0,true);
 }
}
function toss(){
 if(prefersStill())return;
 const v=cast.hero;
 if(!v.toss&&!v.returnToss){
   if(v.clock>=5.8 && v.drawTime>8.76 && v.drawTime<11.05){
     v.returnToss={from:v.drawTime,at:v.clock};return
   }
   v.toss=true;if(v.clock>=5.8)v.clock=5.8
 }
 requestFrame()
}
function strips(role,v,now){
 const n=Math.floor(now%v.len/v.len*v.frames),idx=Math.floor(n/24);
 v.sheets??=[];
 const load=k=>{
  if(v.sheets[k])return v.sheets[k];
  const a=new Image();a.decoding='async';a.src=art.banks[role][k];
  return v.sheets[k]=a
 };
 const sheet=load(idx);
 if(!sheet.complete||!sheet.naturalWidth){
  sheet.onload=()=>{if(v.node.isConnected&&(!actor||failed||prefersStill()))strips(role,v,v.drawTime??now)};
  return
 }
 if(n%24>13)load((idx+1)%art.banks[role].length);
 if(role==='hero'&&n>99&&n<127)load(7);
 if(role==='hero'&&n>=223)load(7);
 if(n===v.last)return;
 const c=v.alternate,w=sheet.naturalWidth/6,h=sheet.naturalHeight/4;
 if(c.width!==w){c.width=w;c.height=h}
 const ctx=c.getContext('2d');ctx.clearRect(0,0,w,h);
 ctx.drawImage(sheet,n%6*w,Math.floor(n%24/6)*h,w,h,0,0,w,h);v.last=n
}
function releaseGL(){
 if(failed)return;failed=true;actor=null;activeRole='';actorCanvas?.remove();
 for(const [name,v] of Object.entries(cast)){
  v.node.classList.remove('rigged');v.last=-1;if(name==='hero'||v.node.getBoundingClientRect().top<innerHeight+400)strips(name,v,v.drawTime||0)
 }
}
function bootActor(){
 if(failed||actor)return;
 try{
  const c=actorCanvas=document.createElement('canvas');c.className='live-scene';
  c.setAttribute('aria-hidden','true');
  if(!c.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:true})){releaseGL();return}
  c.addEventListener('webglcontextlost',releaseGL);
  actor=RIWI3D.mount(c,printSheet())
 }catch(err){releaseGL()}
}
function animateRole(name,dt,x,y,stopped=false){
 const v=cast[name],el=v.node;
 if(!el)return;
 if(!stopped)bootActor();
 if(!stopped){
  v.clock+=dt;
  v.reaction=Math.max(0,(v.reaction||0)-dt);
 }
 let moment=v.clock;
 if(name==='hero'){
   if(v.clock>8.35&&v.toss){v.clock=5.8;v.toss=false}
   if(v.toss)moment=v.clock;
   else if(v.clock>=5.8){
     // Alternate a full gesture with quiet breathing. Both paths meet at
     // phase zero, with a longer rest before the next greeting.
     const t=(v.clock-5.8)%14;
     if(t<4.1)moment=8.4+3.599*(t/4.1-.055*Math.sin(t*2*Math.PI/4.1));
     else{
       const a=(t-4.1)/9.9;
       moment=8.4+1.14*Math.sin(Math.PI*a)**2*(.68+.31*Math.cos(4*Math.PI*a))
     }
   }
   if(v.returnToss){
     const p=unit((v.clock-v.returnToss.at)/.48);
     moment=mix(v.returnToss.from,11.999,ease(p));
     if(p===1){v.clock=5.8;v.toss=true;v.returnToss=null}
   }
   if(stopped)moment=5.55;
   if(v.clock>10000)v.clock=5.61
 }
 if(name==='win'&&stopped)moment=2.47;
 if(name==='win'&&moment>=3.13)moment=2.88+.25*Math.cos((moment-3.13)*4);
 v.drawTime=moment;
 if(name==='hero'){
   const {xx,yy,size,leap,sit,t,up,go}=RIWI3D.path(moment);
   const start=cache.start,anchor=lerpActor(start, cache.seatX, go*.50+up*.50);
   function lerpActor(a,b,t){return a+(b-a)*t}
   const scale=size*cache.factor*(1-.062*leap);
   // A ballistic arc through the take-off and landing heights. The contact
   // point of the seated figure remains pinned to the actual ice rim.
   const ground=lerpActor(cache.floor,cache.seatY+.252*scale,up)-.118*leap;
   cache.anchor={x:anchor,y:ground,scale};
   cache.palm=art.points[Math.floor(moment*20)%240];
   el.style.left=anchor*100+'%';el.style.top=ground*100+'%';
   el.style.transform='translate(-50%,-91.05%) scale('+scale+')';
   const shadow=cache.contact;
   shadow.style.cssText='left:'+anchor*100+'%;top:'+(up>.55?cache.seatY:cache.floor)*100+'%;opacity:'+((1-leap)*(dawn?.55:.86))+';scale:'+(size*(1-.49*leap))+' 1';
   cache.heroTime=t
 }
 if(stopped||failed||!actor){el.classList.remove('rigged');strips(name,v,moment);return}
 if(actorCanvas.parentNode!==el||activeRole!==name||!el.classList.contains('rigged')){
  if(activeRole&&activeRole!==name){
   const old=cast[activeRole];old.node.classList.remove('rigged');strips(activeRole,old,old.drawTime||0)
  }
  el.append(actorCanvas);activeRole=name;el.classList.add('rigged');v.size=0
 }
 if(!v.size){
   const ratio=name==='desk'?4/3:.8;
   v.size=Math.ceil(Math.min(950,Math.max(355,el.clientHeight*Math.min(1.67,window.devicePixelRatio*1.27))));
   actor.resize(Math.round(v.size*ratio),v.size);
 }
 const q=1-(v.reaction||0)/(v.span||1);
 const action=range(q,0,.24)*(1-range(q,.63,1));
 try{
   const real=moment;
   const point=actor.draw(name,real,x,y,action,v.toss||false);if(point)cache.palm=point
 }catch(e){releaseGL()}
}

let observer,ringObserver,cache=null,raf,previous=0,resizeTimer;
const ease=p=>p*p*(3-2*p),unit=x=>Math.max(0,Math.min(x,1));
function still(){return prefersStill()||document.hidden||modal.open}
function setupMotion(){
 observer?.disconnect();ringObserver?.disconnect();
 const showing=all('.reveal');
 observer=new IntersectionObserver(rows=>rows.forEach(row=>{if(row.isIntersecting){row.target.classList.add('in');observer.unobserve(row.target)}}),{rootMargin:'0px 0px -3% 0px'});
 showing.forEach(el=>observer.observe(el));
 ringObserver=new IntersectionObserver(rows=>rows.forEach(row=>row.target.classList.toggle('sleep',!row.isIntersecting)));
 all('.prism,.plate').forEach(el=>ringObserver.observe(el));
 updateMode();measure();document.fonts.ready.then(()=>{if(!signal.aborted)measure()})
}
function updateMode(){
 document.documentElement.classList.toggle('still',prefersStill());
 all('.reveal').forEach(x=>{if(prefersStill())x.classList.add('in')});
}
function randomSeries(seed){return()=>{seed=(seed*16807)%2147483647;return seed/2147483647}}
let surface=null,journeyNode;
const cursor={x:-99,y:-99,u:-99,v:-99};
onPage(window,'pointermove',e=>{
 cursor.x=e.clientX;cursor.y=e.clientY;
 if(!cache||still())return;requestFrame();
 const target=e.target.closest?.('.viewer');
 if(target&&!galleryGesture){
   const box=target.getBoundingClientRect();
   target.style.setProperty('--pitch',(3.8-(e.clientY-box.top)/box.height*8)+'deg');
   target.style.setProperty('--yaw',((e.clientX-box.left)/box.width*11-5.5)+'deg')
 }
},{passive:true});
onPage(document,'pointerout',e=>{
 if(!e.relatedTarget)cursor.x=cursor.y=-99;
 if(e.target.closest?.('.viewer')&&!e.relatedTarget?.closest?.('.viewer'))$('.viewer')?.removeAttribute('style')
});
function fit(node,w,h,d=1){
 node.width=Math.round(w*d);node.height=Math.round(h*d);
 const c=node.getContext('2d');c.setTransform(d,0,0,d,0,0);return c
}
function stagePrepare(){
 const {paper,type,w,H,d}=cache;
 if(journeyNode!==paper){
   journeyNode=paper;
   surface=origami(paper,printSheet());
   onPage(paper,'webglcontextlost',e=>{e.preventDefault();const next=document.createElement('canvas');next.id='origami';next.setAttribute('aria-hidden','true');paper.replaceWith(next);journeyNode=null;surface=null;measure()},{once:true});
 }else surface.refresh(printSheet());
 paper.width=Math.round(w*d);paper.height=Math.round(H*d);
 type.width=paper.width;type.height=paper.height;
 cache.particles=stardust(type,w,H,d)
}
function measure(){if(signal.aborted)return;
 const plate=$('.plate'),hero=$('.hero'),stage=$('.stage'),outer=$('.journey');
 const w=stage.clientWidth;
 const simple=prefersStill()||innerHeight<355||(w<=760&&innerHeight<553);
 outer.classList.toggle('simple',simple);
 const H=stage.clientHeight;
 // Leave enough space for one open description. A click must not move the
 // sticky layer or change the sheet's target while it is being crumpled.
 const list=$('#stepList');
 const buttons=all('#stepList button').reduce((sum,b)=>sum+b.offsetHeight,0);
 const allowance=Math.max(...all('#stepList .detail p').map(n=>n.offsetHeight));
 list.style.minHeight=(buttons+2*parseFloat(getComputedStyle(list).rowGap)+allowance+1)+'px';
 const d=Math.min(1.7,devicePixelRatio||1,Math.sqrt(2780000/(w*H)));
 const sky=fit($('#dust'),w,H,d),rnd=randomSeries(55156);
 const stars=Array.from({length:Math.max(42,Math.min(117,w/12))},()=>[rnd()*w,rnd()*H,rnd(),rnd()*6.28]);
 const paper=$('#origami'),type=$('#dustType');
 if(journeyNode&&journeyNode!==paper)paper.replaceWith(journeyNode);
 cache={hero,stage,w,H,outer,plate,d,simple,sky,stars,bar:$('#bar'),progress:$('.scrollLine'),
  paper:$('#origami'),type,report:$('#report'),path:$('.resolution'),plan:$('.how'),
  riwi:$('#riwi'),peak:$('.peak'),contact:$('.contact'),platform:$('#platform'),touch:$('.touchRiwi'),
  links:all('nav a').map(a=>[a,$(a.hash)]),factor:Math.min(1,plate.offsetWidth/plate.offsetHeight*1.01),
  shard:$('.shard'),first:$('.waypoint')||$('#days h2'),progressValue:0
 };
 const c=cache;
 c.mobile=matchMedia('(max-width:760px),(max-aspect-ratio:9/10)').matches;
 const box=plate.getBoundingClientRect();
 c.trustBottom=$('.trust').getBoundingClientRect().bottom-hero.getBoundingClientRect().top;
 const safeX=Math.max($('.copy p').getBoundingClientRect().right,$('.plain').getBoundingClientRect().right,$('h1 em').getBoundingClientRect().right)+22;
 // The contact patch is measured on the upper rim of the ice zero.
 c.seatX=dawn?.837:.796;c.seatY=dawn?.413:.454;
 c.floor=dawn?.821:.886;
 const navFloor=c.mobile?c.trustBottom+8:c.bar.offsetHeight+7;
 const room=(box.top-hero.getBoundingClientRect().top+c.seatY*box.height-navFloor)/(.496*box.height);
 c.factor=Math.min(.665,Math.max(.39,room),w/(.80*box.height));
 c.start=c.mobile?Math.max(.61,.705-(w*.5-.208*box.height*c.factor-10)/box.width):Math.max(.616,Math.min(.68,(safeX+.202*box.height*c.factor-box.left)/box.width));
 for(const key of ['hero','path','plan']){c[key].removeAttribute('style');c[key].inert=false}
 if(simple){
   cache.path.querySelector('.overline').style.removeProperty('opacity');
   cache.report.replaceChildren(printSheet());
 }else{cache.report.replaceChildren()}
 for(const name of ['riwi','peak']){
   const sub=cache[name],n=sub.querySelector(':scope>canvas')||sub.appendChild(document.createElement('canvas'));
   n.className='effects';n.setAttribute('aria-hidden','true');
   cache[name+'G']=fit(n,sub.clientWidth,sub.clientHeight,1)
 }
 for(const v of Object.values(cast))v.size=0;
 previous=0;scenes();syncScroll();
 if(simple)renderStatic();
 requestFrame()
}
function renderStatic(){
 if(!cache)return;
 for(const role of Object.keys(cast))animateRole(role,0,0,0,true);
 cache.sky.clearRect(0,0,cache.w,cache.H);
}
let pendingScroll=0;
const showLayer=(el,a,off)=>{
 el.inert=a<.73;el.style.opacity=a;el.style.visibility=a<=.001?'hidden':'visible';
 if(off!==undefined)el.style.transform='translateY('+off+'px)'
}
function syncScroll(){
 pendingScroll=0;if(!cache)return;
 const c=cache,{w,H,hero,plan,outer,path,stage}=c,r=outer.getBoundingClientRect();
 const p=c.progressValue=unit(-r.top/Math.max(1,r.height-H));
 c.visible=r.bottom>0;c.onIntro=hero.getBoundingClientRect().bottom>0;
 const h=innerHeight;
 c.desk=c.riwi.getBoundingClientRect().top<h&&c.riwi.getBoundingClientRect().bottom>0;
 c.prize=c.peak.getBoundingClientRect().top<h&&c.peak.getBoundingClientRect().bottom>0;
 c.bar.classList.toggle('daybar',dawn&&(c.simple?hero.getBoundingClientRect().bottom>c.bar.offsetHeight*.55:p<.082));
 c.bar.classList.toggle('solid',scrollY>30);
 c.progress.style.transform='scaleX('+unit(scrollY/Math.max(1,document.documentElement.scrollHeight-h))+')';
 let active='';
 for(const [a,b] of c.links)if((b===plan&&!c.simple?p>.156:b.getBoundingClientRect().top<=h*.42))active=a.hash;
 for(const [a] of c.links)a.classList.toggle('here',active===a.hash);
 if(c.simple){c.shard.style.opacity='0';stage.style.setProperty('--dream','0')}
 if(!c.simple){
  const ha=1-range(p,.03,.127),sa=range(p,.125,.211),pa=range(p,.72,.86);
  // Both blocks share a document offset, and the paper inherits it directly
  // from the live DOM rectangle. No second camera or cross-fade at the fold.
  const lift=H*.824*unit((p-.61)/.39);
  c.nextTop=H-lift;
  path.querySelector('.overline').style.opacity=range(p,.87,.964);
  c.plan.style.setProperty('--lift',lift+'px');

  showLayer(hero,ha);
  if(p<.14||!c.receded){
    const depth=range(p,0,.16);
    hero.style.setProperty('--depth',String(depth));
    c.receded=p>=.14;
  } showLayer(plan,sa,(1-range(p,.1,.211))*32-lift);
  c.plan.inert=sa<.73||lift>H*.763;
  showLayer(path,pa,c.nextTop);
  stage.style.setProperty('--dream',String(.74+.26*range(p,.025,.19)));
  const l=c.first.getBoundingClientRect(),q=unit((H-r.bottom)/Math.max(1,H-c.bar.offsetHeight-12));
  const part=range(p,.929,1),move=range(q,0,1);
  c.shard.style.opacity=String(part*(1-range(q,.83,1)));
  if(p>.92&&q<1){
   const x=mix(w*.523,l.x+l.width/2,move)+Math.sin(Math.PI*q)*w*.06;
   const y=mix(H*.484,l.y+l.height/2,q)+Math.sin(q*Math.PI)*H*.109;
   c.shard.style.transform='translate3d('+x+'px,'+y+'px,0) rotate('+(320*q-36)+'deg) scale('+(1+Math.sin(q*Math.PI))+')'
  }
  c.first.classList.toggle('arrive',q>.81&&q<1);
 }
 c.changed=true;requestFrame()
}
function jumpTo(k){
 if(k==='#plan'&&!cache.simple)window.scrollTo({top:(cache.outer.offsetHeight-cache.H)*.29});
 else if(k==='#top')window.scrollTo({top:0});
 else $(k)?.scrollIntoView()
}
onPage(document,'click',e=>{
 const a=e.target.closest('a[href^="#"]');if(a){e.preventDefault();jumpTo(a.hash)}
})
function requestFrame(){if(!raf&&cache&&!document.hidden&&!modal.open&&(!prefersStill()||cache.changed))raf=requestAnimationFrame(advance)}
function plane(g,x,y,width,angle,bank,a){
 g.save();g.translate(x,y);g.rotate(angle);g.scale(width,width);g.globalAlpha=a;
 g.shadowBlur=10;g.shadowColor='#65cbff55';
 const tip=[.58,-.13],fold=[-.27,.12],wing=[-.57,-.28*bank];
 const tri=(a,b,c,c1,c2)=>{
   const fill=g.createLinearGradient(a[0],a[1],b[0],b[1]);fill.addColorStop(0,c1);fill.addColorStop(1,c2);
   g.fillStyle=fill;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.lineTo(...c);g.closePath();g.fill()
 };
 tri(wing,tip,fold,'#82cdfa','#fff');g.shadowBlur=0;
 tri(fold,[-.26,.24],tip,'#3871bd','#b7ebff');
 tri([-.26,.24],[-.13,.113],tip,'#4186d6','#172760');
 tri([-.51,.1+.12*bank],tip,[-.24,-.02],'#c4faff','#fff');
 g.restore()
}
// Small specular flashes trace the cracks in the ice. The camera and
// character share this plate's local coordinates, including on narrow screens.
function iceLight(g,time,x,y,w,h){
 g.save();g.globalCompositeOperation='lighter';
 const points=[[.467,.508],[.581,.478],[.531,.846],[.644,.823],[.755,.529],[.895,.711],[.837,.862],[.422,.79],[.606,.635]];
 points.forEach(([u,v],i)=>{
  const th=time*1.33+i*5.59,glow=Math.pow(Math.max(0,Math.cos(th)),27);
  if(glow<.01)return;
  g.save();g.translate(x+w*u,y+h*v);g.rotate(.31*Math.sin(th+i*7));g.globalAlpha=.75*glow;
  g.shadowColor='#8af5ff';g.shadowBlur=9;g.fillStyle='#e0fbff';
  const l=(.5+glow*.5)*Math.min(w*.0135,22);
  g.beginPath();g.moveTo(-l,0);g.quadraticCurveTo(-1,-.68,0,-l*.72);
  g.quadraticCurveTo(.9,-.68,l,0);g.quadraticCurveTo(.9,.68,0,l*.72);g.quadraticCurveTo(-1,.68,-l,0);g.fill();g.restore()
 });
 for(let j=0;j<36;j++){
  const phase=j*1.07+time*.76;
  const a=x+w*(.436+.47*((j*17)%37)/36)+Math.sin(phase)*w*.014;
  const b=y+h*(.894+.073*((j*13)%31)/30);
  g.globalAlpha=(.06+.064*Math.sin(time*2.2+j*81));g.fillStyle=j%3?'#76ebff':'#286cd3';
  g.fillRect(a,b,w*(.015+.009*Math.sin(phase)),1.21)
 }
 g.restore()
}
function flightPath(c,p){
 const {w,H,plate,hero,anchor,palm,sky:g,heroTime:t}=c;
 const box=plate.getBoundingClientRect(),r=hero.getBoundingClientRect(),x0=box.left-r.left,y0=box.top-r.top;
 if(dawn)daylight(g,clock,x0,y0,box.width,box.height);else iceLight(g,clock,x0,y0,box.width,box.height);
 const dx=anchor.x*box.width+x0,dy=anchor.y*box.height+y0,size=anchor.scale*box.height;
 c.touch.style.cssText='left:'+(dx-size*.197)+'px;top:'+(dy-size*.753)+'px;width:'+size*.40+'px;height:'+size*.697+'px';
 let x=dx+(palm[0]-.5)*size*.8,y=dy+(palm[1]-.9105)*size;
 let a=Math.min(100,size*.143);
 const arrival=range(t,3.37,4.78),away=range(t,5.84,6.5)*(1-range(t,7.82,8.32));
 const toX=x,toY=y-a*.208;
 const arc=k=>{
   // A slight crosswind banks the plane in from the empty sky beside the head.
   const catchPoint=art.points[95],reach=range(k,.65,1);
   const ex=mix(dx+(catchPoint[0]-.5)*size*.8,toX,reach);
   const ey=mix(dy+(catchPoint[1]-.9105)*size-a*.208,toY,reach);
   const low=c.mobile?Math.max(c.trustBottom+a*.55,y0+box.height*.16):y0+box.height*.204;
   const start=c.mobile?Math.max(a*.76,ex-w*.10):Math.min(ex-a*.08,Math.max(w*.505,ex-w*.115));
   const bend=Math.min(a*.265,Math.abs(ex-start)*.54);
   const cross=Math.sin(k*TAU);
   return [mix(start,ex,k)-bend*Math.sin(k*Math.PI)+cross*bend*.65,
         mix(low,ey,k)+cross*a*.25-Math.sin(k*Math.PI)*a*.12];
 };
 [x,y]=arc(arrival);
 if(arrival>0&&arrival<1){
  g.save();g.setLineDash([5,7]);g.strokeStyle='#c1f4ff99';g.lineWidth=1.35;g.beginPath();
  for(let i=0;i<=64;i++)g.lineTo(...arc(mix(Math.max(0,arrival-.35),arrival,i/64)));
  g.globalAlpha=1-range(arrival,.85,1);g.stroke();g.restore()
 }
 x-=away*size*.076;y-=away*size*.183;
 const alpha=(1-range(p,.02,.068))*range(t,3.45,3.86)*(1-range(away,.18,.55));
 if(alpha>0)plane(g,x,y,a*(.52+.48*arrival),mix(.88,-.18,arrival)+Math.sin(arrival*Math.PI*2)*.34+away*3,.89+.19*Math.sin(t*4),alpha);
 c.origin={ax:toX,ay:toY,size:a};
 // Powder trails are emitted at the sole and the lip of the ice, not at the screen centre.
 if(t<3.99){
  for(const [at,k] of [[1.25,0],[1.67,1],[2.09,2],[2.52,3],[3.42,4]]){
    const f=(t-at)/.55;if(f<0||f>1)continue;
    const landing=k===4;
    const px=x0+box.width*(landing?c.seatX:mix(c.start,mix(c.start,c.seatX,.5),(k+1)/4));
    const py=y0+box.height*(landing?c.seatY:c.floor);
    g.save();g.globalCompositeOperation='lighter';g.fillStyle='#baecff';
    for(let j=0;j<(landing?68:23);j++){
      const p=(j*71%83)/83,sgn=j%2===0?1:-1,dist=(landing?sgn*(.083+p*.157*f):-(.01+.162*f*p))*box.height;
      const fall=(.148*f*f-.165*f*(.32+p*.82))*box.height;
      if(fall>1)continue;
      g.globalAlpha=(1-f)*(.25+.56*p);
      g.fillRect(px+dist,py+fall,1+2*p,1+p)
    }
    g.restore()
  }
 }

}
function paintJourney(c,time){
 const {w,H,report,stage,progressValue:p}=c;
 if(p<.016&&!c.particles)return;
 if(!c.particles)stagePrepare();
 const rect=report.getBoundingClientRect(),sr=stage.getBoundingClientRect(),x=rect.x+rect.width/2,y=rect.y+rect.height/2-sr.y;
 const proximity=Math.max(Math.abs(cursor.x-x)/rect.width,Math.abs(cursor.y-y)/rect.height);
 const tilt=range(p,.19,.25)*(1-range(p,.34,.41))*(1-range(proximity,.44,.7));
 const mx=cursor.u<0?0:(unit(.5+(cursor.u-x)/w)*2-1)*tilt;
 const my=cursor.v<0?0:(unit(.5+(cursor.v-y)/H)*2-1)*tilt;
 const origin=c.origin||{ax:w*.68,ay:H*.5,size:64};
 surface.paint(w,H,p,time,{...origin,x,y,width:rect.width},mx,my);
 c.particles(p,time,cursor.u,cursor.v,surface.seeds,c.nextTop)
}
function advance(now){
 raf=0;const c=cache;
 if(!c||document.hidden||modal.open)return;
 const {w,H,sky,stars,progressValue:p}=c;
 if(prefersStill()){c.changed=false;return}
 const realDt=previous?(now-previous)/1000:0,dt=Math.min(.065,Math.max(.001,realDt));previous=now;
 const time=clock+=dt,before=c.onIntro&&(c.simple||p<.14);
 if(actor&&realDt<.8){
   slow=realDt>.082?slow+1:Math.max(0,slow-1);
   if(slow>6)releaseGL()
 }
 if(cursor.u===-99){cursor.u=cursor.x;cursor.v=cursor.y}
 const speed=1-Math.exp(-dt*8),change=Math.abs(cursor.x-cursor.u)+Math.abs(cursor.y-cursor.v);
 cursor.u+=(cursor.x-cursor.u)*speed;cursor.v+=(cursor.y-cursor.v)*speed;
 const px=cursor.x<0?0:unit(cursor.u/w)*2-1,py=cursor.y<0?0:unit(cursor.v/H)*2-1;
 if(before){
  animateRole('hero',dt,px,py);
  flakes(sky,w,H,stars,time);
  flightPath(c,c.simple?0:p)
 }else if(c.desk)animateRole('desk',dt,px,py);
 else if(c.prize)animateRole('win',dt,px,py);
 if(c.visible&&!c.simple&&(c.changed||before||change>.15||(p>.845&&now-(c.lastGlitter||0)>31)||c.force)){
   c.lastGlitter=now;paintJourney(c,time);c.force=false
 }
 if(c.desk||c.prize)atmosphere(c,time,c.desk,c.prize);
 c.changed=false;
 if(before||c.desk||c.prize||c.visible&&(change>.15||p>.845))requestFrame();
 else previous=0
}
function flakes(sky,w,h,stars,t){
 sky.clearRect(0,0,w,h);
 for(const [x,y,k,m] of stars){
  let x1=(x+Math.sin(t*.44+m)*22+k*t*2.5+w)%w;
  let y1=(y+t*(5+13*k))%h;
  sky.globalAlpha=(.16+.55*k)*(.72+.28*Math.sin(t+m));
  sky.fillStyle=k>.7?'#e1f6ff':'#93d7ff';
  if(k>.91){sky.save();sky.translate(x1,y1);sky.rotate(m+t*.55);sky.strokeStyle='#beedff';sky.lineWidth=.8;
   sky.beginPath();for(let j=0;j<6;j++){sky.moveTo(0,0);sky.lineTo(0,3.7);sky.moveTo(-1.1,2.9);sky.lineTo(0,1.8);sky.lineTo(1.1,2.9);sky.rotate(Math.PI/3)}sky.stroke();sky.restore()
  }else{sky.beginPath();sky.arc(x1,y1,.45+k*.96,0,Math.PI*2);sky.fill()}
 }
}
onPage(window,'scroll',()=>{if(!pendingScroll)pendingScroll=requestAnimationFrame(syncScroll)},{passive:true});
onPage(window,'resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(measure,120)});
onPage(document,'visibilitychange',()=>{if(document.hidden)stopSpeech();else requestFrame()});
onPage(motion,'change',e=>{systemStill=e.matches;updateMode();measure()});
function atmosphere(c,t,desk,peak){
 const ctx=desk?c.riwiG:c.peakG,w=ctx.canvas.width,h=ctx.canvas.height;
 ctx.clearRect(0,0,w,h);
 ctx.fillStyle='#ffd898';
 for(let i=0;i<72;i++){
  const p=(t*.082+i*.3186)%1,x=((i*.73+p*.15)%1)*w,y=(1-p)*h;
  ctx.globalAlpha=(.26+.18*Math.sin(i+t*3))*Math.sin(p*Math.PI);
  ctx.beginPath();ctx.arc(x,y,.7+(i%5)*.31,0,TAU);ctx.fill()
 }
 if(!desk){
   const r=c.peak.querySelector('.summit').getBoundingClientRect(),rh=r.height;
   const x1=w*.84,y1=rh*.48;
   const clock=cast.win.clock;
   const bb=c.peak.querySelector('.win-model').getBoundingClientRect();
   const cx=bb.x+bb.width/2,cy=bb.top-c.peak.getBoundingClientRect().top+bb.height*.56;
   if(clock<3.47)for(let k=0;k<84;k++){
     const f=(clock-1.13-(k%9)*.025)/1.91;if(f<0||f>=1)continue;
     const seed=(k*13%41)/41;
     const spread=(k%2?-1:1)*bb.width*(.071+f*(.36+seed*.41));
     const y=cy+bb.height*(1.03*f*f-(.89+seed*.56)*f);
     if(y>cy+bb.height*.35)continue;
     ctx.save();ctx.translate(cx+spread,y);ctx.rotate(f*12+k);ctx.globalAlpha=.89*(1-f*f);
     ctx.fillStyle=['#f8ffff','#7effe8','#ffda8c','#749cff'][k%4];ctx.fillRect(-2,-4,4,7*Math.cos(k+18*f));ctx.restore()
   }
   const dx=cursor.u<0?0:(cursor.u/w-.5)*90;
   ctx.globalCompositeOperation='lighter';
   for(let j=0;j<34;j++){
    ctx.beginPath();ctx.lineWidth=2.3;
    ctx.strokeStyle='rgba(60,224,255,'+(.019*(1+Math.cos(j*.091+t*.58)))+')';
    for(let i=0;i<=90;i++){
     const a=i/90;
     ctx.lineTo(w*(.34+a*.65)+dx*(.3+.4*a),rh*(.45-.55*a+.04*Math.sin(a*13+t*.88+j*.03)+.017*Math.cos(a*39-t*.72)+j*.002))
    }
    ctx.stroke()
   }
   const dawn=ctx.createRadialGradient(x1,y1,1,x1,y1,.15*w);
   dawn.addColorStop(0,'#ffa052');dawn.addColorStop(1,'#ff990000');
   ctx.globalAlpha=.18+.14*Math.sin(t*1.81);ctx.fillStyle=dawn;ctx.fillRect(0,0,w,h);
   ctx.globalCompositeOperation='source-over';
   return
 }
 const anchor=$('.desk-model').getBoundingClientRect(),root=c.riwi.getBoundingClientRect(),target=$('.sentence').getBoundingClientRect();
 const scale=anchor.width/980;
 const x0=anchor.left-root.left+anchor.width*.435,y0=anchor.top-root.top+anchor.height*.785;
 const x1=target.x-root.x+16,y1=target.y-root.y+target.height*.52;
 ctx.globalCompositeOperation='lighter';
 for(let j=0;j<3;j++){
  const x=anchor.left-root.left+anchor.width*.81+9*j*scale,y=anchor.top-root.top+anchor.height*.56;
  ctx.lineWidth=1.3;ctx.beginPath();ctx.strokeStyle='#f5fbff';ctx.globalAlpha=.23;
  for(let k=0;k<=40;k++){
   let u=k/40;
   ctx.lineTo(x+u*scale*(13+21*Math.sin(t*2+j+u*10)),y-u*119*scale*(.88+.16*Math.cos(t+j)))
  }
  ctx.stroke()
 }
 if(!pending){ctx.globalCompositeOperation='source-over';return}
 for(let n=0;n<120;n++){
  const u=(t*(pending?1.25:.29)+n*.0061)%1;
  const x=mix(x0,x1,u)+Math.sin(u*TAU)*w*.046;
  const y=mix(y0,y1,u)-Math.sin(u*Math.PI)*Math.min(h*.21,154)+Math.sin(u*TAU*1.6+t)*Math.sin(u*Math.PI)*26;
  ctx.globalAlpha=Math.sin(u*Math.PI)*(pending?.94:.57)*(.6+.4*Math.cos(n*1.87+t));
  ctx.fillStyle=u>.4?'#6ee5ff':'#ffc36e';
  ctx.beginPath();ctx.arc(x+Math.sin(n*72)*8,y+Math.sin(n*.47)*8,1.1+n%3*.52,0,TAU);ctx.fill()
 }
 ctx.globalCompositeOperation='source-over'
}

// Retain the V5 two-label roller. Rebuild only the changed subtree, including
// nested CTA labels and late-rendered test controls. The visual clone is CSS
// generated to keep accessible names and copied text single-valued.
function roll(button){
 if(!button||button.classList.contains('login')||!button.matches(edgeSelector)||button.dataset.phase||button.querySelector('.la-roll-clip')||!button.isConnected)return;
 const walk=document.createTreeWalker(button,NodeFilter.SHOW_TEXT),nodes=[];
 while(walk.nextNode()){
   const n=walk.currentNode;
   if(n.textContent.trim()&&!n.parentElement.closest('.la-roll-clip,svg,output,textarea,select,.wave'))nodes.push(n);
 }
 if(nodes.length)button.classList.add('la-roll-button');
 for(const node of nodes){
   const clip=document.createElement('span');clip.className='la-roll-clip';
   const track=document.createElement('span');track.className='la-roll-track';
   const a=document.createElement('span');a.className='la-roll-label';a.textContent=node.textContent.trim();
   const b=a.cloneNode(false);b.setAttribute('aria-hidden','true');b.dataset.copy=a.textContent;
   track.append(a,b);clip.append(track);node.replaceWith(clip)
 }
}
const edgeSelector='.prism, .login';
const lightObserver=new IntersectionObserver(changes=>{
 for(const row of changes)row.target.classList.toggle('lit-edge',row.isIntersecting)
},{rootMargin:'25px'});
function watchEdges(el,add=true){
 if(el.nodeType!==1)return;
 const edges=[...el.querySelectorAll(edgeSelector)];if(el.matches(edgeSelector))edges.push(el);
 edges.forEach(edge=>{if(add){roll(edge);lightObserver.observe(edge)}else lightObserver.unobserve(edge)})
}
const edgeMutations=new MutationObserver(batch=>{
 for(const change of batch){
  const parent=change.target.closest?.(edgeSelector);
  if(parent&&!change.target.closest('.la-roll-clip'))roll(parent);
  for(const el of change.removedNodes)watchEdges(el,false);
  for(const el of change.addedNodes)watchEdges(el)
 }
});edgeMutations.observe(host,{subtree:true,childList:true});
onPage(document,'visibilitychange',()=>document.documentElement.classList.toggle('hidden-tab',document.hidden));
onPage(document,'pointerdown',e=>{
 const b=e.target.closest?.(edgeSelector);
 if(!b||b.closest(".gallery-stack")||b.disabled||prefersStill())return;
 const {left,top,width,height}=b.getBoundingClientRect();
 b.style.setProperty('--edge-tap',Math.atan2(e.clientY-top-height/2,e.clientX-left-width/2)+'rad');
 b.animate([{scale:'1'},{scale:'.949'},{scale:'1.024'},{scale:'1'}],{duration:380,easing:'ease-out'})
},{passive:true});
onPage(document,'pointermove',ev=>{
 if(ev.pointerType!=='mouse'||prefersStill())return;
 const hit=ev.target.closest(edgeSelector);
 if(!hit||hit.disabled)return;
 const r=hit.getBoundingClientRect();
 hit.style.setProperty('--edge-tap',(Math.atan2(ev.clientY-r.top-r.height*.5,ev.clientX-r.left-r.width*.5)+1.5708)+'rad')
},{passive:true});

/** Tab-local recovery. Callers validate server/content identity before showing a draft. */
function sessionDraft(key, onFailure = () => {}) {
  return {
    read() {
      try {
        const value = sessionStorage.getItem(key);
        return value === null ? null : JSON.parse(value);
      } catch {
        onFailure();
        return null;
      }
    },
    write(value) {
      try {
        sessionStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        onFailure();
        return false;
      }
    },
    clear() {
      try { sessionStorage.removeItem(key); }
      catch { onFailure(); }
    },
  };
}

const US_ENGLISH = 'en-US';

function americanUtterance(text, {rate = 0.92} = {}) {
  const {speechSynthesis: speech, SpeechSynthesisUtterance: Utterance} = window;
  if (!speech || typeof Utterance !== 'function' || !text) return null;

  const available = speech.getVoices?.() ?? [];
  const voices = available.filter(voice =>
    voice.lang.replace('_', '-').toLowerCase() === 'en-us');
  if (available.length && !voices.length) return null;
  const preferred = [
    /natural|neural|premium|enhanced/i,
    /google us english/i,
    /samantha|ava|allison|jenny|aria/i,
  ];
  const voice = preferred.map(pattern => voices.find(item => pattern.test(item.name))).find(Boolean)
    ?? voices.find(item => item.default) ?? voices[0];
  const utterance = new Utterance(text);
  utterance.lang = US_ENGLISH;
  utterance.rate = rate;
  if (voice) utterance.voice = voice;
  return utterance;
}

function speakAmerican(text, options) {
  const utterance = americanUtterance(text, options);
  if (!utterance) return false;
  if (options?.onstart) utterance.onstart = options.onstart;
  if (options?.onerror) utterance.onerror = options.onerror;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}

const LV=['A1','A2','B1','B2','C1','C2'],NM=['Starter','Elementary','Intermediate','Upper-intermediate','Advanced','Proficiency'];
const SK={g:'Grammar',v:'Vocabulary',r:'Reading',l:'Listening',u:'Use of English'},ORD=['l','r','u','g','v'];
const Q=[{"l":0,"s":"g","q":"Choose the sentence about a daily routine.","opts":["She usually walk to work.","She usually walks to work.","She is usually walk to work.","She walking usually to work."],"answer":1,"x":""},{"l":0,"s":"v","q":"Choose the opposite of “early”.","opts":["soon","late","quickly","before"],"answer":1,"x":""},{"l":0,"s":"r","q":"When does Ali finish work?","opts":["At 8 a.m.","At 9 a.m.","At 5 p.m.","At 6 p.m."],"answer":2,"x":"Ali works in a library. He arrives at eight forty-five, begins work at nine and goes home at five. His brother finishes at six."},{"l":0,"s":"l","q":"What time will the train actually leave?","opts":["7:45","8:05","8:15","8:30"],"answer":2,"x":"Good morning. The train at seven forty-five has been cancelled. The next one leaves at eight fifteen. Please be on the platform by eight oh five."},{"l":0,"s":"u","q":"At a café, you are ready to order. Which request is most appropriate?","opts":["Could I have a tea, please?","Would you have a tea?","Do I get you a tea?","I should give you a tea."],"answer":0,"x":""},{"l":1,"s":"g","q":"“We ___ the exhibition last Saturday.”","opts":["have visited","visited","were visiting","had visited"],"answer":1,"x":""},{"l":1,"s":"v","q":"Which document shows you have already paid?","opts":["invoice","receipt","estimate","application"],"answer":1,"x":""},{"l":1,"s":"r","q":"Why did Anna miss the bus?","opts":["She forgot the route.","The bus was full.","Her alarm did not ring.","She went to the wrong stop."],"answer":2,"x":"Anna arrived late because her alarm did not ring. She missed the 8:10 bus and took the next one at 8:40."},{"l":1,"s":"l","q":"When will the class start?","opts":["10:00","10:15","10:30","11:00"],"answer":2,"x":"We usually begin at ten, but our teacher’s train is delayed. Today we will start half an hour later, at ten thirty."},{"l":1,"s":"u","q":"You need to reschedule a lesson. Which message is best?","opts":["I will not arrive yesterday.","Could we move tomorrow’s lesson to Friday?","My lesson can be moving after.","Tomorrow we are not previous lesson."],"answer":1,"x":""},{"l":2,"s":"g","q":"I wish I ___ more time to study.","opts":["have","had","will have","am having"],"answer":1,"x":""},{"l":2,"s":"v","q":"Which word best describes someone whose promises you can depend on?","opts":["consistent","reliable","predictable","accurate"],"answer":1,"x":""},{"l":2,"s":"r","q":"What is the writer’s main concern?","opts":["The price of buses","The number of shops","The lack of evening services","The quality of roads"],"answer":2,"x":"Public transport has improved during the day, but people who work late still struggle to get home. The last bus leaves before many evening shifts finish."},{"l":2,"s":"l","q":"Why did the workshop finish early?","opts":["The presenter was unwell","A technical issue interrupted the session","Too few people registered","The venue was double-booked"],"answer":1,"x":"We planned to continue until five. Attendance was good and the speaker felt fine, but the sound system stopped working, so we finished early."},{"l":2,"s":"u","q":"You disagree politely in a team meeting. Choose the best response.","opts":["I understand your point, but could we consider another option?","That is not right, and everybody knows it.","You should have thought before speaking.","Whatever, do as you like."],"answer":0,"x":""},{"l":3,"s":"g","q":"Hardly ___ the presentation begun when the alarm rang.","opts":["had","has","did","was"],"answer":0,"x":""},{"l":3,"s":"g","q":"If she had left earlier, she ___ the train.","opts":["will catch","would catch","would have caught","caught"],"answer":2,"x":""},{"l":3,"s":"v","q":"“Mitigate” a risk means to ___.","opts":["ignore it","increase it","reduce its impact","describe it"],"answer":2,"x":""},{"l":3,"s":"v","q":"Which collocation is most natural?","opts":["deeply concern about","deep concern about","strong concerned for","high concerning on"],"answer":1,"x":""},{"l":3,"s":"r","q":"What is the writer’s attitude toward remote work?","opts":["Entirely negative","Unconditionally positive","Cautiously supportive","Completely neutral"],"answer":2,"x":"Remote work can make employment accessible to more people, particularly those with lengthy commutes. Yet managers should not assume it suits every task: mentoring and collaborative design sometimes benefit from being together."},{"l":3,"s":"r","q":"What is the main implication?","opts":["The pilot proved the system useless.","The results require broader testing.","All regions are identical.","The costs have disappeared."],"answer":1,"x":"A pilot programme reduced waste by 18% in one city. However, the organisers warned that local recycling facilities differ considerably, so the outcome should not be extrapolated without further trials."},{"l":3,"s":"l","q":"What was Jack's attitude to nutritional food labels before this project?","opts":["He didn't read everything on them.","He didn't think they were important.","He thought they were too complicated."],"answer":0,"x":"/api/study-plan/monthly/sequence/level/landing/audio/1"},{"l":3,"s":"l","q":"Why didn’t Amy phone her family?","opts":["She didn't have enough credit left on her phone.","She forgot that she had promised to call them.","She didn't want them to hear her sounding unhappy."],"answer":2,"x":"/api/study-plan/monthly/sequence/level/landing/audio/4"},{"l":3,"s":"u","q":"Which sentence expresses a cautious inference?","opts":["He might have misunderstood the instructions.","He had to misunderstand the instructions.","He must not misunderstood the instructions.","He will have misunderstand the instructions."],"answer":0,"x":""},{"l":3,"s":"u","q":"Choose the strongest but fair concession.","opts":["Although the cost is high, the long-term benefits may justify it.","The cost is high, so any benefit is impossible.","The cost is high, and every benefit is certain.","The cost is high because it is high."],"answer":0,"x":""},{"l":4,"s":"g","q":"Rarely ___ such a nuanced analysis in a public debate.","opts":["we encounter","do we encounter","we do encounter","are we encounter"],"answer":1,"x":""},{"l":4,"s":"g","q":"Had the findings been replicated, the claim ___ stronger.","opts":["is","will be","would have been","was"],"answer":2,"x":""},{"l":4,"s":"v","q":"“Equivocal” evidence is ___.","opts":["overwhelming","irrelevant","open to multiple interpretations","deliberately false"],"answer":2,"x":""},{"l":4,"s":"v","q":"“Inadvertently” most nearly means ___.","opts":["unintentionally","confidently","repeatedly","strategically"],"answer":0,"x":""},{"l":4,"s":"r","q":"What rhetorical strategy does the author use?","opts":["A tentative finding followed by a definitive dismissal","A comparison of two mutually exclusive models","Concession followed by qualification","A chronological explanation with no evaluative stance"],"answer":2,"x":"The intervention undeniably improved short-term engagement. Nevertheless, treating engagement as a proxy for sustained learning risks overlooking whether participants retain and transfer the knowledge months later."},{"l":4,"s":"r","q":"Which inference is best supported?","opts":["All groups improved, but at different rates.","The analysis may mask internal differences.","The improvement cannot be attributed to the intervention.","Prior experience was excluded from the analysis."],"answer":1,"x":"Although the aggregate figures suggest modest gains, separating participants by prior experience reveals two sharply contrasting trajectories. The overall average therefore tells only part of the story."},{"l":4,"s":"l","q":"What problem did the woman have with the swan?","opts":["She misunderstood its intentions.","She underestimated the speed of its approach.","She failed to realise the consequences of disturbing it."],"answer":2,"x":"/api/study-plan/monthly/sequence/level/landing/audio/8"},{"l":4,"s":"l","q":"Scott and Liz agree that using Maori terminology in their presentation","opts":["will be of interest to international students.","is required as a component of their research.","would be best avoided."],"answer":2,"x":"/api/study-plan/monthly/sequence/level/landing/audio/10"},{"l":4,"s":"u","q":"Which claim is most carefully qualified?","opts":["The policy is guaranteed to improve outcomes.","The findings suggest an association, although causation remains unproven.","The policy works in every situation.","The evidence has eliminated all uncertainty."],"answer":1,"x":""},{"l":4,"s":"u","q":"Choose the transition that signals a consequence of the policy change.","opts":["Nevertheless","Consequently","By contrast","For example"],"answer":1,"x":""},{"l":5,"s":"g","q":"No sooner ___ the announcement been made than speculation intensified.","opts":["should","has","had","would have"],"answer":2,"x":""},{"l":5,"s":"g","q":"Were it not for the preliminary data, the hypothesis ___ untenable.","opts":["would remain","would have remained","will have remained","had remained"],"answer":0,"x":""},{"l":5,"s":"v","q":"“Perspicacious” most nearly means ___.","opts":["astute and perceptive","analytical but indecisive","precise and methodical","sceptical and dismissive"],"answer":0,"x":""},{"l":5,"s":"v","q":"“Obfuscate” an argument means to ___.","opts":["challenge its assumptions","compress its complexity","qualify its conclusions","make it less clear"],"answer":3,"x":""},{"l":5,"s":"r","q":"Which underlying critique is implied?","opts":["Staff deliberately misreported all completion figures.","The main source of inefficiency was administrative duplication.","The metrics worked poorly because too little information was collected.","A measurement framework can distort the phenomenon it purports to capture."],"answer":3,"x":"Once departments were ranked by the volume of completed cases, staff began prioritising quick resolutions. The reported efficiency gains were real in a narrow sense, but the more complex cases accumulated out of view."},{"l":5,"s":"r","q":"What is the author’s central paradox?","opts":["Uniform rules inevitably erase all socioeconomic differences.","Safeguards designed to improve fairness may introduce new inequities.","The reform failed solely because staff misapplied the scoring rules.","Extracurricular achievements provide no useful admissions evidence."],"answer":1,"x":"The revised admissions rules sought to eliminate subjective judgement. Yet by assigning rigid scores to extracurricular activities, they inadvertently advantaged applicants who could afford extensive private coaching."},{"l":5,"s":"l","q":"What do the students think about research into the impact of nutritional food labelling?","opts":["It did not produce clear results.","It focused on the wrong people.","It made unrealistic recommendations."],"answer":0,"x":"/api/study-plan/monthly/sequence/level/landing/audio/2"},{"l":5,"s":"l","q":"What does Darren now think about the Latin name of the red squirrel?","opts":["It is meaningless.","It is an amusing description.","It is suitable for this species."],"answer":2,"x":"/api/study-plan/monthly/sequence/level/landing/audio/26"},{"l":5,"s":"u","q":"Which version makes a subtle reservation without outright dismissal?","opts":["The thesis is defensible only if its critics abandon their objections.","The thesis has merit, though its underlying assumptions warrant scrutiny","The thesis is persuasive in all essential respects, notwithstanding minor uncertainties.","The thesis warrants dismissal unless every assumption is empirically proven."],"answer":1,"x":""},{"l":5,"s":"u","q":"“The arrangement was a ___ solution, intended to bridge the gap until the full system was ready.”","opts":["piecemeal","stopgap","comprehensive","permanent"],"answer":1,"x":""}];

const sh=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=(crypto?.getRandomValues?crypto.getRandomValues(new Uint32Array(1))[0]:Math.floor(Math.random()*0xffffffff))%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
let S={m:0,i:0,a:[],qs:[],pc:{},t:'6.5',d:'',mn:'60',res:null};
const publicQuestionId=q=>LV[q.l]+'-'+({g:'grammar',v:'vocabulary',r:'reading',l:'listening',u:'use'}[q.s])+'-'+Q.slice(0,Q.indexOf(q)+1).filter(x=>x.l===q.l&&x.s===q.s).length;
const publicQuestions=new Map(Q.map(q=>[publicQuestionId(q),q]));
let bankVersion=2166136261;
for(const char of JSON.stringify(Q))bankVersion=Math.imul(bankVersion^char.charCodeAt(0),16777619);
let draftUnavailable=false;
const publicDraft=sessionDraft('la:arctic-preview:v1',()=>{draftUnavailable=true;});
let draftExpiry=0;
function shownQuestion(id,q,order){
 return {id,l:q.l,s:q.s,q:q.q,x:q.x,o:order.map(k=>({t:q.opts[k],k,ok:k===q.answer}))};
}
function savePublicDraft(){
 if(![1,2].includes(S.m))return;
 publicDraft.write({bankVersion,expiry:draftExpiry,mode:S.m,index:S.i,
  order:S.qs.map(q=>[q.id,q.o.map(o=>o.k)]),answers:S.a,filling,plays:S.pc,target:S.t,date:S.d,minutes:S.mn});
}
function restorePublicDraft(){
 const row=publicDraft.read();
 if(!row)return;
 if(row.bankVersion!==bankVersion||!Number.isFinite(row.expiry)||row.expiry<=Date.now()||
    ![1,2].includes(row.mode)||!Number.isInteger(row.index)||row.index<0||row.index>(row.mode===1?16:17)||
    !Array.isArray(row.order)||row.order.length!==17||!Array.isArray(row.answers)||row.answers.length!==17){
  publicDraft.clear();return;
 }
 const unique=new Set(),questions=[];
 for(const [i,entry] of row.order.entries()){
  const [id,order]=Array.isArray(entry)?entry:[];
  const q=publicQuestions.get(id),answer=row.answers[i];
  if(!q||unique.has(id)||!Array.isArray(order)||order.length!==q.opts.length||new Set(order).size!==order.length||
     order.some(k=>!Number.isInteger(k)||k<0||k>=q.opts.length)||
     (answer!==null&&(!Number.isInteger(answer)||answer< -1||answer>=q.opts.length))||
     (row.mode===2&&answer===null)){publicDraft.clear();return;}
  unique.add(id);questions.push(shownQuestion(id,q,order));
 }
 if(['5.5','6.0','6.5','7.0','7.5','8.0','8.5','9.0'].includes(row.target))S.t=row.target;
 if(['30','45','60','90','120'].includes(row.minutes))S.mn=row.minutes;
 if(typeof row.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.date)&&validDate(row.date)&&row.date>=localISO())S.d=row.date;
 filling=row.mode===1&&row.filling===true;draftExpiry=row.expiry;S.m=row.mode;S.i=row.index;S.qs=questions;S.a=row.answers;
 S.pc=Object.fromEntries(Object.entries(row.plays??{}).filter(([i,v])=>/^([0-9]|1[0-6])$/.test(i)&&Number.isInteger(v)&&v>=0&&v<=3));
}

function score(){const n=Array(6).fill(0),c=Array(6).fill(0),sk={};let sc=0,mx=0;
S.qs.forEach((q,i)=>{const ok=Number.isInteger(S.a[i])&&S.a[i]>=0&&q.o[S.a[i]].ok;n[q.l]++;mx+=q.l+1;(sk[q.s]=sk[q.s]||[0,0])[1]++;if(ok){c[q.l]++;sc+=q.l+1;sk[q.s][0]++}});
const p=sc/mx;let idx=[.22,.38,.54,.70,.86].filter(t=>p>=t).length,sec=-1;
c.forEach((v,L)=>{if(v>=2)sec=L});idx=Math.min(idx,sec+1); /* tasodifiy topishdan himoya: yuqori daraja kamida 2 ta to‘g‘ri javob talab qiladi */
const rk=Object.entries(sk).map(([k,v])=>[k,v[0]/v[1]]).sort((x,y)=>x[1]-y[1]||ORD.indexOf(x[0])-ORD.indexOf(y[0]));
return{p,idx,sk,rk,total:c.reduce((x,y)=>x+y,0)}}


function selectSet(){ const counts=[2,3,3,3,3,3];let selected=[];
 for(let tries=0;tries<100;tries++){
  selected=counts.flatMap((need,level)=>sh(Q.filter(q=>q.l===level&&!q.x.startsWith("/api/"))).slice(0,need));
  if(['g','v','r','l','u'].every(s=>selected.filter(q=>q.s===s).length>=2))break;
 }
 // Keep all five competencies measurable even on an unlucky draw.
 if(!ORD.every(k=>selected.filter(q=>q.s===k).length>=2)){
  selected=['lg','lru','lvg','rvu','gru','guv'].flatMap((skills,level)=>
   [...skills].map(s=>sh(Q.filter(q=>q.l===level&&q.s===s&&!q.x.startsWith('/api/')))[0]))
 }
 S.qs=sh(selected).map(q=>shownQuestion(publicQuestionId(q),q,sh(q.opts.map((_,k)=>k))));
 }
// The guest plan is local. Store progress, never the learner's free text.
let localOnly=false;
const earned=new Set();
const logKey='la:guest:v15', practiceNames=['Listening','Reading','Writing'];
let historyLog={},noteDrafts={},practiceType=0,practising=1,previewing=false;
const localISO=(d=new Date())=>new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
function toDay(iso){return Date.parse(iso+'T00:00:00Z')/86400000}
const validDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(toDay(s));
let since=localISO();
const attempts=()=>S.a.filter(a=>Number.isInteger(a)&&a>=0).length;
const hasEstimate=()=>S.m===2&&attempts()===17;
// Keep authoring IDs stable so text, voice, waveform and model always resolve together.
const library=dailyLessons.map((row,index)=>({row,index,line:art.lines[index],voice:art.speech[index],wave:art.waves[101+index],model:alternatives[index]}));
let profile=null, priorities=[];
function validProfile(p){
 return p&&Number.isInteger(p.level)&&p.level>=0&&p.level<6&&ORD.every(k=>{
  const [hits,n]=Array.isArray(p.skills?.[k])?p.skills[k]:[];
  return Number.isInteger(n)&&n>0&&Number.isInteger(hits)&&hits>=0&&hits<=n
 })&&ORD.reduce((n,k)=>n+p.skills[k][1],0)===17
}
function adapt(p){
 profile=p;
 const gaps=ORD.map(k=>{const [a,b]=p.skills[k];return [k,1-a/b]}).sort((a,b)=>b[1]-a[1]);
 storedFocus=gaps[0][1]?gaps[0][0]:'';
 // Weighted rotation, including consolidation days even for a perfect score.
 const weights=gaps.map(([k,g])=>.14+g*g*2.5),sum=weights.reduce((a,b)=>a+b),debt=weights.map(()=>0);
 const pool=library.slice();
 priorities=[];
 for(let dayIndex=0;dayIndex<30;dayIndex++){
  weights.forEach((w,i)=>debt[i]+=w);
  const slot=debt.indexOf(Math.max(...debt)),key=gaps[slot][0];debt[slot]-=sum;
  priorities.push(key);
  const target=.06+.48*p.level/5+dayIndex/45;
  const complexity=e=>{
   const row=e.row;
   const amount=({l:e.line.length/230,r:row[7].length/174,v:(new Set(row[7].toLowerCase().split(' '))).size/26,g:row[15].length/90,u:row[13].length/85})[key];
   return Math.abs(.55*e.index/29+.45*amount-target)
  };
  pool.sort((a,b)=>complexity(a)-complexity(b)||a.index-b.index);
  const e=pool.shift();
  dailyLessons[dayIndex]=e.row;art.lines[dayIndex]=e.line;art.speech[dayIndex]=e.voice;
  art.waves[101+dayIndex]=e.wave;alternatives[dayIndex]=e.model;
 }
}
function recordAssessment(){
 if(!hasEstimate())return;
 const r=score(),p={skills:Object.fromEntries(ORD.map(k=>[k,r.sk[k]])),level:r.idx};
 if(!validProfile(p))return;
 if(JSON.stringify(p)===JSON.stringify(profile))return;
 if(!profile)S.t=['5.5','5.5','6.0','6.5','7.5','8.5'][r.idx];
 day=1;since=localISO();marks.clear();historyLog={};noteDrafts={};earned.clear();
 adapt(p);storePlan();
 if($('#days')){
  $('#days').outerHTML=studyPath();watchSummit();refreshReturn();measure();
  if(currentSlide===1)syncDemo()
 }
}
function dayFocus(d){return priorities[d-1]||''}
function skillIndex(d){return {l:0,r:1,v:1,u:2,g:2}[dayFocus(d)]??0}
function priorityOrder(d){return [...new Set([skillIndex(d),0,1,2])]}
function targetExercise(d,k){
 if(!profile||skillIndex(d)!==k)return '';
 const s=dayFocus(d);
 return ({l:t('Asosiy tafsilotni tinglang','Listen for the key detail'),r:t('Matndan dalil toping','Locate supporting evidence'),v:t('Matndagi so‘zni tiklang','Recall a missing word'),g:t('Gap tuzilishini tekshiring','Check the sentence structure'),u:t('Mos bog‘lovchini tanlang','Use the right connector')})[s]
}
function loadPlan(){
 try{
  const obj=JSON.parse(localStorage.getItem(logKey)||'{}');
  if(!validProfile(obj.profile))return;
  adapt(obj.profile);
  if(validDate(obj.since)&&obj.since<=localISO())since=obj.since;
  if(['30','45','60','90','120'].includes(obj.minutes))S.mn=obj.minutes;
  if(['5.5','6.0','6.5','7.0','7.5','8.0','8.5','9.0'].includes(obj.target))S.t=obj.target;
  if(validDate(obj.date)&&obj.date>=localISO())S.d=obj.date;

  for(const [k,v] of Object.entries(obj.log||{})){
   if(/^([1-9]|[12]\d|30)-[0-2]$/.test(k)&&['tried','done'].includes(v))historyLog[k]=v
  }
  if(obj.day>=1&&obj.day<=30&&Number.isInteger(obj.day))day=obj.day;
 }catch{}
}
let storedFocus='';
function noteStorage(){
 localOnly=true;
 const alert=$('.volatile');
 if(alert)alert.hidden=false
}
function focusSkill(){
 if(hasEstimate()){let r=score();return r.total===17?'':r.rk[0][0]}
 return S.m===2?'':storedFocus
}
function storePlan(){
 if(!profile)return;
 try{localStorage.setItem(logKey,JSON.stringify({profile,since,day,log:historyLog,minutes:S.mn,target:S.t,date:S.d,focus:storedFocus}))}catch{noteStorage()}
}
function routine(d){
 const focus=dayFocus(d),target=+S.t,stretch=target>=7.5;
 const until=validDate(S.d)?toDay(S.d)-toDay(since)-d+1:null;
 const phase=until!==null&&until<0?'after':until!==null&&until===0?'exam':until!==null&&until<=3?'light':until!==null&&until<=7?'final':d>23?'final':'build';
 const weights=[3,3,3];
 if(profile)for(const k of ORD){
  const [hits,n]=profile.skills[k];
  weights[{l:0,r:1,v:1,g:2,u:2}[k]]+=(1-hits/n)*(k==='l'?3:1.5)
 }
 if(focus)weights[skillIndex(d)]+=3;
 if(stretch)weights[2]+=2;
 else if(target<6.5)weights[1]+=2;
 if(phase==='final')weights[0]+=2;
 if(phase==='light'||phase==='exam'){weights[1]+=2;weights[2]=2}
 const sum=weights.reduce((a,b)=>a+b),a=Math.round(minutes()*weights[0]/sum),b=Math.round(minutes()*weights[1]/sum);
 return {focus,phase,stretch,split:[a,b,minutes()-a-b],until}
}
function strategy(d){
 const {phase,stretch,until,focus}=routine(d);
  const dailyTip={
  l:t('Javobni tanlashdan oldin vaqt, raqam yoki joyni yozib oling.','Note the time, number or place before choosing an answer.'),
  v:t('Matndagi yangi so‘zni toping va uni o‘z gapingizda ishlating.','Find a new word in the passage and use it in a sentence.'),
  r:t('Javobni matndagi aniq dalil bilan tekshiring.','Check your answer against a phrase in the passage.'),
  g:t('Gapni yozib, ega va fe’l mosligini tekshiring.','Write the sentence and check subject–verb agreement.'),
  u:t('Ikki fikrni mos bog‘lovchi bilan birlashtiring.','Link the two ideas with a suitable connector.')
 }[focus];
 const line=({
  exam:t('Imtihon kuni. Faqat tanish iboralarni eslang.','Exam day. Keep it light and recall familiar phrases.'),
  light:t('Yengil takrorlash. Oldingi xatolaringizni qayta ishlang.','Light review. Revisit your missed answers.'),
  after:t('Imtihondan keyingi ixtiyoriy mashq.','Optional practice after your exam.'),
  final:t('Vaqt bilan ishlang. Oxirida xatolarni tekshiring.','Work to a timer. Check mistakes at the end.'),
  build:dailyTip||(stretch?t('Dalilni toping va o‘z so‘zlaringiz bilan ifodalang.','Find the evidence and paraphrase it.'):t('Avval asosiy fikrni, keyin tafsilotlarni toping.','Find the main idea, then the details.'))
 })[phase];
 const distance=until===null?'':until>0?t(' · Imtihongacha '+until+' kun',' · '+until+(until===1?' day to exam':' days to exam')):'';
 return `<div class="strategy"><strong>IELTS ${S.t}${distance}</strong><p>${focus?t('Bugungi yo‘nalish — '+SK[focus]+'. ','Today’s focus — '+SK[focus]+'. '):''}${line}</p></div>`
}
function tasklist(d){
 const row=dailyLessons[d-1];
 return [['sound','Listening Test '+d,row[0]],['note','Reading · '+row[0],t('Javobni matndan toping','Find the evidence')],['pencil','Writing · '+row[0],t('Fikrlarni bog‘lang','Connect ideas')+' · '+row[14]]]
}
function nextPractice(){
 const retry=Object.keys(historyLog).find(key=>historyLog[key]==='tried');
 if(retry)return retry.split('-').map(Number);
 for(let offset=0;offset<30;offset++){
   const d=(day-1+offset)%30+1;
   if(marks.has(d))continue;
   const priority=skillIndex(d);
   for(const k of new Set([priority,0,1,2]))if(historyLog[d+'-'+k]!=='done')return [d,k];
 }
 return null
}
function returnAction(){
 if(!profile)return button('one',i('volume')+t('Sinov savoli','Try one question'),'plain');
 const next=nextPractice();
 if(!next)return button('toPlan',i('tick')+t('Rejam','My plan'),'plain');
 const [d,k]=next;
 return button('resumeLesson',i('arrow')+dayTitle(d)+' · '+practiceNames[k],'plain')
}
function progressCopy(){
 if(profile){
   const finished=Object.values(historyLog).filter(v=>v==='done').length
   return i('tick')+t(marks.size+' / 30 kun',marks.size+' / 30 days')+' <b></b> '+t(finished+' / 90 mashq',finished+' / 90 exercises')
 }
 return i('shield')+' '+t('5 yo‘nalish','5 skills')+' <b></b> '+t('10 daqiqa','10 min')+' <b></b> '+t('Hisob ochish shart emas','No sign-up required')
}
function refreshReturn(){
 const trust=$('.copy .trust');
 if(trust)trust.innerHTML=progressCopy();
 const old=$('.copy .actions .plain');
 if(old)old.outerHTML=returnAction()
}
function guidedPractice(k){
 const time=routine(practising).split[k]
 const tasks=[
  t('Matnni yopib, eshitgan gapingizni yozing. Qayta tinglab, tushib qolgan so‘zlarni toping. Oxirida gapni ovoz chiqarib takrorlang.','Hide the transcript and write down what you hear. Replay the clip, check missing words and repeat the sentence aloud.'),
  t('Javobingizga dalil bo‘lgan jumlani toping. Qolgan ikki variant nega mos kelmasligini yozing. Matnni yopib, asosiy fikrni bir gapda ayting.','Find the supporting sentence. Explain why the other two choices fail, then close the text and summarise it in one sentence.'),
  t('Namunani yoping. Shu bog‘lovchi yordamida hayotingizdan ikkita yangi misol yozing. Ularni ovoz chiqarib o‘qing va ortiqcha so‘zlarni olib tashlang.','Hide the model. Use the same linking phrase in two sentences about your life. Read them aloud and cut unnecessary words.')
 ]
 return `<details class="studyMore" ${profile&&k===skillIndex(practising)?'open':''}><summary>${t('Mustaqil mashq','Independent practice')} · ${time} min ${i('down')}</summary><p>${tasks[k]}</p>${extraDrill(k,practising)}</details>`
}
function statusFor(d,k){
 const value=historyLog[d+'-'+k];
 return value==='done'?t('Bajarildi','Completed'):value==='tried'?t('Qayta urining','Try again'):''
}
function recap(){
 const due=Object.keys(historyLog).filter(key=>historyLog[key]==='tried');
 return due.length?button('retryMiss',i('refresh')+t('Xatolar ustida ishlash','Review mistakes')+' · '+due.length,'textual retryMiss'):''
}
function refreshSchedule(){
 if(!$('.tasks'))return;
 refreshReturn();
 $('.tasks').innerHTML=tasks();
 $('#dailyTime').value=S.mn;
 storePlan()
}
function showDayPlan(keepActions=false){
 if(!profile){if(modal.open)endPanel();showPanel('test');return}
 if($('#examDate')&&!$('#examDate').reportValidity())return;
 if(modal.open)endPanel();
 refreshSchedule();
 if(keepActions){
   const controls=$('.tasks [data-cmd=adjust]');
   controls.focus({preventScroll:true});
   controls.scrollIntoView({block:'nearest',behavior:'instant'});
   return
 }
 const calendar=$('.cal');
 const mode=prefersStill()?'instant':'smooth';
 const heading=$('.peakTitle');
 const fits=calendar.getBoundingClientRect().bottom-heading.getBoundingClientRect().top+$('#bar').offsetHeight+26<=innerHeight;
 (fits?heading:calendar).scrollIntoView({block:'start',behavior:mode});
 $('[data-cmd="day:'+day+'"]').focus({preventScroll:true})
}
function tune(){
 return `<h2 id="dialogTitle">${t('Rejani moslang','Adjust your plan')}</h2><div class="planFields">
 <label>${t('IELTS maqsadi','Target band')}<select id="goalPick">${['5.5','6.0','6.5','7.0','7.5','8.0','8.5','9.0'].map(v=>`<option ${v===S.t?'selected':''}>${v}</option>`).join('')}</select></label>
 <label>${t('Kuniga','Per day')}<select id="timePick">${minuteOptions()}</select></label>
 <label>${t('Imtihon sanasi (ixtiyoriy)','Exam date (optional)')}<input type="date" id="datePick" min="${localISO()}" value="${S.d}"></label></div>
 <p class="muted">${t('Imtihon yaqinlashganda reja yengil takrorlashga o‘tadi. Vaqtlar mustaqil mashq uchun tavsiya.','The plan switches to lighter revision before your exam. Times include independent practice.')}</p>
 ${prism('commitPlan',t('Saqlash','Save'))}`
}
function exportPlan(){
 const text=['Learners Area · IELTS '+S.t,S.d||'',t('Kunlik reja','Daily plan')+' · '+S.mn+' min',''];
 for(let d=1;d<=30;d++){
  const tmp=document.createElement('div');tmp.innerHTML=strategy(d);
  text.push(dayTitle(d)+' · '+dailyLessons[d-1][0]+(marks.has(d)?' ✓':''),tmp.querySelector('strong').textContent,tmp.querySelector('p').textContent);
  tasklist(d).forEach(([_,title,info],k)=>text.push('  '+title+' · '+info+' · '+routine(d).split[k]+' min '+statusFor(d,k)));
  text.push('')
 }
 deliverText('Learners-Area-30.txt',text.join('\n'))
}
function beginLesson(k,d=day,preview=false){
 if(!profile&&!preview){showPanel('test');return}
 practising=d;practiceType=k;previewing=preview;
 if(openPanel==='test'){reviewIndex=-1;refreshProfile()}
 if(!preview&&d!==day)setDay(d);
 showPanel('lesson')
}
function lesson(){
 const k=practiceType,d=practising,row=dailyLessons[d-1],off=k===1?8:1;
 const title=previewing&&!profile?practiceNames[k]:dayTitle(d)+' · '+practiceNames[k];
 const quiz=k!==2;
 const body=quiz?`${k===0?soundBar(100+d):`<blockquote lang="en">${row[7]}</blockquote>`}
 <h3 lang="en">${row[off]}</h3>
 <div class="answers" lang="en">${[0,1,2].map((n)=>{
 const ix=(n+Math.floor(d*1.35)+k*2)%3;
 return button('pick:'+n,`<b>${'ABC'[n]}</b><span>${row[off+1+ix]}</span>`,'lessonPick')
 }).join('')}</div>
 ${k===0?`<details class="trans"><summary>${t('Audio matni','Transcript')}${i('down')}</summary><p lang="en">${art.lines[d-1]}</p></details>`:''}`:
 `<blockquote lang="en">${row[13]}</blockquote>
 <h3>${t('“'+row[14]+'” yordamida bitta gap yozing.','Write one sentence using “'+row[14]+'”.')}</h3>
 <textarea autocomplete="off" spellcheck="true" aria-label="Writing" lang="en" placeholder="${t('Javobingiz…','Your answer…')}" maxlength="600"></textarea>
 ${button('verifyWriting',i('tick')+t('Namuna bilan solishtirish','Compare with a model'),'simple-btn')}`;
 return `<div class="practiceHead"><span>${toolIcon([3,4,9][k])}</span><div>${label(previewing?t('Sinov mashqi','Practice round'):row[0])}<h2 id="dialogTitle">${title}</h2></div></div>
 <p class="practiceFocus">${practiceFocus(k,d)}</p>
 ${body}<div class="feedback" role="status"></div><div class="nextExercise"></div>`
}
function feedback(ok){
 const k=practiceType,d=practising,row=dailyLessons[d-1],key=d+'-'+k;
 const finishing=ok&&!previewing&&historyLog[key]!=='done'&&doneCount(d)===2;
 if(!previewing && (ok || historyLog[key]!=='done')){
   if(ok&&historyLog[key]!=='done')earned.add(key);
   historyLog[key]=ok?'done':'tried';
   markDay();
   refreshSchedule()
 }
 const f=modal.querySelector('.feedback');
 const cue=row[k===0?5:12];
 const intro=ok?t('To‘g‘ri.','Correct.'):t('Yana bir bor urinib ko‘ring.','Give it another try.');
 const evidence=k===0? t(row[6],'Listen again for this phrase.'):t('Matnda ushbu dalilni toping.','Look for this evidence in the text.');
 const extra=k===2?'':`<strong>${intro}</strong> ${evidence}<q lang="en">${cue}</q>`;
 const step=routine(d),rest=step.phase==='exam'||step.phase==='light';
 const follow=rest?t('Bugun shu iborani bir marta yoddan ayting.','Recall this phrase once today.'):step.stretch?
 t('Endi shu fikrni boshqa so‘zlar bilan inglizcha ayting.','Now paraphrase the idea in English.'):t('Matnni yopib, muhim iborani takrorlang.','Hide the text and repeat the key phrase.');
 f.className='feedback '+(ok?'good':'retry');
 if(quizActive())f.innerHTML=(k===0&&d===1?'<strong>'+intro+'</strong> '+t('“Usually” odatdagi vaqtni bildiradi. Savol imtihon payti haqida.','“Usually” refers to normal hours. The question asks about exam time.')+'<q lang="en">'+cue+'</q>':extra)+(ok?`<small>${follow}</small>`:'');
 else f.innerHTML=`<strong>${ok?t('Namunaga mos.','Matches a model.'):t('Yana solishtiring.','Compare again.')}</strong> ${ok?t('Ma’noni namuna bilan solishtiring.','Compare the meaning with this model.'):writingHint()}<q lang="en">${row[15]}</q><small>${t('Boshqa to‘g‘ri variantlar ham bo‘lishi mumkin.','Other valid answers are possible.')}</small>`;
 if(ok)f.insertAdjacentHTML('beforeend',guidedPractice(k));
 if(finishing){
  f.insertAdjacentHTML('beforeend',`<div class="arrival" role="status">${tickSymbol('true')}<span>${marks.size===30?t('Reja yakunlandi','Plan complete'):dayTitle(d)+' '+t('yakunlandi','complete')}</span><b>${marks.size} / 30</b></div>`)
 }
 modal.querySelector('.nextExercise').innerHTML=previewing?
 `${prism('test',startLabel())}${!profile?'':button('toPlan',t('Rejani ko‘rish','See plan'),'textual')}`:
 (ok&&nextPractice()?prism('resumeLesson',dayTitle(nextPractice()[0])+' · '+practiceNames[nextPractice()[1]]):'')+
 button('toPlan',t('Rejam','My plan'),'textual');
 if(finishing){
   const next=nextPractice();
   modal.querySelector('.nextExercise').innerHTML=(next?prism('resumeLesson',dayTitle(next[0])+' · '+practiceNames[next[1]]):button('exportEnd',i('download')+t('Natijani olish','Download results'),'textual'))+
   button('toPlan',t('Rejam','My plan'),'textual')
 }
 if(profile&&ok&&previewing&&k===0&&d===1&&!historyLog['1-0']){
   modal.querySelector('.nextExercise').insertAdjacentHTML('afterbegin',button('keepOne',i('tick')+t('Rejaga yozish','Count in plan'),'textual'))
 }
 const next=modal.querySelector('.nextExercise');
 if(next.getBoundingClientRect().bottom>modal.getBoundingClientRect().bottom-15)modal.querySelector('.inside').scrollTop=modal.querySelector('.inside').scrollHeight
}
function quizActive(){return practiceType!==2}
function dailyPick(n){
 const k=practiceType,d=practising,ok=(n+Math.floor(d*1.35)+k*2)%3===0;
 const els=modal.querySelectorAll('.lessonPick');
 els.forEach((e,i)=>{e.setAttribute('aria-pressed',String(i===n));e.classList.toggle('ok',ok&&i===n);e.classList.toggle('oops',!ok&&i===n)});
 feedback(ok)
}
function planCommands(cmd,val){
 switch(cmd){
 case 'keepOne':
   if(previewing&&practising===1&&practiceType===0&&modal.querySelector('.lessonPick.ok')){
     if(day!==1)setDay(1);
     previewing=false;feedback(true);
     modal.querySelector(".practiceHead .caption").textContent=dailyLessons[0][0];
   }break;
 case 'advanceDate':if(day<30)setDay(day+1);$('.dates [aria-pressed=true]').focus();break;
 case 'exportEnd':downloadButton('exportEnd',exportPlan);break;
 case 'recallDay':{
   const skill=skillIndex(+val);
   beginLesson(skill,+val,true);break
 }
 case 'coach':beginLesson(+val);break;
 case 'resumeLesson':{
   const next=nextPractice();if(next)beginLesson(next[1],next[0]);else showDayPlan();
   break
 }
 case 'one':beginLesson(0,1,true);break;
 case 'daily':beginLesson(+val);break;
 case 'goDay':beginLesson(0,Math.min(30,day+1));break;
 case 'verifyWriting':checkWriting();break;
 case 'toPlan':showDayPlan();break;
 case 'adjust':showPanel('adjust');break;
 case 'commitPlan':
   if(!$('#datePick').reportValidity())break;
   S.d=$('#datePick').value;S.mn=$('#timePick').value;S.t=$('#goalPick').value;savePublicDraft();showDayPlan(true);
   runButton($('.tasks [data-cmd=adjust]'),()=>{if(localOnly)throw new Error('local')},t('Saqlanmoqda…','Saving…'),t('Saqlandi','Saved'),t('Saqlanmadi','Not saved'));break;
 case 'retryMiss':{
   const key=Object.keys(historyLog).find(k=>historyLog[k]==='tried');
   if(key){const [d,k]=key.split('-').map(Number);beginLesson(k,d)}break
 }
 case 'exportPlan':downloadButton('exportPlan',exportPlan);break;
 default:return false
 }
 return true
}
modal.addEventListener('input',e=>{
 if(openPanel==='lesson'&&e.target.matches('textarea')){
   if(!previewing)noteDrafts[practising]=e.target.value;
   modal.querySelector('.feedback').replaceChildren();modal.querySelector('.nextExercise').replaceChildren()
 }
});
loadPlan();

for(let d=1;d<=30;d++)if(doneCount(d)===3)marks.add(d);

// Match the wording to the original question, independent of display order.
// Six questions that require server-side audio never enter the offline test.
const explainByPrompt=new Map();
for(const line of `0|“Usually” odatni bildiradi. Present Simple’da “she” bilan fe’lga -s qo‘shiladi.|“Usually” signals a habit. In the present simple, “she” takes a verb ending in -s.
1|“Early” belgilangan vaqtdan oldin, “late” esa undan keyin degani.|“Early” means before the expected time. “Late” means after it.
2|“Goes home at five” Alining ish kuni tugashini bildiradi. Oltida akasi yoki ukasi ishini tugatadi.|“Goes home at five” is about Ali. Six is when his brother finishes.
3|7:45 dagi poyezd bekor qilingan. 8:05 da platformada bo‘lish kerak. Poyezd o‘n daqiqadan keyin jo‘naydi.|The 7:45 train is cancelled. Passengers need to be on the platform at 8:05, ten minutes before departure.
4|“Could I have …, please?” buyurtmani muloyim so‘rash uchun ishlatiladi.|“Could I have …, please?” is a polite way to place an order.
5|“Last Saturday” tugagan vaqtni bildiradi. Shu sababli fe’l Past Simple shaklida keladi.|“Last Saturday” places the visit in a finished period. Use the past simple.
6|To‘lovdan keyin “receipt” beriladi. “Bill” esa qancha to‘lash kerakligini bildiradi.|A receipt confirms payment. A bill tells you how much you owe.
7|“Because”dan keyin sabab aytilgan. Budilnik jiringlamagani uchun Anna kech qolgan.|The clause after “because” gives the cause. Her alarm failed to ring, so she was late.
8|Odatdagi vaqt 10:00. “Half an hour later” unga 30 daqiqa qo‘shadi.|The usual start is ten. “Half an hour later” adds thirty minutes.
9|“Could we move …?” o‘zgarishni muloyim so‘raydi va yangi kunni aniq taklif qiladi.|“Could we move …?” makes a polite request and offers a specific alternative date.
10|Hozirgi vaziyat boshqacha bo‘lishini istaganda “wish”dan keyin Past Simple ishlatiladi.|A wish about a different present situation uses a past form after “wish”.
11|“Reliable” va’dasini bajaradigan, ishonish mumkin bo‘lgan kishini ta’riflaydi.|A reliable person can be trusted to keep a promise.
12|“But” muammoga ishora qiladi. Oxirgi avtobus kechki smena tugashidan avval jo‘naydi.|“But” introduces the concern. The last bus leaves before many evening shifts end.
13|Qatnashchilar yetarli, spiker sog‘lom. “Sound system stopped working” texnik nosozlikni bildiradi.|Attendance and the speaker were fine. “The sound system stopped working” identifies a technical failure.
14|Avval suhbatdoshning fikri e’tirof etiladi. Keyin boshqa variant savol orqali taklif qilinadi.|The speaker acknowledges a colleague’s view before inviting the group to consider an alternative.
15|“Hardly” gap boshida kelsa, yordamchi fe’l egadan oldinga chiqadi. Birinchi hodisa Past Perfect’da.|With initial “Hardly”, the auxiliary comes before the subject. The earlier event takes the past perfect.
16|Bu o‘tmishda amalga oshmagan shart. “If + had left” natijasi “would have + caught” bilan ifodalanadi.|This is a past counterfactual. Pair “if + had left” with “would have + past participle”.
17|“Mitigate” xavfning mumkin bo‘lgan salbiy ta’sirini kamaytirishni anglatadi.|To mitigate a risk is to make its possible consequences less severe.
18|“Deep concern” kuchli tashvishni bildiradi. Uning sababi “about”dan keyin aytiladi.|“Deep concern” is a common pairing. “About” introduces the issue that causes concern.
19|Muallif masofaviy ishning foydasini tan oladi. “Yet”dan keyin ayrim vazifalarda yuzma-yuz ish afzal ekanini aytadi.|The author sees benefits, then uses “yet” to acknowledge limits for mentoring and design.
20|Natija bitta shaharga tegishli. Boshqa joylarda qayta ishlash imkoniyatlari farq qilgani uchun yana sinash kerak.|The pilot took place in one city. Different local facilities limit how far its result can be generalised.
23|“Might have + V3” o‘tmishdagi voqea haqida ehtimolni bildiradi. So‘zlovchi bunga to‘liq amin emas.|“Might have + past participle” presents a possible explanation for a past event while leaving room for doubt.
24|“Although” yuqori xarajatni tan oladi. “May” uzoq muddatli foyda haqidagi xulosani ehtiyotkor ifodalaydi.|“Although” concedes the cost. “May” avoids overstating the benefit.
25|“Rarely” gap boshida kelsa, inversiya bo‘ladi. Present Simple’da “we”dan oldin “do” qo‘yiladi.|Initial “Rarely” triggers inversion. In the present simple, “do” comes before “we”.
26|“Had the findings been replicated” iborasi “If the findings had been replicated”ga teng. Natija ham o‘tmishga tegishli.|The inverted clause means “If the findings had been replicated”. Its unreal past result needs “would have been”.
27|“Equivocal” dalillarni bir necha xil talqin qilish mumkinligini bildiradi.|Equivocal evidence allows more than one plausible interpretation.
28|“Inadvertently” biror ish bilmasdan yoki bexosdan qilinganini bildiradi.|Something done inadvertently happens by accident, without a deliberate intention.
29|“Undeniably” bilan qisqa muddatli foyda tan olinadi. “Nevertheless” bilan bu xulosaning chegarasi ko‘rsatiladi.|“Undeniably” grants the short-term benefit. “Nevertheless” restricts what can be inferred from it.
30|Tajriba bo‘yicha ajratilgan ikki guruh keskin farq qiladi. Umumiy o‘rtacha qiymat bu farqni yashiradi.|Splitting the data by prior experience reveals two contrasting paths hidden in the average.
33|“Suggest” dalil kuchini ehtiyotkor ifodalaydi. Bog‘liqlikning o‘zi sababni isbotlamaydi.|“Suggest” qualifies the strength of the evidence. An association alone cannot establish causation.
34|“Consequently” oldingi fikr sabab bo‘lgan natijani kiritadi. O‘zbekchada “natijada” degani.|“Consequently” introduces a result of what came before. Try substituting “as a result”.
35|“No sooner … than” bilan birinchi hodisa Past Perfect’da keladi. “Had” egadan avval yoziladi.|“No sooner … than” places the earlier event in the past perfect with “had” before the subject.
36|“Were it not for” hozirgi faraziy shartni bildiradi. Natija “would” va fe’lning asosiy shakli bilan beriladi.|“Were it not for” introduces a hypothetical present condition. Its result takes “would” plus the base form.
37|“Perspicacious” yashirin jihatlarni tez ilg‘aydigan, ziyrak kishini ta’riflaydi.|A perspicacious person notices subtle details and understands what they imply.
38|“Obfuscate” fikrni chalkashtirib, tushunishni qiyinlashtirish degani.|To obfuscate an argument is to obscure its meaning or make it harder to follow.
39|Xodimlar ko‘proq ish yopish uchun oson ishlarni tanlashdi. Baholash mezoni ularning ish uslubini o‘zgartirdi.|Counting completed cases led staff to favour easy cases. The measure changed the behaviour it was supposed to capture.
40|Adolatni oshirish uchun kiritilgan qat’iy mezon qimmat tayyorgarlikka qurbi yetganlarga ustunlik berdi.|The reform aimed at fairness ended up favouring those who could pay for additional coaching.
43|“Has merit” ijobiy baho beradi. “Though” dalillar asosini yana tekshirish kerakligiga ishora qiladi.|“Has merit” recognises the idea’s value. “Though” introduces a reservation about its assumptions.
44|“Until the full system was ready” vaqtinchalik yechim kerakligini bildiradi. “Stopgap” aynan shu ma’noda.|“Until the full system was ready” signals a temporary solution. That is the role of a stopgap.`.split('\n')){
 const [n,uz,en]=line.split('|')
 explainByPrompt.set(Q[+n].q,[uz,en])
}
function showReason(){
 const pane=modal.querySelector('.exam-layout'),toggle=modal.querySelector('[data-cmd="why"]')
 const reason=pane.querySelector('.reason'),show=reason.hidden
 reason.hidden=!show
 pane.querySelector('.choices').hidden=show
 toggle.setAttribute('aria-expanded',String(show))
 toggle.textContent=show?t('Variantlar','Options'):t('Izoh','Why?')
 fitTest()
}

// Prefer local recordings. No installed voice or network is required.
function recording(text){
 const idx=[...Q.filter(q=>q.s==='l'&&!q.x.startsWith('/api/')).map(q=>q.x),clips[3],clips[2]].indexOf(text);
 if(idx<0||!art.audio[idx])return americanUtterance(text);
 return fromMP3(art.audio[idx])
}
function fromMP3(src){
 const player=new Audio(src);
 player.onplaying=()=>{player.onplaying=null;player.onstart?.()};
 player.onended=()=>player.onend?.();
 return player
}
function haltVoice(v){
 v.onend=v.onstart=v.onerror=null;
 if(v instanceof Audio){v.onplay=v.onpause=v.onplaying=v.onended=null;v.pause()}
 else window.speechSynthesis?.cancel();
}
function playVoice(v){
 if(v instanceof Audio)v.play().catch(()=>v.onerror?.());else window.speechSynthesis.speak(v)
}
let filling=false;
let speaking=null,listenTimer,resetting=false;
function launch(){
 filling=false;
 selectSet();S.i=0;S.a=Array(17).fill(null);S.m=1;S.res=null;S.pc={};draftExpiry=Date.now()+1800000;
 savePublicDraft()
}
function titleFocus(){
 const e=$('#dialogTitle');e.tabIndex=-1;e.focus({preventScroll:true});modal.scrollTop=0;fitTest()
}
function stopSpeech(){
 if(speaking){const old=speaking;speaking=null;haltVoice(old)}
 clearTimeout(listenTimer)
}
let reviewIndex=-1;
function listen(){
 const note=$('#audioInfo'),slot=reviewIndex<0?S.i:reviewIndex,clip=S.qs[slot],trigger=$('[data-cmd="listen"]');if(!note||speaking||(reviewIndex<0&&(S.pc[slot]||0)>=3))return;
 const current=recording(clip.x);
 function fail(){stopSpeech();note.textContent=t('Audio ochilmadi. Quyidagi matnni o‘qing.','Audio unavailable. Read the transcript below.');trigger.disabled=false;$('#script').open=true}
 if(!current){fail();return}
 speaking=current;trigger.disabled=true;
 current.onstart=()=>{
 if(current!==speaking)return;
 clearTimeout(listenTimer);if(reviewIndex>=0)return;S.pc[slot]=(S.pc[slot]||0)+1;savePublicDraft();note.textContent=t('Urinish','Plays')+' · '+S.pc[slot]+' / 3'
 };
 current.onend=()=>{if(speaking!==current)return;clearTimeout(listenTimer);speaking=null;trigger.disabled=reviewIndex<0&&S.pc[slot]>=3};
 current.onerror=()=>{if(speaking===current)fail()};
 if(!(current instanceof Audio))listenTimer=setTimeout(()=>{if(current===speaking)fail()},4100);
 playVoice(current)
}
// Keep the title, counter, close button and next action outside the
// reading area. Tighten spacing only for prompts that actually need it.
let pendingFit;
function fitTest(){
 cancelAnimationFrame(pendingFit);
 pendingFit=requestAnimationFrame(fitTestNow)
}
function fitTestNow(){
  if(openPanel!=='test'||!modal.open)return;
  const pane=modal.querySelector('.testBody');
  if(!pane)return;
  pane.scrollTop=0;
  for(const density of ['regular','compact','tight']){
    modal.dataset.density=density;
    if(pane.scrollHeight<=pane.clientHeight+1)break;
  }

}
onPage(window,'resize',fitTest);
document.fonts.ready.then(fitTest);
function answerText(text){
 return `<span class="choiceText">${text}</span>`
}
function question(){
 stopSpeech();
 const body=$('.inside');
 modal.dataset.density='regular';
 const review=reviewIndex>=0;
 modal.classList.toggle('score-view',S.m===2&&!review);
 modal.classList.toggle('review',review);
 modal.classList.toggle('confirm-view',resetting);
 if(S.m===2&&!review){body.innerHTML=outcome();return}
 const at=review?reviewIndex:S.i,q=S.qs[at],choice=S.a[at],heard=review?0:S.pc[at]||0;
 const chosen=(item,n)=>review?
    `<div class="reviewPick ${item.ok?'right':choice===n?'wrong':''}">
    <b>${'ABCD'[n]}</b><span>${item.t}</span>${item.ok||choice===n?i(item.ok?'tick':'x'):''}
    <span class="sr">${item.ok?'Correct answer':''}${choice===n?' Your answer':''}</span></div>`:
    `<button data-cmd="select:${n}" aria-pressed="${choice===n}"><b>${'ABCD'[n]}</b>${answerText(item.t)}${i('tick')}</button>`;
 const verdict=choice<0?t('O‘tkazildi','Skipped'):q.o[choice]?.ok?t('To‘g‘ri','Correct'):t('Xato','Incorrect');
 body.innerHTML=`<div class="testTop"><span>${SK[q.s]}</span> · ${review?`<span class="verdict">${verdict}</span><button data-cmd="why" aria-expanded="false" aria-controls="reason" class="reviewLink">${t('Izoh','Why?')}</button>`:LV[q.l]}<strong>${at+1} / 17</strong></div>
 <div class="stages">${S.a.map((a,k)=>`<b class="${k===at?'now':review?(a===-1?'':S.qs[k].o[a]?.ok?'passed':'missed'):a===null?'':'done'}"></b>`).join('')}</div>
 <div class="testBody exam-layout"><section class="prompt">
 <h2 id="dialogTitle" lang="en">${q.q}</h2>
 ${q.s==='r'?`<blockquote lang="en">${q.x}</blockquote>`:''}
 ${q.s==='l'?`<div class="clip"><button class="simple-btn" data-cmd="listen" ${heard>=3?'disabled':''}>${i('volume')}${t('Tinglash','Listen')}</button><span id="audioInfo" aria-live="polite">${review?'':t('Urinish','Plays')+' · '+heard+' / 3'}</span></div><details id="script"><summary>${t('Audio matni','Transcript')}</summary><p lang="en">${q.x}</p></details>`:''}
 </section>
 <div class="choices" lang="en">${q.o.map(chosen).join('')}</div>
 ${review?`<section hidden id="reason" class="reason"><b lang="en">${q.o.find(o=>o.ok).t}</b><p>${t(...explainByPrompt.get(q.q))}</p></section>`:''}
 </div>
 ${review?`<div class="testFoot"><button data-cmd="revBack" ${at===0?'disabled':''}>${i('less')}${t('Ortga','Back')}</button>${button('revClose',t('Natija','Results'))}<button class="simple-btn" data-cmd="revNext">${at===16?t('Yakunlash','Finish'):t('Keyingi','Next')}${i('arrow')}</button></div>`:`<div class="testFoot"><button data-cmd="backQ" ${S.i?'':'disabled'}>${i('less')}${t('Ortga','Back')}</button>${button('skip',t('Bilmayman','Not sure'))}<button class="simple-btn" data-cmd="nextQ" ${choice===null?'disabled':''}>${(filling?S.a.some((v,j)=>j!==S.i&&v===null):S.i<16)?t('Keyingi','Next'):t('Natijam','Result')}${i('arrow')}</button></div>
 ${draftUnavailable?`<small>${t('Sahifa yopilsa, urinish saqlanmaydi.','Answers will be lost if you close this page.')}</small>`:''}`}`
 const transcript=$('#script');
 if(transcript)transcript.ontoggle=fitTest;
}
function outcome(){
 const r=S.res=score(),level=LV[r.idx];
 if(resetting)return `<h2 id="dialogTitle">${t('Yangidan boshlaysizmi?','Start again?')}</h2><p>${t('Bu oynadagi avvalgi natija o‘chadi.','This will clear your current result.')}</p><div class="actions">${button('retain',t('Bekor qilish','Cancel'))}${prism('restart',t('Yangidan boshlash','Start again'),'refresh','mini')}</div>`;
 return `<div class="testTop">${t('Natijangiz','Your result')}${hasEstimate()?button('review',t('Javoblar','Review'),'reviewLink'):''}<strong>${r.total} / 17</strong></div>
 <div class="testBody result-grid"><section class="result-data"><h2 id="dialogTitle">${hasEstimate()?level+' · '+NM[r.idx]:t('Test tugallanmagan','Incomplete test')}</h2><p class="estimate">${hasEstimate()?t('Mashq uchun taxminiy daraja · 5 yo‘nalish','Practice estimate · 5 skills'):t((17-attempts())+' ta savol javobsiz', (17-attempts())+' unanswered')}</p>
 <div class="breakdown">${ORD.map(k=>`<div class="line"><span>${SK[k]}</span><u><s style="width:${100*r.sk[k][0]/r.sk[k][1]}%"></s></u><strong>${r.sk[k][0]}/${r.sk[k][1]}</strong></div>`).join('')}</div>
 <button class="insight" data-cmd="recommend">${i('spark')}${!hasEstimate()?t('Javoblarni ko‘rish','See breakdown'):r.total===17?t('Barcha javoblar to‘g‘ri. Mashq tanlang','Perfect score. Choose a skill'):t('Tavsiya etilgan mashq','Suggested practice')+' · '+SK[r.rk[0][0]]}${i('arrow')}</button>
 </section><section class="result-options"><h3>${t('Rejangizni sozlang','Set up your plan')}</h3><div class="goalbox"><label>${t('IELTS maqsadi','Target band')}<select id="bandGoal">${['5.5','6.0','6.5','7.0','7.5','8.0','8.5','9.0'].map(x=>`<option ${x===S.t?'selected':''}>${x}</option>`).join('')}</select></label>
 <label>${t('Kunlik vaqt','Daily time')}<select id="mins">${minuteOptions()}</select></label>
 <label>${t('Imtihon sanasi','Exam date')}<input type="date" id="examDate" value="${S.d}" min="${new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)}"></label></div>
 <div class="planLaunch">${!hasEstimate()?button('unanswered',t('Savollarga qaytish','Answer skipped questions')+i('arrow'),'simple-btn'):prism('toPlan',t('Rejamni ochish','Open my plan'),'arrow','mini')}</div>
 </section></div>
 <div class="testFoot outcome">${button('again',t('Qayta topshirish','Retake'))}${button('download',i('download')+t('Yuklab olish','Download score'),'textual')}<a class="textual" href="${site}/login">${t('Kirish','Sign in')}</a><a class="simple-btn" href="${site}/register">${t('Hisob yaratish','Create account')}${i('external')}</a></div>`
}
function testAction(action,v){
 if(action==='why'&&reviewIndex>=0)return showReason();
 if(action==='listen')return listen();
 if(hasEstimate()&&['review','revNext','revBack','revClose'].includes(action)){
    reviewIndex=action==='review'?0:action==='revClose'?-1:action==='revBack'?Math.max(0,reviewIndex-1):reviewIndex===16?-1:reviewIndex+1;
    question();titleFocus();return
 }
 if(reviewIndex>=0||S.m===2&&['select','backQ','skip','nextQ'].includes(action))return;
 if(action==='select'){
 if(!S.qs[S.i]?.o[+v])return;
 S.a[S.i]=Number(v);savePublicDraft();
 all('.choices button').forEach((el,k)=>el.setAttribute('aria-pressed',String(k===+v)));$('.choices').children[+v].focus({preventScroll:true});$('[data-cmd="nextQ"]').disabled=false;return
 }
 if(action==='unanswered'){
  if(S.m!==2||!S.a.includes(-1))return;
  filling=true;S.m=1;S.i=S.a.indexOf(-1);S.a=S.a.map(a=>a===-1?null:a);S.res=null;
  savePublicDraft();question();titleFocus();return
 }
 if(action==='again')resetting=true;
 else if(action==='retain')resetting=false;
 else if(action==='restart'){resetting=false;clearPublicLevelHint();publicDraft.clear();launch()}
 else if(action==='download'){
 if(!$('#examDate').reportValidity())return;
 const r=S.res,report=['Learners Area',(hasEstimate()?LV[r.idx]+' · '+NM[r.idx]:t('Test tugallanmagan','Incomplete test'))+' · '+r.total+'/17',...ORD.map(k=>SK[k]+'    '+r.sk[k].join('/')),'',t('Maqsad','Goal')+'   IELTS '+S.t,t('Kuniga','Per day')+'   '+S.mn+' min',S.d,'',t('Mashq uchun taxminiy natija','Practice estimate'),site].join('\n');
 downloadButton('download',()=>deliverText('Learners-Area-'+(hasEstimate()?LV[r.idx]:'Unfinished')+'.txt',report));return
 }
 else if(action==='backQ')S.i=Math.max(0,S.i-1);
 else if(action==='nextQ'||action==='skip'){
 if(action==='skip')S.a[S.i]=-1;if(S.a[S.i]===null)return;
 if(filling){const n=S.a.findIndex((v,j)=>j>S.i&&v===null);S.i=n<0?17:n}else S.i++;
 if(S.i===17){const missing=S.a.indexOf(null);if(missing>=0)S.i=missing;else{S.m=2;filling=false}}
 }else return;
 if(hasEstimate())recordAssessment();
 savePublicDraft();question();titleFocus()
}
modal.addEventListener('input',e=>{
 if(e.target.id==='mins')return setMinutes(e.target.value);
 if(e.target.id==='examDate'&&e.target.validity.valid)S.d=e.target.value;
 if(e.target.id==='bandGoal')S.t=e.target.value;
 if(hasEstimate())storePlan();
 savePublicDraft()
});
modal.addEventListener('close',()=>resetting=false);
async function boot(){await portrait.decode().catch(()=>{});if(signal.aborted)return;restorePublicDraft();if(hasEstimate())recordAssessment();assemble()}boot();
if('speechSynthesis'in window)window.speechSynthesis.getVoices();


}
/*!
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font)
Copyright 2015 The Roboto Mono Project Authors (https://github.com/googlefonts/robotomono)
Copyright 2019 The Sora Project Authors (https://github.com/sora-xor/sora-font)

SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007

PREAMBLE The goals of the Open Font License (OFL) are to stimulate
worldwide development of collaborative font projects, to support the font
creation efforts of academic and linguistic communities, and to provide
a free and open framework in which fonts may be shared and improved in
partnership with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves.
The fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works.  The fonts and derivatives,
however, cannot be released under any other type of license.  The
requirement for fonts to remain under this license does not apply to
any document created using the fonts or their derivatives.



DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such.
This may include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components
as distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting ? in part or in whole ?
any of the components of the Original Version, by changing formats or
by porting the Font Software to a new environment.

"Author" refers to any designer, engineer, programmer, technical writer
or other person who contributed to the Font Software.


PERMISSION & CONDITIONS

Permission is hereby granted, free of charge, to any person obtaining a
copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,in
   Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
   redistributed and/or sold with any software, provided that each copy
   contains the above copyright notice and this license. These can be
   included either as stand-alone text files, human-readable headers or
   in the appropriate machine-readable metadata fields within text or
   binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
   Name(s) unless explicit written permission is granted by the
   corresponding Copyright Holder. This restriction only applies to the
   primary font name as presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
   Software shall not be used to promote, endorse or advertise any
   Modified Version, except to acknowledge the contribution(s) of the
   Copyright Holder(s) and the Author(s) or with their explicit written
   permission.

5) The Font Software, modified or unmodified, in part or in whole, must
   be distributed entirely under this license, and must not be distributed
   under any other license. The requirement for fonts to remain under
   this license does not apply to any document created using the Font
   Software.



TERMINATION
This license becomes null and void if any of the above conditions are not met.



DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT.  IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM OTHER
DEALINGS IN THE FONT SOFTWARE.


Copyright 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.

*/
