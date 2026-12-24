/**
 * Offline export only. Use Node 22+, esbuild 0.25.11, sharp 0.34.5,
 * playwright-core 1.51.1, Chromium, FFmpeg 7 with libaom and three 0.188.0.
 * Run node render-snowball.mjs <unpacked interactive-threejs-character-animation-2> <output>
 * The original geometry and baked occlusion stay outside the browser bundle.
 */
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [source, output] = process.argv.slice(2);
if (!source || !output) throw Error('Expected the extracted character project and output directory');
const result = await build({
  nodePaths: [path.resolve('node_modules')],
  bundle: true, loader: {'.bin':'dataurl'}, write: false,
  stdin: { resolveDir: path.resolve(source, 'src/scene'), contents: `
    import {Group,PerspectiveCamera,Scene,WebGLRenderer} from 'three';
    import {ambient} from './ambient';
    import {animateCharacter,character} from './choreography';
    import {characterFinish} from './finish';

    const camera=new PerspectiveCamera(2*Math.atan(440/4200)*180/Math.PI,1,180,9400);
    camera.position.set(0,400+4200*Math.sin(.064),4200*Math.cos(.064));
    camera.lookAt(0,400,0);
    const renderer=new WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(1280,1280);
    const scene=new Scene(),actor=new Group();
    scene.add(actor);
    const finish=characterFinish(),model=character(actor,finish);
    if(!ambient(actor))throw Error("Unexpected ambient geometry");
    const animation=animateCharacter(model,finish);
    let tick=0;
    window.draw=frame=>{
      // Advance the actual rig at 120 Hz. Start after the first pair of catches.
      const end=1060+frame*5;
      while(tick<=end)animation.frame(tick++/120);
      renderer.render(scene,camera);
      return renderer.domElement.toDataURL().split(',')[1];
    };
  `},
});

// 12 fps for the wave and both throws, 4 fps while resting. Keep the original timing.
const length = 176;
const ids = Array.from({length}, (_, i) => i).filter(i =>
  i % 2 === 0 && (i <= 38 || (i >= 56 && i <= 96) || i >= 128 || i % 6 === 0));
const ms = frame => Math.round(frame * 1000 / 24);
const delay = ids.map((frame, i) => ms(ids[i+1] ?? length) - ms(frame));
const frames = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const temp = await mkdtemp(path.join(tmpdir(),'riwi-hd-'));
let poster, hd;
try {
  const page = await browser.newPage();
  await page.addScriptTag({content:result.outputFiles[0].text});
  for (let frame=0; frame<length; frame+=2) {
    const png = Buffer.from(await page.evaluate(n => window.draw(n),frame),'base64');
    poster ??= png;
    const name = String(frame/2).padStart(3,'0')+'.png';
    await sharp(png).resize(1080).png({compressionLevel:1}).toFile(path.join(temp,name));
    if (!ids.includes(frame)) continue;
    const pixels = await sharp(png).resize(640).ensureAlpha().raw().toBuffer();
    // Quantize just the edge coverage. Invisible RGB otherwise wastes delta frames.
    for (let i=3; i<pixels.length; i+=4) {
      pixels[i] = Math.round(pixels[i]/17)*17;
      if (!pixels[i]) pixels.fill(0,i-3,i);
    }
    frames.push(pixels);
  }
  // AVIF keeps 12 fps for the whole loop and encodes a separate alpha plane.
  execFileSync('ffmpeg', [
    '-v','error','-framerate','12','-i','%03d.png',
    '-filter_complex','[0:v]split=2[main][matte];[main]format=yuv420p[color];[matte]alphaextract,format=gray[alpha]',
    '-map','[color]','-map','[alpha]','-c:v','libaom-av1','-cpu-used','5',
    '-row-mt','1','-threads','3','-crf:v:0','33','-crf:v:1','36',
    '-b:v','0','-g','90','-loop','0','idle-motion.avif',
  ], {cwd:temp});
  hd = await readFile(path.join(temp,'idle-motion.avif'));
} finally {
  await browser.close();
  await rm(temp,{recursive:true,force:true});
}

const raw = {width:640, height:640*frames.length, channels:4, pageHeight:640};
const loop = await sharp(Buffer.concat(frames),{raw}).webp({quality:46,effort:5,delay,loop:0}).toBuffer();
const idle = await sharp(poster).resize(640).webp({quality:94,effort:6}).toBuffer();
const companion = await sharp(poster).resize(1000).webp({quality:91,effort:6}).toBuffer();
if (hd.length>=loop.length || loop.length>1_000_000 || Math.max(idle.length,companion.length)>100_000) {
  throw Error('Recheck encoder settings against the RIWI asset budgets');
}
await mkdir(output,{recursive:true});
for (const [name,data] of Object.entries({'idle-motion.avif':hd,'idle-motion.webp':loop,'idle.webp':idle,'companion.webp':companion})) {
  await writeFile(path.join(output,name),data);
}
