import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {buildBrowser} from '../bundle_browser.mjs';

const fixture=()=>{
 const root=mkdtempSync(resolve(tmpdir(),'la-bundles-')),project=resolve(root,'source'),outDir=resolve(root,'output');
 const files={
  'js/main.js':`import routes from './routes.js';globalThis.routeNames=routes.map(r=>r.name);export const open=name=>routes.find(r=>r.name===name).load();`,
  'js/routes.js':`import shared from './shared.js';export default [{name:shared,load:()=>import('../modules/listening/entry.js')},{name:'reading',load:()=>import('../modules/reading/entry.js')}];`,
  'js/shared.js':`export default 'listening';`,
  'modules/listening/entry.js':`import routes from '../../js/routes.js';import {label} from '../campus/return.js';export const names=routes.map(r=>r.name);export const value=label;export async function preload(){const file=true?'./lesson.js':'./test.js';return import(file);}`,
  'modules/listening/lesson.js':`export const ready='lesson';`,
  'modules/listening/test.js':`export const ready='test';`,
  'modules/reading/entry.js':`import {label} from '../campus/return.js';export const value=label;export const asset=new URL('../../js/vendor/model.wasm',import.meta.url).href;`,
  'modules/campus/return.js':`import routes from '../../js/routes.js';export const label=routes.map(r=>r.name).join(',');`,
 };
 for(const [name,content] of Object.entries(files)){mkdirSync(dirname(resolve(project,name)),{recursive:true});writeFileSync(resolve(project,name),content);}
 return {root,project,outDir,files};
};

test('feature grouping preserves lazy startup, shared imports, finite imports and original resource anchors',async()=>{
 const f=fixture();try{
  const report=await buildBrowser(f);
  assert(!report.startup.some(name=>/listening|reading/.test(name)));
  for(const feature of ['listening','reading']) assert.equal(report.chunks.filter(c=>c.path.includes('/'+feature+'-')).length,1);
  assert.deepEqual(report.dynamicImports[0].candidates,['./lesson.js','./test.js']);
  assert(report.resourceAnchors.includes('/modules/reading/entry.js'));
  for(const [name,content] of Object.entries(f.files))assert.equal(readFileSync(resolve(f.project,name),'utf8'),content);
  // Execute exactly the emitted ESM graph. This catches the original routes.map
  // startup-order regression, which a successful Rollup build never detected.
  const {pathToFileURL}=await import('node:url');
  await import(pathToFileURL(resolve(f.outDir,'js/main.js')).href);
  assert.deepEqual(globalThis.routeNames,['listening','reading']);
  for(const row of report.chunks.filter(c=>/\/listening-/.test(c.path))) {
   const module=await import(pathToFileURL(resolve(f.outDir,row.path)).href);
   assert(Object.keys(module).length>0);
  }
 }finally{rmSync(f.root,{recursive:true,force:true});delete globalThis.routeNames;}
});

test('unbounded local dynamic import fails the build instead of silently escaping into raw modules',async()=>{
 const f=fixture();try{
  writeFileSync(resolve(f.project,'js/main.js'),`export const load=path=>import(path);`);
  await assert.rejects(buildBrowser(f),/Unbounded dynamic import/);
 }finally{rmSync(f.root,{recursive:true,force:true});}
});

test('article content stays on the authenticated source route and out of public chunks',async()=>{
 const f=fixture();
 try{
  const article=readFileSync(new URL('../../frontend/vanilla/modules/reading/articles.js',import.meta.url),'utf8');
  const loader=article.split('\n').find(line=>line.includes('articles-data.js'));
  assert.match(loader,/import\(new URL/);
  const write=(file,code)=>writeFileSync(resolve(f.project,'modules/reading',file),code);
  write('entry.js',"export const open=()=>import('./articles.js');");
  write('articles.js',loader+'\nexport const first=articles[0];');
  write('articles-data.js',"export const articles=['PRIVATE_ARTICLE_CANARY_01'];");
  const report=await buildBrowser(f);
  assert(!('modules/reading/articles-data.js' in report.sourceFiles));
  assert(report.resourceAnchors.includes('/modules/reading/articles.js'));
  for(const chunk of report.chunks)assert(!readFileSync(resolve(f.outDir,chunk.path),'utf8').includes('PRIVATE_ARTICLE_CANARY_01'));
  write('articles.js',"export {articles} from './articles-data.js';");
  await assert.rejects(buildBrowser(f),/Restricted article data/);
 }finally{rmSync(f.root,{recursive:true,force:true});}
});

test('grammar books stay lazy and do not pull in other levels',async()=>{
 const f=fixture();
 try{
  const dir=resolve(f.project,'modules/grammar');
  mkdirSync(dir,{recursive:true});
  writeFileSync(resolve(f.project,'modules/reading/entry.js'),"export const load=()=>import('../grammar/book.js');");
  writeFileSync(resolve(dir,'book.js'),"export const books=[()=>import('./book-content-b1.js'),()=>import('./book-content-c2.js')];");
  for(const level of ['b1','c2'])writeFileSync(resolve(dir,'book-content-'+level+'.js'),"export const level='"+level+"';");
  const report=await buildBrowser(f);
  for(const level of ['b1','c2']){
   const chunk=report.chunks.find(c=>c.modules.includes('modules/grammar/book-content-'+level+'.js'));
   assert.equal(chunk.modules.length,1);
   assert(!report.startup.includes(chunk.path));
  }
 }finally{rmSync(f.root,{recursive:true,force:true});}
});
