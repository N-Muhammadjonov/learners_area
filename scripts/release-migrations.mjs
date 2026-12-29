/** Read-only release inventory. No database client, environment file or write path. */
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {migrationContract} from './apply-test-migrations.mjs';

const script=fileURLToPath(import.meta.url);
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

export function verifyHistory(expected,recorded){
  if(!Array.isArray(recorded)||!recorded.length||recorded.some((row,i)=>
    !row||!expected[i]||row.name!==expected[i].name||row.sha256!==expected[i].sha256)){
    throw Error('Migration history is missing, out of order or differs from reviewed bytes');
  }
  return recorded.length;
}

export function releaseInventory(root){
  const backendDir=join(root,'services/backend');
  const content=new Set(migrationContract(root).contentMigrations);
  const dir=join(backendDir,'migrations');
  const backend=readdirSync(dir).filter(name=>name.endsWith('.sql')).sort().map(name=>({
    name,sha256:hash(join(dir,name)),content:content.has(name)
  }));
  const additions=read(join(backendDir,'tests/migration-additions.json'));
  for(const audit of ['MIGRATION_AUDIT_260.json','MIGRATION_AUDIT_265.json']){
    const original=read(join(backendDir,audit)).sql_sha256_by_filename;
    const reviewed={...additions,...original};
    if(Object.keys(reviewed).length!==backend.length ||
       backend.some(({name,sha256})=>reviewed[name]!==sha256))throw Error('Backend migration inventory drift');
  }
  if(backend.filter(row=>row.content).length!==content.size)throw Error('Unknown content migration');
  const seen=new Set();
  function platformFiles(list){
    return read(join(backendDir,'tests',list)).map(name=>{
      if(!/^supabase\/migrations\/[a-z0-9_]+\.sql$/.test(name)||seen.has(name))throw Error('Invalid platform migration manifest');
      seen.add(name);
      return {name,sha256:hash(join(root,name))};
    });
  }
  const platform=platformFiles('platform-migrations.json');
  const academy=platformFiles('academy-platform-migrations.json');
  const reviewed=read(join(backendDir,'tests/platform-migration-hashes.json'));
  const all=[...platform,...academy];
  if(verifyHistory(all,reviewed)!==all.length)throw Error('Incomplete platform history');
  const legacyDir=join(root,'drizzle');
  const journal=read(join(legacyDir,'meta/_journal.json')).entries;
  const files=readdirSync(legacyDir).filter(name=>name.endsWith('.sql')).sort();
  const tags=new Set(journal.map(entry=>entry.tag+'.sql'));
  if(tags.size!==journal.length||journal.some((entry,i)=>entry.idx!==i||!files.includes(entry.tag+'.sql'))){
    throw Error('Malformed legacy migration journal');
  }
  const legacy={retired:true,entries:journal.length,files:files.length,unjournaled:files.filter(name=>!tags.has(name))};
  return {backend,platform,academy,legacy};
}

if(process.argv[1]&&resolve(process.argv[1])===script){
  const args=process.argv.slice(2);
  if(args.includes('--legacy')){
    console.error('Drizzle writes are retired. Run npm run db:check and follow the README release procedure.');
    process.exitCode=1;
  }else{
    const plan=releaseInventory(resolve(dirname(script),'..'));
    const deferred=plan.backend.filter(row=>row.content).map(row=>row.name);
    const report={backend:plan.backend.length,freshSchema:plan.backend.length-deferred.length,
      deferred,platform:plan.platform.length,academy:plan.academy.length,legacy:plan.legacy};
    if(args.length===2&&args[0]==='--history'){
      report.verifiedBackendPrefix=verifyHistory(plan.backend,read(args[1]));
    }else if(args.length)throw Error('Expected --history <reviewed-backend-history.json>');
    console.log(JSON.stringify(report,null,2));
  }
}
