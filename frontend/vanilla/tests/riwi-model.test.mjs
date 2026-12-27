import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {modelPanel} from '../modules/riwi/model-panel.js';
const later=()=>new Promise(r=>setTimeout(r,0));
function fixture(){
 const dom=new JSDOM('<dialog open><main></main></dialog>');
 const previous={document:globalThis.document,Node:globalThis.Node};
 globalThis.document=dom.window.document;globalThis.Node=dom.window.Node;
 const root=document.querySelector('main'),scope=new dom.window.AbortController();
 return {dom,root,scope,cleanup(){scope.abort();dom.window.close();Object.assign(globalThis,previous);}};
}
test('RIWI 3D is loaded only after explicit request and released on drawer close',async()=>{
 const f=fixture();let imports=0,disposals=0,angle=-1,loadSignal;
 try{
  const controller=modelPanel({root:f.root,signal:f.scope.signal,locale:'uz',loadRenderer:async()=>{
   imports++;return {openMascot:async(_surface,{signal})=>{loadSignal=signal;return {triangles:44678,dispose(){disposals++;},rotate(v){angle=Number(v);}}}};
  }});
  f.root.append(controller.toggle,controller.panel);
  assert.equal(imports,0);assert(controller.panel.hidden);
  controller.toggle.click();await later();
  assert.equal(imports,1);assert.equal(controller.panel.dataset.riwiModelReady,'44678');
  assert.equal(controller.toggle.getAttribute('aria-expanded'),'true');
  const slider=controller.panel.querySelector('input');slider.value='180';slider.dispatchEvent(new f.dom.window.Event('input'));assert.equal(angle,180);
  f.root.closest('dialog').dispatchEvent(new f.dom.window.Event('close'));
  assert(controller.panel.hidden);assert(loadSignal.aborted);assert.equal(disposals,1);assert(slider.disabled);
 }finally{f.cleanup();}
});
test('RIWI 3D keeps its fallback, aborts stale opening, and can retry',async()=>{
 const f=fixture();let attempts=0,resolveImport;
 try{
  const controller=modelPanel({root:f.root,signal:f.scope.signal,locale:'en',loadRenderer:()=>{
   attempts++;return attempts===1?new Promise(r=>resolveImport=r):Promise.reject(Error('unavailable'));
  }});
  f.root.append(controller.toggle,controller.panel);controller.toggle.click();controller.toggle.click();
  resolveImport({openMascot(){assert.fail('stale renderer must not start');}});await later();assert(controller.panel.hidden);
  controller.toggle.click();await later();assert.equal(attempts,2);
  assert.match(controller.panel.querySelector('[role=status]').textContent,/unavailable/);
  assert(!controller.panel.querySelector('.riwi-character').hidden);
  assert(controller.panel.querySelector('input').disabled);f.scope.abort();assert(controller.panel.hidden);
 }finally{f.cleanup();}
});
test('compact mascot stays below 1 MB and contains genuine compressed mesh and texture',async()=>{
 const url=new URL('../images/riwi/mascot.glb',import.meta.url);
 const raw=await readFile(url);
 assert.equal(raw.toString('ascii',0,4),'glTF');assert.equal(raw.readUInt32LE(4),2);
 assert.ok((await stat(url)).size<=1000000);
 const json=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
 const primitive=json.meshes[0].primitives[0];
 assert.equal(json.accessors[primitive.indices].count/3,44678);
 assert.ok(json.accessors[primitive.attributes.POSITION].count>=22337);
 assert.equal(json.textures.length,1);
 assert(json.extensionsRequired.includes('EXT_meshopt_compression'));
});

test('snow-free, real quantized model stays under 1 MB and retains the approved mesh',async()=>{
 const url=new URL('../images/riwi/mascot-idle.glb',import.meta.url);
 const raw=await readFile(url);assert.equal(raw.toString('ascii',0,4),'glTF');
 assert(raw.byteLength<1000000);const doc=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
 const mesh=doc.meshes[0].primitives[0];assert.equal(doc.accessors[mesh.indices].count/3,44678);
 assert.equal(doc.accessors[mesh.attributes.POSITION].count,34915);
 assert(doc.extensionsRequired.includes('KHR_mesh_quantization'));
 assert.equal(doc.images[0].mimeType,'image/jpeg');
});

test('articulated animation is transparent, high-density and multi-frame within its web budget',async()=>{
 const url=new URL('../images/riwi/idle-motion.webp',import.meta.url),raw=await readFile(url);
 assert.equal(raw.toString('ascii',0,4),'RIFF');assert.equal(raw.toString('ascii',8,12),'WEBP');
 assert(raw.length>10000&&raw.length<=1000000);
 assert.equal(raw[20]&0x12,0x12,'Alpha and animation flags are required');
 assert.equal(raw.readUIntLE(24,3)+1,640);assert.equal(raw.readUIntLE(27,3)+1,640);
 const delays=[];let offset=12;
 while(offset+8<=raw.length){
  const name=raw.toString('ascii',offset,offset+4),size=raw.readUInt32LE(offset+4);
  if(name==='ANIM')assert.equal(raw.readUInt16LE(offset+12),0,'The loop repeats indefinitely');
  if(name==='ANMF')delays.push(raw.readUIntLE(offset+20,3));
  offset+=8+size+(size%2);
 }
 assert.equal(delays.length,88,'WebP retains every HD pose, including the catches');
 checkTiming(delays);
});

function checkTiming(delays){
 const duration=delays.reduce((sum,ms)=>sum+ms,0);
 assert.equal(duration,4346,'The full greeting and both quick catches are synchronized');
 assert(delays.every(ms=>ms>=32&&ms<=66),'No long holds or zero-duration poses');
 assert(delays.slice(0,28).every(ms=>ms===66),'The greeting stays at 15 fps');
 // Two unbroken flights, separated by the catch and handover.
 const flights=[];
 let airborne=false;
 for(const ms of delays){
  if(ms<36){
   if(!airborne)flights.push(0);
   flights[flights.length-1]+=ms;
  }
  airborne=ms<36;
 }
 assert.equal(flights.length,2);
 assert.deepEqual(flights,[416,416]);
}

test('the 1080px companion is an alpha AVIF sequence smaller than the WebP fallback',async()=>{
 const base=new URL('../images/riwi/',import.meta.url);
 const hd=await readFile(new URL('idle-motion.avif',base));
 assert.equal(hd.toString('ascii',4,12),'ftypavis');
 assert(hd.includes('urn:mpeg:mpegB:cicp:systems:auxiliary:alpha'));
 const ispe=hd.indexOf('ispe');
 assert(ispe>0);
 assert.equal(hd.readUInt32BE(ispe+8),1080);
 assert.equal(hd.readUInt32BE(ispe+12),1080);
 assert(hd.length<(await stat(new URL('idle-motion.webp',base))).size);
 // AVIF color and alpha must change in sync through each release and catch.
 const tracks=[];
 for(let pos=hd.indexOf('stts');pos!==-1;pos=hd.indexOf('stts',pos+4)){
  const scale=hd.readUInt32BE(hd.lastIndexOf('mdhd',pos)+16);
  const samples=[];
  for(let i=0;i<hd.readUInt32BE(pos+8);i++){
   const count=hd.readUInt32BE(pos+12+i*8);
   const ticks=hd.readUInt32BE(pos+16+i*8);
   samples.push(...Array(count).fill(ticks*1000/scale));
  }
  assert.equal(samples.length,88);
  checkTiming(samples);
  tracks.push(samples);
 }
 assert.equal(tracks.length,2);
 assert.deepEqual(tracks[0],tracks[1]);
});
