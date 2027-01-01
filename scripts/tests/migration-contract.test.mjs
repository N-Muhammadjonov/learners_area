/**
 * Migration contract, exercised against a real PostgreSQL engine (PGlite) - FIN-13.
 *
 * The point of the third test is the one that matters: on the upgrade path, against a
 * database with no content, 0094 still raises. The listening validation was not weakened,
 * removed or bypassed - the fresh-install path simply no longer runs a content repair against
 * a database that has no content.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyTestMigrations, migrationContract } from '../apply-test-migrations.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const FINANCE_TABLES = [
  'tuition_charges', 'tuition_contracts', 'tuition_payments', 'tuition_refunds',
  'tuition_credit_notes', 'finance_journal_entries', 'finance_journal_lines',
  'finance_audit_events', 'finance_outbox_events', 'cash_day_adjustments',
];
const ACADEMY_TABLES = [
  'academy_groups', 'academy_group_teachers', 'academy_group_memberships',
  'academy_sessions', 'academy_session_teachers', 'academy_session_reservations', 'academy_attendance',
  'academy_leads', 'academy_lead_notes', 'academy_payroll_rules', 'academy_payroll_runs',
  'academy_payroll_revenue', 'academy_payroll_events',
  'academy_directory_imports', 'academy_directory_records', 'academy_rescue_thresholds',
  'academy_rescue_cases', 'academy_rescue_actions',
];

async function tableExists(db, name) {
  const { rows } = await db.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1",
    [name]);
  return rows.length === 1;
}

test('the fresh-install path reaches the tuition finance and academy schemas', async () => {
  const db = new PGlite();
  const report = await applyTestMigrations(db, root, { mode: 'fresh' });
  assert.equal(report.mode, 'fresh');
  assert.ok(report.applied > 90, `expected the schema chain to run, applied ${report.applied}`);
  assert.deepEqual(report.deferred.map(row=>row.file),migrationContract(root).contentMigrations);
  assert.equal(report.applied+report.deferred.length,report.total);
  console.log('Fresh install deferred content',report.deferred.map(row=>row.file));
  // Deferral is reported, never silent.
  for (const entry of report.deferred) {
    assert.ok(entry.file && entry.reason, `deferred entry is not explained: ${JSON.stringify(entry)}`);
  }
  for (const table of [...FINANCE_TABLES, ...ACADEMY_TABLES]) {
    assert.ok(await tableExists(db, table), `${table} was not created on the fresh path`);
  }
  // The freeze on approved contract terms is a database trigger, not an application rule.
  const triggers = await db.query(
    "SELECT tgname FROM pg_trigger WHERE tgname='tuition_contracts_freeze_terms'");
  assert.equal(triggers.rows.length, 1, 'the frozen-terms trigger is missing');
  // And the per-currency balance guard survived too.
  const guard = await db.query(
    "SELECT tgname FROM pg_trigger WHERE tgname='finance_journal_balance_deferred'");
  assert.equal(guard.rows.length, 1, 'the journal balance guard is missing');
});

test('no finance migration is ever deferred', async () => {
  const contract = migrationContract(root);
  const deferredFinance = contract.contentMigrations.filter(name => /^11(1[5-9]|20)/.test(name));
  assert.deepEqual(deferredFinance, [], `finance migrations must always run: ${deferredFinance}`);
});

test('the upgrade path still enforces the listening content assertion', async () => {
  // This is the proof that nothing was weakened. An upgrade against a database with no
  // imported content must still fail exactly where it always did.
  const db = new PGlite();
  await assert.rejects(
    () => applyTestMigrations(db, root, { mode: 'upgrade' }),
    (error) => {
      assert.match(String(error.message), /Listening 1.20 must contain 80 transcript Parts/);
      return true;
    },
    'the content assertion no longer fires - the validation was removed, not deferred');
});

test('an unknown mode is refused rather than treated as fresh', async () => {
  const db = new PGlite();
  await assert.rejects(() => applyTestMigrations(db, root, { mode: 'whatever' }),
                       /Unknown migration mode/);
});


test('release migration inventory, original bytes and derived content contract agree before full backend tests',async()=>{
  const {readFileSync,readdirSync}=await import('node:fs');
  const {createHash}=await import('node:crypto');
  const backend=join(root,'services/backend');
  const readJson=name=>JSON.parse(readFileSync(join(backend,name),'utf8'));
  const additions=readJson('tests/migration-additions.json');
  const filenames=readdirSync(join(backend,'migrations')).filter(name=>name.endsWith('.sql')).sort();
  const bytes=new Map(filenames.map(name=>[name,readFileSync(join(backend,'migrations',name))]));
  for(const audit of ['MIGRATION_AUDIT_260.json','MIGRATION_AUDIT_265.json']){
    const original=readJson(audit).sql_sha256_by_filename;
    const expected={...original,...additions};
    for(const name of Object.keys(original)){
      assert(!Object.hasOwn(additions,name)||additions[name]===original[name],audit+': immutable original hash changed: '+name);
    }
    assert.deepEqual(Object.keys(expected).sort(),filenames,audit+': migration inventory differs');
    for(const [name,expectedHash] of Object.entries(expected)){
      assert.equal(createHash('sha256').update(bytes.get(name)).digest('hex'),expectedHash,audit+': '+name);
    }
  }
  const contract=readJson('tests/migration-contract.json');
  const tables=['listening_packages','lexical_occurrences','lexemes'];
  assert.deepEqual(contract.detectedBy.contentTables,tables);
  const ddl=/\b(CREATE|ALTER|DROP)\s+(TABLE|INDEX|TRIGGER|FUNCTION|VIEW|TYPE|SCHEMA)\b/i;
  const derived=filenames.filter(name=>{
    const sql=bytes.get(name).toString('utf8');
    return tables.some(table=>sql.includes(table))&&!ddl.test(sql);
  });
  assert.deepEqual(contract.contentMigrations,derived,'content migration classification drift');
});

test('release inventory matches the full fresh and upgrade contracts and rejects history drift',async()=>{
  const {releaseInventory,verifyHistory}=await import('../release-migrations.mjs');
  const plan=releaseInventory(root);
  const deferred=migrationContract(root).contentMigrations;
  assert.equal(deferred.length,23);
  assert.deepEqual(plan.backend.filter(row=>row.content).map(row=>row.name),deferred);
  assert.equal(plan.backend.length,144);
  assert.equal(plan.platform.length,7);
  assert.equal(plan.academy.length,6);
  assert.deepEqual(plan.legacy.unjournaled,['0086_study_plan_30_sequence.sql','0087_study_plan_duration.sql']);
  const prefix=plan.backend.slice(0,3);
  assert.equal(verifyHistory(plan.backend,prefix),3);
  assert.throws(()=>verifyHistory(plan.backend,[prefix[1]]),/history/);
  assert.throws(()=>verifyHistory(plan.backend,[{...prefix[0],sha256:'mismatch'}]),/history/);
  assert.throws(()=>verifyHistory(plan.backend,[]),/history/);
});

test('retired Drizzle commands refuse writes before reading database settings',async()=>{
  const {spawnSync}=await import('node:child_process');
  const {readFileSync}=await import('node:fs');
  const {scripts}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
  for(const command of ['db:migrate','db:push']){
    assert.equal(scripts[command],'node scripts/release-migrations.mjs --legacy');
  }
  for(const args of [['scripts/release-migrations.mjs','--legacy'],['scripts/migrate-production.mjs','--apply','--yes']]){
    const result=spawnSync(process.execPath,args,{cwd:root,env:{},encoding:'utf8'});
    assert.equal(result.status,1);
    assert.match(result.stderr,/retired.*db:check/i);
  }
});
