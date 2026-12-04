// One command for everything: installs, sets up the local database on first run, starts both servers.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};
const npm = (args) => {
  const r = spawnSync(`npm ${args}`, { cwd: root, stdio: 'inherit', shell: true });
  if (r.status) fail(`"npm ${args}" failed. Read the message above, then run "npm start" again.`);
};

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) fail(`Node.js 22.12 or newer is needed (you have ${process.versions.node}). Install the LTS version from https://nodejs.org`);

const busy = (port, host) => new Promise((resolve) => {
  const s = net.connect({ port, host }, () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
});
for (const port of [4100, 5180]) {
  if ((await busy(port, '127.0.0.1')) || (await busy(port, '::1'))) fail(`Port ${port} is already in use. The app may already be running: http://localhost:5180`);
}

if (!existsSync(path.join(root, 'node_modules', 'wrangler'))) {
  console.log('\nInstalling packages (first time only, takes a few minutes)...');
  npm('ci');
}
// Only on first run, so content the owner edits or deletes stays that way.
if (!existsSync(path.join(root, 'backend', '.wrangler', 'state', '.ready'))) {
  console.log('\nSetting up the local database...');
  npm('run db:setup');
}

console.log('\nStarting... (press Ctrl+C to stop)');
spawn('npm run dev', { cwd: root, stdio: 'inherit', shell: true }).on('exit', (code) => process.exit(code ?? 0));
for (let i = 0; i < 120; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  const ok = await fetch('http://localhost:5180/api/health').then((r) => r.ok, () => false);
  if (ok) {
    console.log('\n==============================================\n  READY: open http://localhost:5180\n==============================================\n');
    const open = { win32: 'start "" ', darwin: 'open ', linux: 'xdg-open ' }[process.platform];
    if (open && !process.env.NO_OPEN) spawn(`${open}http://localhost:5180`, { shell: true, stdio: 'ignore' }).on('error', () => {});
    break;
  }
}
