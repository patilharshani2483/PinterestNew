import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DB = process.env.D1_DATABASE_NAME ?? 'DB';
export const quote = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(Number(v)) : `'${String(v).replaceAll("'", "''")}'`);

const bin = [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), path.join(root, '../node_modules/wrangler/bin/wrangler.js')].find(existsSync);
/** Runs Wrangler without a shell, so nothing needs escaping. */
export function wrangler(...args) {
  const r = spawnSync(process.execPath, [bin, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
  if (r.status !== 0) throw new Error(`wrangler ${args.join(' ')} failed\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}
/** Executes SQL from a private temporary file, so it never shows up in process lists. */
export function executeSql(sql, where) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pinterest-sql-'));
  const file = path.join(dir, 'run.sql');
  try {
    writeFileSync(file, sql);
    return wrangler('d1', 'execute', DB, ...where, '--yes', '--file', file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** --remote must be explicit; everything else stays on this machine. */
export function target(argv) {
  if (argv.includes('--remote')) return ['--remote'];
  const i = argv.indexOf('--persist-to');
  return i >= 0 ? ['--local', '--persist-to', argv[i + 1]] : ['--local'];
}
export const ensureDist = () => mkdirSync(path.join(root, '../frontend/dist'), { recursive: true });
export const readSeed = (name) => JSON.parse(readFileSync(path.join(root, 'seed', `${name}.json`), 'utf8'));
