// One-time local setup: secrets, database, sample content and a local owner account.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DB, ensureDist, root, wrangler } from './lib.mjs';

ensureDist();
const vars = path.join(root, '.dev.vars');
if (!existsSync(vars)) {
  writeFileSync(vars, readFileSync(`${vars}.example`, 'utf8').replace('SESSION_SECRET=""', `SESSION_SECRET="${randomBytes(32).toString('hex')}"`));
  console.log('Created backend/.dev.vars');
}
wrangler('d1', 'migrations', 'apply', DB, '--local');
const node = (script, env) => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', script)], { stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status) process.exit(r.status);
};
node('seed.mjs');
const local = path.join(root, '.admin.local');
if (!existsSync(local)) writeFileSync(local, `ADMIN_USERNAME=owner\nADMIN_PASSWORD=${randomBytes(12).toString('base64url')}\n`);
node('admin.mjs', Object.fromEntries(readFileSync(local, 'utf8').trim().split('\n').map((l) => l.trim().split(/=(.*)/s).slice(0, 2))));
writeFileSync(path.join(root, '.wrangler/state/.ready'), '');
console.log('Local sign-in details are in backend/.admin.local');
