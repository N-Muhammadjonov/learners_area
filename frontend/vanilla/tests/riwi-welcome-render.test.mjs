import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderWelcomeSurface} from '../modules/riwi/welcome.js';

function fakeDecoder(sample){
 const previous=globalThis.document;
 let writes=0,paint;
 const pixels={data:new Uint8ClampedArray([236,0,201,255, 14,25,40,255, 230,241,255,255])};
 const ctx={
  drawImage(){},
  getImageData(_x,_y,width){return width===1?{data:Uint8ClampedArray.from(sample)}:pixels;},
  putImageData(data){writes++;paint=data.data.slice();}
 };
 const canvas={width:0,height:0,className:'',getContext:()=>ctx};
 const layer={isConnected:true,children:[],append(el){this.children.push(el);}};
 const video={className:'riwi-throw',videoWidth:1200,videoHeight:1200,ended:false,requestVideoFrameCallback(){}};
 globalThis.document={createElement:()=>canvas};
 return {video,canvas,layer,colors:()=>paint,writes:()=>writes,dispose(){globalThis.document=previous;}};
}
test('native alpha playback uses the video directly without a canvas or resizing',()=>{
 const f=fakeDecoder([0,0,0,0]);try{
  assert.equal(renderWelcomeSurface(f.video,f.layer),f.video);
  assert.equal(f.layer.children.length,0);assert.equal(f.writes(),0);
 }finally{f.dispose();}
});
test('an alpha-dropping decoder uses full native 1200×1200 output and preserves clothes and snow',()=>{
 const f=fakeDecoder([236,0,201,255]);try{
  assert.equal(renderWelcomeSurface(f.video,f.layer),f.canvas);
  assert.equal(f.canvas.width,1200);assert.equal(f.canvas.height,1200);
  assert.deepEqual([...f.colors()],[236,0,201,0,14,25,40,255,230,241,255,255]);
 }finally{f.dispose();}
});
test('unexpected opaque background uses a safe poster fallback rather than removing dark clothes',()=>{
 const f=fakeDecoder([6,12,24,255]);try{
  assert.equal(renderWelcomeSurface(f.video,f.layer),null);
  assert.equal(f.layer.children.length,0);
 }finally{f.dispose();}
});
