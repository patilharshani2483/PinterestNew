// Sets up the real D1 database. Reads CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and D1_DATABASE_ID
// from the environment or from the gitignored backend/.env.cloudflare. Never drops or overwrites anything.
//   node scripts/remote.mjs inspect   read only: shows what is in the database
//   node scripts/remote.mjs apply     backs up, migrates, seeds, verifies
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readSeed, root, wrangler } from './lib.mjs';

const file = path.join(root, '.env.cloudflare');
if (existsSync(file)) for (const l of readFileSync(file, 'utf8').split('\n')) {
  const m = /^\s*(\w+)\s*=\s*(.*?)\s*$/.exec(l);
  if (m) process.env[m[1]] ??= m[2];
}
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, D1_DATABASE_ID: id } = process.env;
const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'D1_DATABASE_ID'].filter((k) => !process.env[k]);
if (missing.length) { console.error(`Missing in backend/.env.cloudflare: ${missing.join(', ')}`); process.exit(1); }

const base = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}`;
async function api(url, body) {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!j.success) throw new Error(`Cloudflare API ${r.status}: ${j.errors.map((e) => `${e.code} ${e.message}`).join('; ')}`);
  return j.result;
}
const query = async (sql) => (await api(`${base}/query`, { sql }))[0].results;
const tables = async () => (await query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND substr(name, 1, 3) <> '_cf' ORDER BY name")).map((t) => t.name);
async function counts() {
  const out = {};
  for (const t of await tables()) out[t] = (await query(`SELECT COUNT(*) AS n FROM "${t}"`))[0].n;
  return out;
}

const info = await api(base);
console.log(`Connected: database "${info.name}" (${info.uuid})`);
const before = await counts();
console.log('Tables and rows:', before);
if (process.argv[2] !== 'apply') process.exit(0);

// Any table of ours created by something else means a name clash: stop instead of guessing.
const ours = [...readFileSync(path.join(root, 'migrations/0001_init.sql'), 'utf8').matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]);
const applied = 'd1_migrations' in before ? (await query('SELECT name FROM d1_migrations')).map((r) => r.name) : [];
const clash = ours.filter((t) => t in before);
if (clash.length && !applied.includes('0001_init.sql')) throw new Error(`Refusing to continue: these tables already exist and are not ours: ${clash.join(', ')}`);

if (Object.keys(before).length) {
  const dir = path.join(root, '../backups');
  mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `d1-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`);
  wrangler('d1', 'export', info.name, '--remote', '--output', out);
  console.log(`Backup written to ${out}`);
} else console.log('Database is empty, nothing to back up');

// The id lives in wrangler.jsonc (it is not a secret) so Wrangler and the Worker use the same database.
const config = path.join(root, 'wrangler.jsonc');
const text = readFileSync(config, 'utf8');
const next = text.replace(/"database_name": "[^"]*"/, `"database_name": "${info.name}"`).replace(/"database_id": "[^"]*"/, `"database_id": "${id}"`);
if (next !== text) writeFileSync(config, next);
console.log(wrangler('d1', 'migrations', 'apply', info.name, '--remote'));
// Only an empty site gets samples: later runs must not bring back content the owner deleted or edited.
const fresh = (await query('SELECT (SELECT COUNT(*) FROM projects) + (SELECT COUNT(*) FROM profiles) AS n'))[0].n === 0;
if (fresh) {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/seed.mjs'), '--remote'], { stdio: 'inherit', env: { ...process.env, D1_DATABASE_NAME: info.name } });
  if (r.status) process.exit(r.status);
} else console.log('Content already present, samples not added');

const after = await counts();
console.log('After:', after);
const problems = [];
for (const t of ours) if (!(t in after)) problems.push(`table ${t} missing`);
if (fresh) for (const [t, rows] of Object.entries({ projects: readSeed('projects'), categories: readSeed('categories'), collections: readSeed('collections') })) {
  const ids = new Set((await query(`SELECT ${t === 'categories' ? 'slug' : 'id'} AS id FROM ${t}`)).map((x) => x.id));
  for (const row of rows) if (!ids.has(row.id ?? row.slug)) problems.push(`${t}: ${row.id ?? row.slug} missing`);
}
if ((await query('PRAGMA foreign_key_check')).length) problems.push('foreign key violations');
const done = (await query('SELECT name FROM d1_migrations')).map((x) => x.name);
for (const f of readdirSync(path.join(root, 'migrations'))) if (!done.includes(f)) problems.push(`migration ${f} not recorded`);
const lost = Object.entries(before).filter(([t, n]) => after[t] < n);
for (const [t] of lost) problems.push(`${t} lost rows`);
console.log(problems.length ? problems : `Verified: ${ours.length} tables, migrations ${done.join(', ')}`);
process.exit(problems.length ? 1 : 0);
