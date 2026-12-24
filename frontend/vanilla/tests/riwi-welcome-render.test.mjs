import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {snowWelcome,welcomeSources} from '../modules/riwi/welcome.js';

class Element extends EventTarget{
 constructor(tag){super();this.tagName=tag;this.children=[];this.dataset={};this.attrs=new Map();this.classList={add:()=>{}};this.currentTime=0;this.duration=1.484;this.playCount=0;this.pauseCount=0;}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
 setAttribute(k,v){this.attrs.set(k,v);}
 removeAttribute(k){this.attrs.delete(k);if(k==='src')this.src='';}
 hasAttribute(k){return this.attrs.has(k);}
 canPlayType(type){return type.includes('vp9')===this.vp9?'probably':'';}
 play(){this.playCount++;return Promise.resolve();}
 pause(){this.pauseCount++;}
 load(){}
}
function fixture(vp9=true){
 const old={document:globalThis.document,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight};
 const doc=new EventTarget(),body=new Element('body');
 doc.hidden=false;doc.body=body;doc.createElement=tag=>{const el=new Element(tag);el.vp9=vp9;return el;};
 globalThis.document=doc;globalThis.innerWidth=1440;globalThis.innerHeight=900;
 const scope=new AbortController();
 let ended=0,bursts=0;
 snowWelcome(scope.signal,()=>bursts++,()=>ended++);
 const layer=body.children[0],video=layer.children[0];
 return {doc,body,scope,layer,video,ended:()=>ended,bursts:()=>bursts,cleanup(){scope.abort();Object.assign(globalThis,old);}};
}
const emit=(el,type)=>el.dispatchEvent(new Event(type));
test('approved video is the original exact asset; fallback preserves its size and poster',async()=>{
 const base=new URL('../images/riwi/',import.meta.url),clip=await readFile(new URL('welcome.webm',base));
 assert.equal(createHash('sha256').update(clip).digest('hex'),'151c30d405f38e9a6dd148fd4d156a435bae4540c728f2d82099f22bdab766a1');
 assert.equal(clip.byteLength,891709);
 assert((await stat(new URL('welcome.mp4',base))).size<=1000000);
 const mp4=await readFile(new URL('welcome.mp4',base));assert.equal(mp4.toString('ascii',4,8),'ftyp');
 const poster=await readFile(new URL('welcome-poster.webp',base));assert.equal(poster.toString('ascii',8,12),'WEBP');
 assert(poster.length<100000);
 assert(poster[20]&0x10,'The poster must preserve alpha over the landscape');
 const background=await readFile(new URL('winter.webp',base));
 assert.equal(background.toString('ascii',8,12),'WEBP');
 assert(background.length<200000);
});
test('Full HD takes priority when both codecs are available on desktop',async()=>{
 const src=welcomeSources({canPlayType:()=>'probably'});
 assert.deepEqual(src,['/images/riwi/welcome.mp4','/images/riwi/welcome.webm']);
 const clip=await readFile(new URL('../images/riwi/welcome.mp4',import.meta.url));
 const avc=clip.indexOf('avc1',clip.indexOf('stsd'));
 assert(avc>0);
 assert.equal(clip.readUInt16BE(avc+28),1920);
 assert.equal(clip.readUInt16BE(avc+30),1080);
});
test('original plays natively; a resize and pointerdown cannot dismiss it early',()=>{
 const f=fixture();try{
  assert.equal(f.video.src,'/images/riwi/welcome.webm');assert.equal(f.video.poster,'/images/riwi/welcome-poster.webp');
  assert.equal(f.video.playsInline,true);emit(f.video,'playing');
  globalThis.innerWidth=680;globalThis.innerHeight=440;emit(f.doc,'pointerdown');emit(f.doc,'resize');
  assert.equal(f.ended(),0);assert.equal(f.layer.dataset.video,'playing');
  emit(f.video,'ended');assert.equal(f.layer.dataset.video,'ended');assert(f.layer.hasAttribute('data-burst'));assert.equal(f.bursts(),1);
  f.scope.abort();assert.equal(f.ended(),1);
 }finally{f.cleanup();}
});
test('unsupported VP9 or decoder failure uses the same frames in H264 instead of a different character',()=>{
 const f=fixture();try{
  assert.deepEqual(welcomeSources({canPlayType:()=>''}),['/images/riwi/welcome.mp4','/images/riwi/welcome.webm']);
  emit(f.video,'error');assert.equal(f.video.src,'/images/riwi/welcome.mp4');
  emit(f.video,'playing');assert.equal(f.layer.dataset.video,'playing');
  emit(f.video,'error');assert.equal(f.layer.dataset.video,'fallback');assert.equal(f.layer.children[0].src,'/images/riwi/welcome-poster.webp');
 }finally{f.cleanup();}
});
test('VP9 decoders which drop alpha use the precomposited winter clip',()=>{
 const f=fixture();try{
  f.doc.createElement=()=>({getContext:()=>({drawImage(){},getImageData(){return {data:[240,241,246,255]};}})});
  f.video.videoWidth=880;emit(f.video,'playing');
  assert.equal(f.video.src,'/images/riwi/welcome.mp4');
  emit(f.video,'playing');assert.equal(f.layer.dataset.video,'playing');
  emit(f.video,'ended');assert.equal(f.bursts(),1);
 }finally{f.cleanup();}
});
test('visibility pauses/resumes at the same point and never discards the entrance',()=>{
 const f=fixture(false);try{
  assert.equal(f.video.src,'/images/riwi/welcome.mp4');emit(f.video,'playing');f.video.currentTime=.5;
  f.doc.hidden=true;emit(f.doc,'visibilitychange');assert.equal(f.ended(),0);assert.equal(f.video.currentTime,.5);
  f.doc.hidden=false;emit(f.doc,'visibilitychange');assert(f.video.playCount>=2);assert.equal(f.video.currentTime,.5);
 }finally{f.cleanup();}
});
test('portrait video and poster keep the complete frame and the HD edit preserves its action area',async()=>{
 const css=await readFile(new URL('../css/riwi.css',import.meta.url),'utf8');
 const rule=css.match(/\.riwi-intro \.riwi-throw,\.riwi-intro \.riwi-entry-poster\{([^}]+)\}/)?.[1];
 assert.match(css,/\.riwi-scene\.riwi-intro\{[^}]+winter\.webp[^}]+cover/);
 assert(rule);for(const property of ['inset:0','width:100%','height:100%','object-fit:contain','transform:none','background:transparent'])assert(rule.includes(property),property);
 assert(!/\.riwi-intro \.riwi-throw\{[^}]*width:min/.test(css));
});
