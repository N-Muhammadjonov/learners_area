import {el as h} from '../../js/dom.js';
import {btn,box,icon} from './group-controls.js';

export function voiceRoom({signal,t,active,me,notify,methods,onChange}){
 const bar=box('call'),button=btn(t.call,connect,'wave','lg-call-toggle');
 let session=null;
 function stopMic(s){
  if(s.node){s.node.port.onmessage=null;s.node.disconnect();s.node=null;}
  s.source?.disconnect();s.source=null;
  s.stream?.getTracks().forEach(track=>track.stop());s.stream=null;
  if(s.ws?.readyState===1)s.ws.send('mute');
 }
 function leave(){
  const s=session;
  if(!s)return;
  const g=active();
  if(g&&s.people){
   const left=s.people.filter(p=>p.id!==me());
   g.voice=left.some(p=>g.members.some(m=>m.id===p.id&&admin(m)))?left:[];
  }
  session=null;stopMic(s);s.ws?.close();
  if(!signal.aborted)onChange();
  void s.audio.close().catch(()=>{});
  if(active())render();
 }
 signal.addEventListener('abort',leave,{once:true});
 window.addEventListener('pagehide',leave);
 signal.addEventListener('abort',()=>window.removeEventListener('pagehide',leave),{once:true});
 async function microphone(){
  const s=session;if(!s||s.busy||!s.ready)return;
  if(s.stream){stopMic(s);render();return;}
  s.busy=true;render();
  try{
   await s.audio.resume();
   if(!s.worklet){
    await s.audio.audioWorklet.addModule(new URL('./group-mic.js',import.meta.url).href);
    s.worklet=true;
   }
   if(session!==s)return;
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
   if(session!==s){stream.getTracks().forEach(track=>track.stop());return;}
   s.stream=stream;
   stream.getAudioTracks()[0].onended=()=>{if(session===s&&s.stream===stream){stopMic(s);render();}};
   s.node=new AudioWorkletNode(s.audio,'group-mic');
   s.node.port.onmessage=({data})=>{
    if(s.stream===stream&&s.ws.readyState===1&&s.ws.bufferedAmount<6400)s.ws.send(data);
   };
   s.source=s.audio.createMediaStreamSource(stream);
   s.source.connect(s.node);
   // The worklet emits silence. Connecting keeps the graph running in WebKit.
   s.node.connect(s.audio.destination);
   s.ws.send('speak');
  }catch{stopMic(s);if(s===session)notify(t.micError);}
  finally{s.busy=false;if(s===session)render();}
 }
 function play(s,data){
  if(data.byteLength!==1282||s.audio.state!=='running')return;
  const channel=new Uint16Array(data,0,1)[0],pcm=new Int16Array(data,2);
  const audio=s.audio,now=audio.currentTime;
  let date=s.next.get(channel)||0;
  if(date>now+.35)return;
  if(date<now)date=now+.075;
  const buffer=audio.createBuffer(1,640,16000),out=buffer.getChannelData(0);
  for(let i=0;i<640;i++)out[i]=pcm[i]/32768;
  const src=audio.createBufferSource();
  src.buffer=buffer;src.connect(s.limiter);src.start(date);
  s.next.set(channel,date+buffer.duration);
 }
 const admin=g=>g.role==='admin'||g.role==='owner';
 async function connect(){
  const g=active(),live=!!g?.voice?.length;
  if(!g||session||signal.aborted||g.restricted||(!live&&!admin(g)))return;
  let s;
  try{
   const audio=new AudioContext();
   s=session={audio,next:new Map(),limiter:audio.createDynamicsCompressor()};
   s.limiter.connect(audio.destination);onChange();render();
   await audio.resume();
   if(session!==s)return;
   const url=new URL('/api/live-groups/'+g.id+'/voice',location.origin);
   url.protocol=location.protocol==='https:'?'wss:':'ws:';
   if(!live)url.searchParams.set('start','1');
   const ws=s.ws=new WebSocket(url);ws.binaryType='arraybuffer';
   ws.onmessage=({data})=>{
    if(s!==session)return;
    if(typeof data!=='string'){play(s,data);return;}
    s.people=JSON.parse(data).people;s.ready=true;render();
   };
   ws.onclose=e=>{
    if(s!==session)return;
    s.people=null;
    if(active())active().voice=[];
    leave();notify(e.code===4409?t.occupied:s.ready?t.disconnected:t.failed);
   };
  }catch{if(!s||session===s){leave();notify(t.micError);}}
 }
 let previous='';
 function render(){
  const g=active();if(!g)return;
  if(g.restricted&&session){leave();return;}
  const people=session?.people??g.voice??[],live=people.length>0;
  const key=JSON.stringify([g.id,g.role,g.restricted,people,!!session,!!session?.stream,session?.busy]);
  if(key===previous)return;
  previous=key;
  button.hidden=!!session||!!g.restricted||!admin(g)||live;
  button.title=t.startCall;button.setAttribute('aria-label',button.title);
  bar.hidden=(!live&&!session)||!!g.restricted;
  bar.replaceChildren();
  if(bar.hidden)return;
  const list=btn(t.call,()=>methods.sheet(t.call,people.map(p=>box('line',h('span',{},p.name),icon(p.muted?'muted':'mic')))),'','lg-people');
  list.replaceChildren(icon('wave'),h('span',{},session&&!session.ready?t.loading:t.call+' · '+people.length));
  bar.append(list);
  if(!session){bar.append(btn(t.joinCall,connect,'','lg-primary lg-join-call'));return;}
  const mic=btn(session.stream?t.silence:t.speak,microphone,session.stream?'mic':'muted','lg-talk');
  mic.disabled=!session.ready||session.busy;
  bar.append(mic,btn(t.leaveCall,leave,'close','lg-danger'));
  if(admin(g))bar.append(btn(t.endCall,()=>{
   const s=session;methods.confirm(t.endCall,()=>{if(s&&s===session&&s.ws?.readyState===1)s.ws.send('end');});
  },'stop','lg-danger'));
 }
 return {bar,button,leave,render,get joined(){return !!session;}};
}
