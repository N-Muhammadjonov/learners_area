import assert from 'node:assert/strict';
import {test} from 'node:test';
import {watchStudyTime} from '../js/study-time.js';

function fixture(t){
 const handlers=new Map(), calls=[];
 const settings={failStart:false,failHeartbeat:false};
 const url={pathname:'/app/listening/tests'};
 function listen(name,handle){handlers.set(name,handle);}
 let now=1000000;
 t.mock.method(Date,'now',()=>now);
 const globals={
  location:url,window:{addEventListener:listen},
  document:{visibilityState:'visible',hasFocus:()=>true,addEventListener:listen},
  navigator:{sendBeacon:()=>true},
  fetch:async(path,opts)=>{
   const body=JSON.parse(opts.body);
   calls.push([path,body.action,body.module,body.sequence]);
   if(body.action==='start'&&settings.failStart)return {ok:false,status:503};
   if(body.action==='heartbeat'&&settings.failHeartbeat)throw new Error('fixture offline');
   return {ok:true,json:async()=>({sessionId:'mock-study-session'})};
  },
 };
 const controller=new AbortController();
 const saved=new Map();
 for(const [key,value] of Object.entries(globals)){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 t.after(()=>{
  controller.abort();
  for(const [key,d] of saved)if(d)Object.defineProperty(globalThis,key,d);else delete globalThis[key];
 });
 watchStudyTime({signal:controller.signal,session:{user:{role:'student'}}});
 return {settings,calls,url,abort:()=>controller.abort(),advance:ms=>{now+=ms;},
  async emit(name='pointerdown'){handlers.get(name)({isTrusted:true});await new Promise(resolve=>setImmediate(resolve));}};
}

test('a failed start cannot turn each keystroke into a request, then a healthy session recovers',async t=>{
 const f=fixture(t);
 f.settings.failStart=true;
 for(let i=0;i<40;i++)await f.emit(i%2?'keydown':'input');
 assert.equal(f.calls.length,1);
 f.advance(4999);await f.emit();
 assert.equal(f.calls.length,1);
 f.advance(1);await f.emit();
 assert.equal(f.calls.length,2);
 f.settings.failStart=false;
 f.advance(9999);await f.emit();
 assert.equal(f.calls.length,2);
 f.advance(1);await f.emit();
 for(let i=0;i<20;i++)await f.emit();
 assert.deepEqual(f.calls.map(c=>c[1]),['start','start','start','heartbeat']);
 assert.ok(f.calls.every(c=>c[0]==='/api/study-time'));
});

test('offline heartbeat retries use the same session and increasing sequence, then stop on abort',async t=>{
 const f=fixture(t);
 f.settings.failHeartbeat=true;
 await f.emit();
 for(let i=0;i<20;i++)await f.emit('wheel');
 assert.equal(f.calls.length,2);
 f.settings.failHeartbeat=false;
 f.advance(5000);await f.emit();
 assert.deepEqual(f.calls.map(c=>[c[1],c[3]]),[['start',undefined],['heartbeat',1],['heartbeat',2]]);
 f.abort();f.advance(60000);await f.emit();
 assert.equal(f.calls.length,3);
});

test('changing modules after an outage starts only the new module and does not reuse a stale heartbeat',async t=>{
 const f=fixture(t);
 f.settings.failStart=true;await f.emit();
 f.settings.failStart=false;f.url.pathname='/app/reading';
 await f.emit('la:study-route');
 f.advance(5000);await f.emit();
 assert.deepEqual(f.calls.map(c=>c[2]),['listening','reading',undefined]);
});
