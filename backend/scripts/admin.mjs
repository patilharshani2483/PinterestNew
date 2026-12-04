// Creates the owner, or resets the password of an existing one and signs every device out.
//   npm run admin -w backend -- --username you            (local)
//   npm run admin -w backend -- --username you --remote   (production)
// The password is read from ADMIN_PASSWORD or asked for without echoing. It is never passed as an argument.
import { randomUUID } from 'node:crypto';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import { executeSql, quote as q, target } from './lib.mjs';

const i = process.argv.indexOf('--username');
const username = i >= 0 ? process.argv[i + 1] : process.env.ADMIN_USERNAME;
if (!username || !/^[\w.@-]{2,60}$/.test(username)) {
  console.error('Usage: npm run admin -w backend -- --username <name> [--remote]');
  process.exit(1);
}
function ask(label) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(label, (a) => { rl.close(); console.log(); resolve(a); });
    rl._writeToOutput = () => {};
  });
}
const password = process.env.ADMIN_PASSWORD || (process.stdin.isTTY ? (process.stdout.write('Password: '), await ask('')) : '');
if (password.length < 12 || Buffer.byteLength(password) > 72) {
  console.error('Use a password of 12 characters or more (at most 72 bytes).');
  process.exit(1);
}
const hash = await bcrypt.hash(password, 12);
const now = new Date().toISOString();
executeSql(
  `INSERT INTO admins (id, username, password_hash, created_at, updated_at) VALUES (${q(randomUUID())}, ${q(username)}, ${q(hash)}, ${q(now)}, ${q(now)})
   ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at;
   DELETE FROM admin_sessions WHERE admin_id = (SELECT id FROM admins WHERE username = ${q(username)});`,
  target(process.argv),
);
console.log(`Admin "${username}" saved (${target(process.argv)[0]})`);
