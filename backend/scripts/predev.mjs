import { existsSync } from 'node:fs';
import path from 'node:path';
import { DB, ensureDist, root, wrangler } from './lib.mjs';

if (!existsSync(path.join(root, '.dev.vars'))) {
  console.error('Run "npm run db:setup" once before starting.');
  process.exit(1);
}
ensureDist();
wrangler('d1', 'migrations', 'apply', DB, '--local');
