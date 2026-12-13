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
  assert.ok(report.deferred.length > 0, 'content migrations should be reported as deferred');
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
  const { rows: [parity] } = await db.query(`SELECT
    to_regclass('public.mock_attempts_user_weekly_slot_idx') IS NOT NULL AS mock_lookup,
    to_regclass('public.mock_attempts_user_weekly_slot_uq') IS NULL AS on_demand_mocks,
    to_regclass('public.dictionary_entries_identity_idx') IS NULL AS no_redundant_dictionary_index,
    EXISTS (SELECT 1 FROM pg_proc WHERE oid='public.finance_journal_immutable_guard()'::regprocedure
      AND 'search_path=pg_catalog, public, pg_temp'=ANY(proconfig)) AS journal_function_path,
    NOT has_function_privilege('anon','public.finance_journal_immutable_guard()','EXECUTE') AS private_journal_function`);
  assert.deepEqual(parity, { mock_lookup: true, on_demand_mocks: true, no_redundant_dictionary_index: true,
    journal_function_path: true, private_journal_function: true });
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

test('all Supabase migration files are packaged and classified by their deployment path', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const directory = join(root, 'supabase/migrations');
  const manifest = JSON.parse(readFileSync(join(root, 'services/backend/tests/supabase-migration-inventory.json')));
  const filenames = readdirSync(directory).filter(name => name.endsWith('.sql')).sort();
  assert.deepEqual(Object.keys(manifest), filenames, 'Record each Supabase migration before release');
  assert.equal(new Set(filenames.map(name => name.split('_')[0])).size, filenames.length);
  const docker = readFileSync(join(root, 'services/backend/Dockerfile'), 'utf8');
  assert.match(docker, /^COPY supabase\/migrations\/ \.\/supabase\/migrations\/$/m);
  assert.match(docker, /^COPY services\/backend\/migrations\/ \.\/services\/backend\/migrations\/$/m);
  const runners = {
    part1: new Set(),
    part2: new Set(),
    'crime-examples': new Set(),
  };
  for (const [name, { sha256, release }] of Object.entries(manifest)) {
    assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/);
    assert.equal(createHash('sha256').update(readFileSync(join(directory, name))).digest('hex'), sha256, name);
    assert.ok(release === 'supabase' || Object.hasOwn(runners, release), name);
    if (release !== 'supabase') runners[release].add(name);
  }
  for (const [scope, names] of Object.entries(runners)) {
    const module = scope.replace('-','_') + '_release';
    const script = module + (scope === 'crime-examples' ? '.py' : '_plan.py');
    const source = readFileSync(join(root, 'services/backend/tools', script), 'utf8');
    const runnerNames = [...source.matchAll(/['"](\d{14}_[a-z0-9_]+\.sql)['"]/g)].map(match => match[1]);
    const version = source.match(/^VERSION = '(\d{14})'$/m);
    const name = source.match(/^NAME = '([a-z0-9_]+)'$/m);
    if (version && name) runnerNames.push(`${version[1]}_${name[1]}.sql`);
    assert.deepEqual(runnerNames, [...names], `check guarded runner order and coverage for ${scope}`);
  }
});
