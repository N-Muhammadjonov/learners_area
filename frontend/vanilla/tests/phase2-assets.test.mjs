import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {dockIcon} from '../modules/shell/dock-icons.js';

test('Tutor Dock and sidebar share bounded independent transparent WebP tiles',()=>{
 const dom=new JSDOM('<main></main>');
 globalThis.document=dom.window.document;
 try{
  const keys=['dashboard','live-classes','assignments','mocks','video-lessons','listening','reading','writing','speaking','grammar','vocabulary','progress','leaderboard'];
  const hashes=new Set();
  let bytes=0;
  for(const key of keys){
   const icon=dockIcon(key),image=icon.querySelector('image'),href=image.getAttribute('href');
   assert.equal(href,`/images/dock/prism/${key}.webp`);
   assert.equal(dockIcon(key,{reference:false}).querySelector('image').getAttribute('href'),href);
   assert.equal(icon.getAttribute('data-dock-artwork'),key);
   assert.equal(icon.getAttribute('viewBox'),'0 0 192 192');
   assert.equal(Number(image.getAttribute('x')),0);
   assert.equal(Number(image.getAttribute('y')),0);
   assert.equal(Number(image.getAttribute('width')),192);
   assert.equal(Number(image.getAttribute('height')),192);
   const data=readFileSync(new URL('..'+href,import.meta.url));
   assert.equal(data.toString('ascii',0,4),'RIFF');
   assert.equal(data.toString('ascii',8,12),'WEBP');
   assert.equal(data.toString('ascii',12,16),'VP8X');
   assert.ok(data[20]&0x10,'Transparent Tutor art must retain its alpha channel');
   assert.equal(data.readUIntLE(24,3)+1,192);
   assert.equal(data.readUIntLE(27,3)+1,192);
   assert(data.byteLength<20*1024,`${key} exceeded the independent 20 KiB budget`);
   bytes+=data.byteLength;
   hashes.add(createHash('sha256').update(data).digest('hex'));
  }
  assert.equal(hashes.size,keys.length,'Each module has distinct art');
  const management=dockIcon('management');
  assert.equal(management.querySelector('image'),null,'Staff gear is vector, not a rectangular picture');
  assert.equal(management.getAttribute('viewBox'),'0 0 48 48');
  assert.equal(management.querySelectorAll('polygon').length,2);
  assert(management.hasAttribute('data-dock-reference'));
  assert.equal(dockIcon('management',{reference:false}).querySelectorAll('polygon').length,2);
  bytes+=Buffer.byteLength(management.outerHTML);
  assert(bytes<200*1024,`Dock assets exceeded the complete 200 KiB budget: ${bytes}`);
 }finally{dom.window.close();delete globalThis.document;}
});
