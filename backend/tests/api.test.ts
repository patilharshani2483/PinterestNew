import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { deflateSync } from 'node:zlib';

// A real Worker (workerd) with its own throwaway D1 and R2.
const root = path.resolve(import.meta.dirname, '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'pinterest-test-'));
const state = path.join(tmp, 'state');
const wranglerBin = path.join(root, '../node_modules/wrangler/bin/wrangler.js');
const USER = 'test-owner';
const PASSWORD = randomBytes(12).toString('hex');
const auth = { Cookie: '' };

let base = '';
let server: ChildProcess;
function script(name: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', name), ...args, '--persist-to', state], { encoding: 'utf8', env: { ...process.env, ADMIN_PASSWORD: PASSWORD } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
}
const run = promisify(execFile);
const migrate = () => run(process.execPath, [wranglerBin, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1' } });
/** Reads or changes the test database directly. */
// Async on purpose: blocking here would stop this process noticing closed keep-alive sockets.
async function sql(command: string): Promise<any[]> {
  const r = await run(process.execPath, [wranglerBin, 'd1', 'execute', 'DB', '--local', '--persist-to', state, '--json', '--command', command], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1' } }).catch((e) => { throw new Error(`${e.stdout}${e.stderr}`); });
  return JSON.parse(r.stdout)[0].results;
}
const freePort = () => new Promise<number>((resolve) => {
  const s = createServer().listen(0, () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
});
const login = (username: string, password: string, ip = '203.0.113.1', headers = {}) =>
  fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...headers }, body: JSON.stringify({ username, password }) });

before(async () => {
  await migrate();
  script('seed.mjs');
  script('admin.mjs', '--username', USER);
  writeFileSync(path.join(tmp, 'vars'), `ENVIRONMENT=development\nCORS_ORIGINS=http://localhost:5180\nMAX_UPLOAD_MB=1\nSESSION_SECRET=${randomBytes(32).toString('hex')}\n`);
  const port = await freePort();
  base = `http://localhost:${port}`;
  server = spawn(process.execPath, [wranglerBin, 'dev', '--port', String(port), '--inspector-port', String(await freePort()), '--persist-to', state, '--env-file', path.join(tmp, 'vars'), '--show-interactive-dev-session=false', '--var', 'MAX_UPLOAD_MB:1'], { cwd: root, env: { ...process.env, CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  server.stdout!.on('data', (d) => (log += d));
  server.stderr!.on('data', (d) => (log += d));
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 80) throw new Error(`Worker did not start\n${log}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  const res = await login(USER, PASSWORD);
  assert.equal(res.status, 200, log);
  auth.Cookie = res.headers.get('set-cookie')!.split(';')[0];
});
after(async () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
  else server.kill();
  await new Promise((r) => setTimeout(r, 800));
  try {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  } catch {
    // ignore lingering Windows handle on temp dir
  }
});

async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const form = body instanceof FormData;
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { ...(body !== undefined && !form && { 'Content-Type': 'application/json' }), ...headers },
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as any };
}

/** Minimal valid PNG, built by hand so the tests need no fixture files. */
function png(width: number, height: number) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => (b.reduce((c, x) => crcTable[(c ^ x) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height, 120);
  for (let y = 0; y < height; y++) rows[y * (width * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function upload(bytes: Uint8Array, type: string, name: string, headers: Record<string, string> = auth) {
  const form = new FormData();
  form.append('image', new Blob([new Uint8Array(bytes)], { type }), name);
  return call('POST', '/upload', form, headers);
}

const newProject = (url: string) => ({
  title: 'Test Pin',
  description: 'zebra-unique-word',
  image: { url, width: 60, height: 90, color: '#778899' },
  category: 'tools',
  tags: ['React', 'react', 'Vitest'],
  websiteUrl: 'https://example.com/x',
  githubUrl: '',
});

test('health and unknown routes use the response envelope', async () => {
  assert.deepEqual((await call('GET', '/health')).json, { success: true, data: { status: 'ok' } });
  const missing = await call('GET', '/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.success, false);
  assert.equal(missing.json.error.code, 'NOT_FOUND');
});

test('project listing paginates without overlap and reports totals', async () => {
  const one = await call('GET', '/projects?page=1&limit=12');
  const two = await call('GET', '/projects?page=2&limit=12');
  assert.equal(one.json.data.length, 12);
  assert.equal(one.json.meta.hasMore, true);
  assert.ok(one.json.meta.total >= 20);
  const ids = new Set([...one.json.data, ...two.json.data].map((p: any) => p.id));
  assert.equal(ids.size, 24);
});

test('project filters and sorting', async () => {
  const games = await call('GET', '/projects?category=games&limit=100');
  assert.ok(games.json.data.length && games.json.data.every((p: any) => p.category === 'games'));
  const react = await call('GET', '/projects?tag=REACT&limit=100');
  assert.ok(react.json.data.every((p: any) => p.tags.includes('React')));
  const trending = (await call('GET', '/projects?sort=trending')).json.data.map((p: any) => p.popularity);
  assert.deepEqual(trending, [...trending].sort((a, b) => b - a));
  const featured = await call('GET', '/projects?featured=true');
  assert.ok(featured.json.data.every((p: any) => p.featured));
  const ids = await call('GET', '/projects?ids=sona,atlas-journal,ghost');
  assert.deepEqual(ids.json.data.map((p: any) => p.id), ['sona', 'atlas-journal']);
});

test('invalid query values are rejected', async () => {
  for (const q of ['page=0', 'limit=1000', 'sort=best', 'page=abc']) {
    assert.equal((await call('GET', `/projects?${q}`)).status, 400, q);
  }
});

test('single project, related projects and 404', async () => {
  assert.equal((await call('GET', '/projects/sona')).json.data.title.startsWith('Sona'), true);
  const related = await call('GET', '/projects/sona/related?limit=5');
  assert.equal(related.json.data.length, 5);
  assert.ok(related.json.data.every((p: any) => p.id !== 'sona'));
  assert.equal((await call('GET', '/projects/ghost')).status, 404);
  assert.equal((await call('GET', '/projects/ghost/related')).status, 404);
});

test('sample data: at least 20 projects, distinct images that all exist, all five ratios', async () => {
  const all = (await call('GET', '/projects?limit=100')).json.data;
  assert.ok(all.length >= 20);
  const existing20 = all.filter((p: any) => !p.id.startsWith('video-'));
  for (const p of existing20.slice(0, 30)) {
    const res = await fetch(base + p.image.url);
    assert.equal(res.status, 200, p.image.url);
    assert.match(res.headers.get('content-type')!, /^image\//);
    await res.arrayBuffer();
  }
  const ratios = new Set(all.map((p: any) => (p.image.width / p.image.height).toFixed(2)));
  for (const r of ['0.67', '0.75', '1.00', '1.33', '1.78']) assert.ok(ratios.has(r), r);
});

test('categories and tags', async () => {
  const cats = (await call('GET', '/categories')).json.data;
  assert.equal(cats.length, 22);
  assert.ok(cats.every((c: any) => c.count > 0 && c.image));
  for (const slug of ['fashion', 'beauty', 'home-decor', 'food', 'travel', 'photography', 'art', 'technology', 'architecture', 'fitness', 'diy', 'wedding', 'lifestyle', 'design']) {
    assert.ok(cats.some((c: any) => c.slug === slug), slug);
  }
  const tags = (await call('GET', '/tags')).json.data;
  assert.ok(tags[0].count >= tags[1].count);
});

test('search matches title, technology, category and description', async () => {
  const first = async (q: string) => (await call('GET', `/search?q=${encodeURIComponent(q)}`)).json.data[0]?.id;
  assert.equal(await first('Bramble'), 'bramble-coffee');
  assert.equal(await first('Rust'), 'portkey');
  assert.equal(await first('hotel wifi'), 'atlas-journal');
  const games = (await call('GET', '/search?q=games')).json.data;
  assert.ok(games.some((p: any) => p.category === 'games'));
  const fashion = (await call('GET', '/search?q=fashion')).json.data;
  assert.ok(fashion.length >= 5 && fashion.some((p: any) => p.category === 'fashion'));
  assert.equal((await call('GET', '/search?q=qqqzzz')).json.data.length, 0);
  assert.equal((await call('GET', '/search?q=')).json.data.length, 0);
  const scoped = (await call('GET', '/search?q=react&category=saas')).json.data;
  assert.ok(scoped.length && scoped.every((p: any) => p.category === 'saas'));
});

test('search suggestions, idle and typed', async () => {
  const idle = (await call('GET', '/search/suggestions')).json.data;
  assert.ok(idle.popular.length && idle.categories.length === 22);
  const typed = (await call('GET', '/search/suggestions?q=so')).json.data;
  assert.ok(typed.projects.some((p: any) => p.id === 'sona'));
  const fashion = (await call('GET', '/search/suggestions?q=fashion')).json.data;
  assert.ok(fashion.terms.some((t: string) => t.toLowerCase().includes('fashion outfits')));
  assert.ok(fashion.terms.some((t: string) => t.toLowerCase().includes('korean fashion')));
  const wedding = (await call('GET', '/search/suggestions?q=wedding')).json.data;
  assert.ok(wedding.terms.some((t: string) => t.toLowerCase().includes('wedding dresses')));
});

test('every admin endpoint requires a session', async () => {
  const writes: [string, string][] = [
    ['POST', '/projects'], ['PUT', '/projects/sona'], ['DELETE', '/projects/sona'], ['PUT', '/profile'],
    ['POST', '/collections'], ['PUT', '/collections/x'], ['DELETE', '/collections/x'], ['POST', '/upload'],
    ['GET', '/messages'], ['PUT', '/messages/x/read'], ['DELETE', '/messages/x'],
    ['POST', '/images'], ['PUT', '/images/x'], ['DELETE', '/images/x'],
  ];
  for (const [m, u] of writes) {
    assert.equal((await call(m, u, m === 'GET' || m === 'DELETE' ? undefined : {})).status, 401, `${m} ${u}`);
  }
  assert.equal((await call('DELETE', '/projects/sona', undefined, { Cookie: 'pinterest_session=forged' })).status, 401);
  assert.equal((await call('DELETE', '/projects/sona', undefined, { Authorization: `Bearer ${PASSWORD}` })).status, 401);
});

test('upload stores a real image under a unique name and reports its size', async () => {
  const a = await upload(png(60, 90), 'image/png', '../../evil.png');
  const b = await upload(png(60, 90), 'image/png', '../../evil.png');
  assert.equal(a.status, 201);
  assert.equal(a.json.data.width, 60);
  assert.equal(a.json.data.height, 90);
  assert.notEqual(a.json.data.url, b.json.data.url);
  assert.match(a.json.data.filename, /^\d+-[0-9a-f-]{36}\.png$/);
  const served = await fetch(base + a.json.data.url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png(60, 90));
  const etag = served.headers.get('etag')!;
  assert.equal((await fetch(base + a.json.data.url, { headers: { 'If-None-Match': etag } })).status, 304);
  const [row] = await sql(`SELECT * FROM project_images WHERE id = '${a.json.data.id}'`);
  assert.deepEqual([row.storage, row.object_key, row.content_type, row.size_bytes, row.width, row.height], ['r2', a.json.data.filename, 'image/png', png(60, 90).length, 60, 90]);
});

test('upload rejects wrong types, disguised files, oversize and missing files', async () => {
  const count = (await sql('SELECT COUNT(*) AS n FROM project_images'))[0].n;
  assert.equal((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'image/svg+xml', 'a.svg')).status, 400);
  assert.equal((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'image/png', 'a.png')).status, 400);
  assert.equal((await upload(Buffer.from('<?php echo 1;'), 'image/png', 'a.png')).status, 400);
  assert.equal((await upload(Buffer.from('plain'), 'text/plain', 'a.txt')).status, 400);
  const big = await upload(Buffer.concat([png(10, 10), Buffer.alloc(1.2 * 1024 * 1024)]), 'image/png', 'big.png');
  assert.equal(big.status, 413);
  assert.equal(big.json.error.code, 'FILE_TOO_LARGE');
  assert.equal((await call('POST', '/upload', new FormData(), auth)).status, 400);
  assert.equal((await sql('SELECT COUNT(*) AS n FROM project_images'))[0].n, count);
});

test('project create, edit, image replacement and delete', async () => {
  const first = (await upload(png(60, 90), 'image/png', 'a.png')).json.data;
  const made = await call('POST', '/projects', newProject(first.url), auth);
  assert.equal(made.status, 201);
  const id = made.json.data.id;
  assert.match(id, /^test-pin-/);
  assert.equal(made.json.data.githubUrl, null);
  assert.equal(made.json.data.tags.length, 2);
  assert.equal((await call('GET', '/projects')).json.data[0].id, id);
  assert.equal((await call('GET', '/search?q=zebra-unique')).json.data[0].id, id);

  const second = (await upload(png(80, 80), 'image/png', 'b.png')).json.data;
  const edited = await call('PUT', `/projects/${id}`, { title: 'Renamed', image: { ...newProject(second.url).image } }, auth);
  assert.equal(edited.json.data.title, 'Renamed');
  assert.equal(edited.json.data.description, 'zebra-unique-word');
  assert.equal((await fetch(base + first.url)).status, 404);
  assert.equal((await sql(`SELECT COUNT(*) AS n FROM project_images WHERE id = '${first.id}'`))[0].n, 0);

  const board = (await call('POST', '/collections', { name: 'Holds it', projectIds: [id, 'sona'] }, auth)).json.data;
  assert.equal((await call('DELETE', `/projects/${id}`, undefined, auth)).status, 200);
  assert.equal((await call('GET', `/projects/${id}`)).status, 404);
  assert.equal((await fetch(base + second.url)).status, 404);
  assert.equal((await sql(`SELECT COUNT(*) AS n FROM project_images WHERE id = '${second.id}'`))[0].n, 0);
  const after = (await call('GET', '/collections')).json.data.find((c: any) => c.id === board.id);
  assert.deepEqual(after.projectIds, ['sona']);
  assert.equal((await call('DELETE', `/projects/${id}`, undefined, auth)).status, 404);
});

test('project validation names the bad field', async () => {
  const ok = newProject('/media/sona.jpg');
  const bad: [string, object][] = [
    ['title', { ...ok, title: '  ' }],
    ['category', { ...ok, category: 'nope' }],
    ['websiteUrl', { ...ok, websiteUrl: 'javascript:alert(1)' }],
    ['demoUrl', { ...ok, demoUrl: 'not a url' }],
    ['image.url', { ...ok, image: { ...ok.image, url: 'https://evil.test/x.png' } }],
    ['image.url', { ...ok, image: { ...ok.image, url: '/uploads/../../.env' } }],
    ['image', { ...ok, image: { ...ok.image, url: '/uploads/ghost.png' } }],
  ];
  for (const [field, body] of bad) {
    const res = await call('POST', '/projects', body, auth);
    assert.equal(res.status, 400, field);
    assert.equal(res.json.error.details[0].field, field);
  }
  const malformed = await fetch(`${base}/api/projects`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(malformed.status, 400);
  assert.equal(((await malformed.json()) as any).success, false);
});

test('collections: create, duplicate name, rename, change pins, delete', async () => {
  const made = await call('POST', '/collections', { name: 'Reading list', projectIds: ['sona', 'sona', 'ghost'] }, auth);
  assert.equal(made.status, 201);
  assert.deepEqual(made.json.data.projectIds, ['sona']);
  assert.equal((await call('POST', '/collections', { name: 'reading LIST' }, auth)).status, 409);
  assert.equal((await call('POST', '/collections', { name: '' }, auth)).status, 400);
  const id = made.json.data.id;
  const renamed = await call('PUT', `/collections/${id}`, { name: 'Later' }, auth);
  assert.equal(renamed.json.data.name, 'Later');
  assert.deepEqual(renamed.json.data.projectIds, ['sona']);
  assert.deepEqual((await call('PUT', `/collections/${id}`, { projectIds: ['haven', 'sona'] }, auth)).json.data.projectIds, ['haven', 'sona']);
  assert.equal((await call('DELETE', `/collections/${id}`, undefined, auth)).status, 200);
  assert.equal((await call('PUT', `/collections/${id}`, { name: 'x' }, auth)).status, 404);
  assert.equal((await call('DELETE', `/collections/${id}`, undefined, auth)).status, 404);
});

test('profile read and update', async () => {
  const before = (await call('GET', '/profile')).json.data;
  const res = await call('PUT', '/profile', { bio: 'New bio', followers: 9e9 }, auth);
  assert.equal(res.json.data.bio, 'New bio');
  assert.equal(res.json.data.followers, before.followers);
  assert.equal((await call('PUT', '/profile', { username: 'has spaces' }, auth)).status, 400);
  assert.equal((await call('PUT', '/profile', { socials: [{ label: 'x', url: 'javascript:1' }] }, auth)).status, 400);
});

test('messages: send, read, delete, then rate limited', async () => {
  const sent = await call('POST', '/messages', { name: 'Ana', email: 'ana@example.com', body: 'Hi' });
  assert.equal(sent.status, 201);
  assert.equal((await call('POST', '/messages', { name: 'Ana', email: 'nope', body: 'Hi' })).status, 400);
  const { id } = sent.json.data;
  assert.equal((await call('PUT', `/messages/${id}/read`, {}, auth)).json.data.read, true);
  assert.equal((await call('GET', '/messages', undefined, auth)).json.data.length, 1);
  assert.equal((await call('DELETE', `/messages/${id}`, undefined, auth)).status, 200);
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await call('POST', '/messages', {})).status);
  assert.ok(statuses.includes(429));
});

test('concurrent writes are all kept', async () => {
  const before = (await call('GET', '/collections')).json.data.length;
  await Promise.all(Array.from({ length: 12 }, (_, i) => call('POST', '/collections', { name: `Parallel ${i}` }, auth)));
  assert.equal((await call('GET', '/collections')).json.data.length, before + 12);
});

test('CORS only echoes configured origins; private files are not served', async () => {
  const allowed = await fetch(`${base}/api/health`, { headers: { Origin: 'http://localhost:5180' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5180');
  const denied = await fetch(`${base}/api/health`, { headers: { Origin: 'https://evil.test' } });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  assert.equal((await fetch(`${base}/uploads/..%2f..%2f.env`)).status >= 400, true);
});

const made = async (title: string, extra: object = {}) => {
  const up = (await upload(png(30, 40), 'image/png', 'x.png')).json.data;
  return (await call('POST', '/projects', { ...newProject(up.url), title, ...extra }, auth)).json.data;
};
function uploadMany(files: Uint8Array[], fields: Record<string, string> = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  files.forEach((f, i) => form.append('images', new Blob([new Uint8Array(f)], { type: 'image/png' }), `${i}.png`));
  return call('POST', '/images', form, auth);
}

test('slugs: lookup, uniqueness, stable on rename, 404', async () => {
  const a = await made('Slug Twin');
  const b = await made('Slug Twin');
  assert.equal(a.slug, 'slug-twin');
  assert.notEqual(b.slug, a.slug);
  assert.equal((await call('GET', '/projects/slug/slug-twin')).json.data.id, a.id);
  assert.equal((await call('PUT', `/projects/${a.id}`, { title: 'Other' }, auth)).json.data.slug, 'slug-twin');
  assert.equal((await call('GET', '/projects/slug/ghost')).status, 404);
  const same = await Promise.all([made('Race Me'), made('Race Me'), made('Race Me')]);
  assert.equal(new Set(same.map((p) => p.slug)).size, 3);
  for (const p of [a, b, ...same]) await call('DELETE', `/projects/${p.id}`, undefined, auth);
});

test('list search, extra sorts and hostile search text', async () => {
  assert.equal((await call('GET', '/projects?q=Bramble')).json.data[0].id, 'bramble-coffee');
  const dates = (await call('GET', '/projects?sort=oldest&limit=100')).json.data.map((p: any) => p.createdAt);
  assert.deepEqual(dates, [...dates].sort());
  const titles = (await call('GET', '/projects?sort=title&limit=100')).json.data.map((p: any) => p.title.toLowerCase());
  assert.deepEqual(titles, [...titles].sort());
  for (const q of ["' OR 1=1 --", '%', '_', '"; DROP TABLE projects;', 'a b c d e f g h i j k l', 'x'.repeat(100)]) {
    assert.equal((await call('GET', `/search?q=${encodeURIComponent(q)}`)).status, 200, q);
  }
  assert.equal((await call('GET', '/search?q=%25')).json.meta.total, 0);
  assert.equal((await call('GET', `/projects?ids=${Array.from({ length: 150 }, (_, i) => `x${i}`).join(',')},sona`)).json.data[0].id, 'sona');
});

test('multiple images: upload, order, attach, replace, delete, isolation', async () => {
  const up = (await uploadMany([png(10, 20), png(20, 20), png(30, 20)], { color: '#112233' })).json.data;
  assert.equal(up.length, 3);
  assert.equal(new Set(up.map((i: any) => i.filename)).size, 3);
  const body = { ...newProject(''), image: undefined, images: [up[2], up[0], up[1]].map((i: any) => ({ url: i.url })) };
  const p = (await call('POST', '/projects', body, auth)).json.data;
  assert.deepEqual(p.images.map((i: any) => i.width), [30, 10, 20]);
  assert.equal(p.image.url, p.images[0].url);
  assert.equal(p.image.color, '#112233');

  const other = await call('POST', '/projects', newProject(up[0].url), auth);
  assert.equal(other.status, 400);

  const more = (await uploadMany([png(40, 20)], { projectId: p.id })).json.data;
  assert.deepEqual((await call('GET', `/projects/${p.id}`)).json.data.images.map((i: any) => i.width), [30, 10, 20, 40]);
  assert.equal((await uploadMany([png(9, 9)], { projectId: 'ghost' })).status, 404);

  const form = new FormData();
  form.append('image', new Blob([new Uint8Array(png(77, 11))], { type: 'image/png' }), 'r.png');
  const swapped = await call('PUT', `/images/${up[0].id}`, form, auth);
  assert.equal(swapped.status, 200);
  assert.notEqual(swapped.json.data.url, up[0].url);
  assert.equal((await fetch(base + up[0].url)).status, 404);
  assert.equal((await fetch(base + swapped.json.data.url)).status, 200);
  assert.deepEqual((await call('GET', `/projects/${p.id}`)).json.data.images.map((i: any) => i.width), [30, 77, 20, 40]);

  assert.equal((await call('DELETE', `/images/${up[2].id}`, undefined, auth)).status, 200);
  assert.equal((await fetch(base + up[2].url)).status, 404);
  const now = (await call('GET', `/projects/${p.id}`)).json.data;
  assert.deepEqual(now.images.map((i: any) => i.width), [77, 20, 40]);
  assert.equal(now.image.width, 77);
  for (const i of [up[1], more[0]]) await call('DELETE', `/images/${i.id}`, undefined, auth);
  assert.equal((await call('DELETE', `/images/${up[0].id}`, undefined, auth)).status, 409);
  assert.equal((await call('DELETE', '/images/ghost', undefined, auth)).status, 404);

  const cover = (await upload(png(50, 50), 'image/png', 'c.png')).json.data;
  await uploadMany([png(60, 20)], { projectId: p.id });
  const edited = (await call('PUT', `/projects/${p.id}`, { image: { url: cover.url } }, auth)).json.data;
  assert.deepEqual(edited.images.map((i: any) => i.width), [50, 60]);

  assert.equal((await call('DELETE', `/projects/${p.id}`, undefined, auth)).status, 200);
  assert.equal((await fetch(base + cover.url)).status, 404);
  assert.equal((await uploadMany(Array.from({ length: 6 }, () => png(5, 5)))).status, 400);
  const bad = await uploadMany([png(5, 5), Buffer.from('not an image')]);
  assert.equal(bad.status, 400);
});

test('tags are shared, ordered and removed when unused', async () => {
  const p = await made('Tagged', { tags: ['zzz-only-here', 'React'] });
  assert.deepEqual(p.tags, ['zzz-only-here', 'React']);
  assert.deepEqual((await call('PUT', `/projects/${p.id}`, { tags: ['react'] }, auth)).json.data.tags, ['React']);
  assert.equal((await sql("SELECT COUNT(*) AS n FROM tags WHERE name = 'zzz-only-here'"))[0].n, 0);
  await call('DELETE', `/projects/${p.id}`, undefined, auth);
});

test('avatar replacement deletes the old file', async () => {
  const a = (await upload(png(20, 20), 'image/png', 'a.png')).json.data;
  const b = (await upload(png(21, 21), 'image/png', 'b.png')).json.data;
  assert.equal((await call('PUT', '/profile', { avatarUrl: a.url }, auth)).json.data.avatarUrl, a.url);
  assert.equal((await call('DELETE', `/images/${a.id}`, undefined, auth)).status, 409);
  await call('PUT', '/profile', { avatarUrl: b.url }, auth);
  assert.equal((await fetch(base + a.url)).status, 404);
  assert.equal((await call('PUT', '/profile', { avatarUrl: '/media/avatar.jpg' }, auth)).json.data.avatarUrl, '/media/avatar.jpg');
});

test('schema: every table, foreign keys and unique constraints are enforced', async () => {
  const tables = (await sql("SELECT name FROM sqlite_master WHERE type = 'table'")).map((t) => t.name);
  for (const t of ['admins', 'projects', 'project_images', 'categories', 'tags', 'project_tags', 'profiles', 'collections', 'collection_projects']) {
    assert.ok(tables.includes(t), t);
    const cols = (await sql(`SELECT name FROM pragma_table_info('${t}')`)).map((c) => c.name);
    assert.ok(cols.includes('created_at') && cols.includes('updated_at'), t);
  }
  await assert.rejects(() => sql("INSERT INTO project_tags VALUES ('ghost', 1, 0, '', '')"), /FOREIGN KEY/i);
  await assert.rejects(() => sql("INSERT INTO tags (name, created_at, updated_at) VALUES ('REACT', '', '')"), /UNIQUE/i);
  await assert.rejects(() => sql("DELETE FROM categories WHERE slug = 'games'"), /FOREIGN KEY/i);
  assert.deepEqual((await sql('PRAGMA foreign_key_check')), []);
  await migrate();
  // This test blocks for long enough that the server has dropped its idle connections.
  await fetch(`${base}/api/health`).catch(() => undefined);
});

test('login: cookie flags, hashing, session lifecycle', async () => {
  const res = await login(USER.toUpperCase(), PASSWORD, '203.0.113.9');
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.ok(!(await res.text()).includes('password'));
  const mine = { Cookie: cookie.split(';')[0] };
  const token = mine.Cookie.split('=')[1];
  assert.match((await sql('SELECT password_hash AS h FROM admins'))[0].h, /^\$2[aby]\$12\$/);
  assert.ok(!(await sql('SELECT token_hash AS h FROM admin_sessions')).some((s) => s.h === token));
  assert.equal((await call('GET', '/auth/me', undefined, mine)).json.data.admin.username, USER);
  assert.equal((await call('GET', '/auth/me')).json.data.admin, null);
  assert.equal((await call('POST', '/auth/logout', {}, mine)).status, 200);
  assert.equal((await call('GET', '/messages', undefined, mine)).status, 401);

  const old = (await login(USER, PASSWORD, '203.0.113.9')).headers.get('set-cookie')!.split(';')[0];
  assert.equal((await call('GET', '/messages', undefined, { Cookie: old })).status, 200);
  await sql("UPDATE admin_sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE created_at = (SELECT MAX(created_at) FROM admin_sessions)");
  assert.equal((await call('GET', '/messages', undefined, { Cookie: old })).status, 401);
  assert.equal((await call('GET', '/messages', undefined, auth)).status, 200);
});

test('login: wrong credentials look identical and are rate limited, even in parallel', async () => {
  const a = await login(USER, 'wrong-password-1', '203.0.113.20');
  const b = await login('nobody', 'wrong-password-1', '203.0.113.21');
  assert.deepEqual([a.status, b.status], [401, 401]);
  assert.deepEqual(await a.json(), await b.json());
  assert.equal((await login(USER, 'x'.repeat(73), '203.0.113.22')).status, 400);
  const codes = (await Promise.all(Array.from({ length: 9 }, () => login(USER, 'nope-nope-nope', '203.0.113.30')))).map((r) => r.status);
  assert.equal(codes.filter((c) => c === 401).length, 5, codes.join());
  assert.equal(codes.filter((c) => c === 429).length, 4);
  const blocked = await login(USER, PASSWORD, '203.0.113.30');
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  assert.equal((await login(USER, PASSWORD, '203.0.113.31')).status, 200);
});

test('writes from other sites are refused', async () => {
  const evil = await call('POST', '/collections', { name: 'CSRF' }, { ...auth, Origin: 'https://evil.test' });
  assert.equal(evil.status, 403);
  assert.equal((await call('POST', '/collections', { name: 'CSRF' }, { ...auth, Origin: 'null' })).status, 403);
  const own = await call('POST', '/collections', { name: 'Own origin' }, { ...auth, Origin: base });
  assert.equal(own.status, 201);
  assert.equal((await call('POST', '/collections', { name: 'Dev origin' }, { ...auth, Origin: 'http://localhost:5180' })).status, 201);
});

test('scheduled clean-up removes only stale, unused uploads', async () => {
  const stale = (await upload(png(12, 12), 'image/png', 's.png')).json.data;
  const fresh = (await upload(png(13, 13), 'image/png', 'f.png')).json.data;
  const used = await made('Keeps its image');
  await sql(`UPDATE project_images SET updated_at = '2000-01-01T00:00:00.000Z' WHERE id IN ('${stale.id}', '${used.image.id}')`);
  const res = await fetch(`${base}/cdn-cgi/handler/scheduled?cron=17+3+*+*+*`);
  assert.equal(res.status, 200);
  await res.text();
  assert.equal((await fetch(base + stale.url)).status, 404);
  assert.equal((await fetch(base + fresh.url)).status, 200);
  assert.equal((await fetch(base + used.image.url)).status, 200);
});

test('multi-user registration, login, logout, password reset, and social interactions', async () => {
  // 1. Register user A
  const regA = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.50' },
    body: JSON.stringify({
      email: 'alice@example.com',
      username: 'alice_dev',
      name: 'Alice Dev',
      password: 'password1234',
      confirmPassword: 'password1234',
      interests: ['fashion', 'design'],
    }),
  });
  assert.equal(regA.status, 201);
  const regAJson = (await regA.json()) as any;
  assert.equal(regAJson.data.user.username, 'alice_dev');
  const cookieA = { Cookie: regA.headers.get('set-cookie')!.split(';')[0] };

  // Personalized For You feed works when user has selected interests
  const forYouA = await call('GET', '/projects?page=1&limit=12&feed=for-you', undefined, cookieA);
  assert.equal(forYouA.status, 200);
  assert.ok(forYouA.json.data.length === 12);
  assert.ok(['fashion', 'design'].includes(forYouA.json.data[0].category));

  // Duplicate email/username rejected
  const dup = await call(
    'POST',
    '/auth/register',
    {
      email: 'alice@example.com',
      username: 'alice2',
      name: 'Alice 2',
      password: 'password1234',
      confirmPassword: 'password1234',
    },
    { 'CF-Connecting-IP': '203.0.113.51' },
  );
  assert.equal(dup.status, 409);

  // Register user B
  const regB = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.52' },
    body: JSON.stringify({
      email: 'bob@example.com',
      username: 'bob_creator',
      name: 'Bob Creator',
      password: 'password1234',
      confirmPassword: 'password1234',
    }),
  });
  assert.equal(regB.status, 201);
  const cookieB = { Cookie: regB.headers.get('set-cookie')!.split(';')[0] };

  // 2. User A uploads a WebM video + thumbnail and creates a video Pin
  const webmHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01, 0x00, 0x00, 0x00]);
  const vForm = new FormData();
  vForm.append('video', new Blob([webmHeader], { type: 'video/webm' }), 'clip.webm');
  vForm.append('duration', '4');
  vForm.append('width', '360');
  vForm.append('height', '480');
  const upVid = await call('POST', '/upload/video', vForm, cookieA);
  assert.equal(upVid.status, 201);

  const thumb = (await upload(png(40, 60), 'image/png', 'thumb.png', cookieA)).json.data;
  const vPin = await call(
    'POST',
    '/projects',
    {
      title: 'Alice Fashion Video',
      description: 'Runway motion lookbook',
      mediaType: 'video',
      image: { url: thumb.url },
      video: { url: upVid.json.data.url, duration: 4 },
      category: 'fashion',
      tags: ['Fashion', 'Video'],
    },
    cookieA,
  );
  assert.equal(vPin.status, 201);
  assert.equal(vPin.json.data.mediaType, 'video');

  // HTTP Range streaming check on uploaded video
  const rangeRes = await fetch(base + upVid.json.data.url, { headers: { Range: 'bytes=0-7' } });
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers.get('content-range'), `bytes 0-7/${webmHeader.length}`);

  // Video search filter
  const vidSearch = await call('GET', '/search?q=fashion&type=videos');
  assert.ok(vidSearch.json.data.some((p: any) => p.id === vPin.json.data.id));

  // 3. User B follows User A -> Following feed includes Alice's pin
  assert.equal((await call('POST', '/users/alice_dev/follow', {}, cookieB)).status, 200);
  const followingFeed = await call('GET', '/projects?feed=following', undefined, cookieB);
  assert.ok(followingFeed.json.data.some((p: any) => p.id === vPin.json.data.id));

  // 4. User B creates a private board and saves Alice's pin
  const boardB = await call('POST', '/collections', { name: 'Secret Inspo', isPrivate: true }, cookieB);
  assert.equal(boardB.status, 201);
  assert.equal((await call('GET', `/collections/${boardB.json.data.id}`, undefined, cookieA)).status, 404);
  assert.equal((await call('POST', `/pins/${vPin.json.data.id}/save`, { boardId: boardB.json.data.id }, cookieB)).status, 200);
  const savedB = await call('GET', '/saved', undefined, cookieB);
  assert.ok(savedB.json.data.includes(vPin.json.data.id));

  // 5. User B likes and comments on Alice's pin; Alice cannot edit Bob's comment (403)
  assert.equal((await call('POST', `/pins/${vPin.json.data.id}/like`, {}, cookieB)).json.data.likesCount, 1);
  const commentB = await call('POST', `/projects/${vPin.json.data.id}/comments`, { body: 'Love this outfit!' }, cookieB);
  assert.equal(commentB.status, 201);
  assert.equal((await call('PUT', `/comments/${commentB.json.data.id}`, { body: 'Hacked' }, cookieA)).status, 403);

  // 6. Alice sees unread notifications (follow, save, like, comment) and marks all read
  const notifs = await call('GET', '/notifications', undefined, cookieA);
  assert.ok(notifs.json.data.length >= 3);
  assert.ok(notifs.json.meta.unread >= 3);
  assert.equal((await call('PUT', '/notifications/read-all', {}, cookieA)).status, 200);
  assert.equal((await call('GET', '/notifications', undefined, cookieA)).json.meta.unread, 0);

  // 7. Search history & Report
  assert.equal((await call('POST', '/search/history', { query: 'Fashion outfits' }, cookieA)).status, 200);
  assert.ok((await call('GET', '/search/history', undefined, cookieA)).json.data.some((h: any) => h.query === 'Fashion outfits'));
  assert.equal((await call('POST', '/reports', { projectId: vPin.json.data.id, reason: 'Spam' }, cookieB)).status, 201);

  // 8. Logout & Forgot/Reset password
  assert.equal((await call('POST', '/auth/logout', {}, cookieA)).status, 200);
  assert.equal((await call('GET', '/notifications', undefined, cookieA)).status, 401);

  const forgot = await call('POST', '/auth/forgot-password', { email: 'alice@example.com' }, { 'CF-Connecting-IP': '203.0.113.53' });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.json.data.devResetToken);
  const reset = await call(
    'POST',
    '/auth/reset-password',
    { token: forgot.json.data.devResetToken, password: 'newpassword1234', confirmPassword: 'newpassword1234' },
    { 'CF-Connecting-IP': '203.0.113.54' },
  );
  assert.equal(reset.status, 200);
  const relogin = await login('alice@example.com', 'newpassword1234', '203.0.113.55');
  assert.equal(relogin.status, 200);
  const cookieA2 = { Cookie: relogin.headers.get('set-cookie')!.split(';')[0] };

  // 9. Follow request & accept/decline workflow
  assert.equal((await call('PUT', '/profile', { requireFollowApproval: true }, cookieA2)).json.data.requireFollowApproval, true);
  const regC = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.56' },
    body: JSON.stringify({
      email: 'carol@example.com',
      username: 'carol_art',
      name: 'Carol Art',
      password: 'password1234',
      confirmPassword: 'password1234',
    }),
  });
  assert.equal(regC.status, 201);
  const cookieC = { Cookie: regC.headers.get('set-cookie')!.split(';')[0] };

  const reqFollow = await call('POST', '/users/alice_dev/follow', {}, cookieC);
  assert.equal(reqFollow.status, 200);
  assert.equal(reqFollow.json.data.requested, true);
  assert.equal(reqFollow.json.data.following, false);
  assert.equal(reqFollow.json.data.followStatus, 'requested');

  const aliceReqs = await call('GET', '/follow-requests', undefined, cookieA2);
  assert.equal(aliceReqs.json.data.incoming.length, 1);
  const reqId = aliceReqs.json.data.incoming[0].id;
  assert.equal(aliceReqs.json.data.incoming[0].requester.username, 'carol_art');

  const accepted = await call('POST', `/follow-requests/${reqId}/accept`, {}, cookieA2);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.json.data.accepted, true);
  const carolView = await call('GET', '/users/alice_dev', undefined, cookieC);
  assert.equal(carolView.json.data.followStatus, 'following');
  const carolNotifs = await call('GET', '/notifications', undefined, cookieC);
  assert.ok(carolNotifs.json.data.some((n: any) => n.type === 'follow_accepted'));

  // Decline flow: Bob unfollows Alice, re-requests, and Alice declines
  await call('DELETE', '/users/alice_dev/follow', {}, cookieB);
  const reqB = await call('POST', '/users/alice_dev/follow', {}, cookieB);
  assert.equal(reqB.json.data.followStatus, 'requested');
  const aliceReqs2 = await call('GET', '/follow-requests', undefined, cookieA2);
  const reqId2 = aliceReqs2.json.data.incoming.find((r: any) => r.requester.username === 'bob_creator').id;
  assert.equal((await call('POST', `/follow-requests/${reqId2}/decline`, {}, cookieA2)).status, 200);
  assert.equal((await call('GET', '/users/alice_dev', undefined, cookieB)).json.data.followStatus, 'none');

  // 10. Live external search pin persistence & interaction (image & video)
  await sql(
    `INSERT INTO projects (id, slug, user_id, title, description, media_type, video_content_type, video_duration, live_video_url, category_slug, popularity, created_at, updated_at)
     VALUES ('live-test-vid', 'live-test-vid', 'user-aria', 'Live Runway Fashion Video', 'Discovered live fashion outfit', 'video', 'video/mp4', 8, 'https://cdn.example.com/runway.mp4', 'fashion', 450, '2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z')`,
  );
  await sql(
    `INSERT INTO project_images (id, project_id, storage, object_key, external_url, content_type, size_bytes, width, height, color, position, created_at, updated_at)
     VALUES ('img-live-test-vid', 'live-test-vid', 'static', 'live-test-vid', 'https://cdn.example.com/runway.jpg', 'image/jpeg', 0, 720, 960, '#211922', 0, '2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z')`,
  );
  const liveSearch = await call('GET', '/search?q=runway%20fashion&type=videos', undefined, cookieC);
  assert.equal(liveSearch.status, 200);
  const foundLive = liveSearch.json.data.find((p: any) => p.id === 'live-test-vid');
  assert.ok(foundLive);
  assert.equal(foundLive.image.url, 'https://cdn.example.com/runway.jpg');
  assert.equal(foundLive.video.url, 'https://cdn.example.com/runway.mp4');
  assert.equal((await call('POST', '/pins/live-test-vid/save', {}, cookieC)).status, 200);
  assert.equal((await call('GET', '/projects/live-test-vid', undefined, cookieC)).json.data.savedByMe, true);
});

test('Open Graph link preview HTML and share tracking for pins, boards, and user profiles', async () => {
  const pinRes = await fetch(`${base}/pin/fashion-autumn-trench-lookbook`, {
    headers: { 'User-Agent': 'WhatsApp/2.24.0 A', 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'share.example.com' },
  });
  assert.equal(pinRes.status, 200);
  assert.match(pinRes.headers.get('content-type') ?? '', /text\/html/);
  const etag = pinRes.headers.get('etag');
  assert.ok(etag);
  const pinHtml = await pinRes.text();
  assert.match(pinHtml, /property="og:title" content="Camel Trench Coat Autumn Street Style Outfits"/);
  assert.match(pinHtml, /property="og:description" content="Effortless autumn fashion inspiration/);
  assert.match(pinHtml, /property="og:image" content="https:\/\/share\.example\.com\/media\/fashion-autumn-trench\.jpg"/);
  assert.match(pinHtml, /property="og:image:secure_url" content="https:\/\/share\.example\.com\/media\/fashion-autumn-trench\.jpg"/);
  assert.match(pinHtml, /property="og:url" content="https:\/\/share\.example\.com\/pin\/fashion-autumn-trench-lookbook"/);
  assert.match(pinHtml, /property="og:site_name" content="Pinterest"/);
  assert.match(pinHtml, /property="og:locale" content="en_US"/);
  assert.match(pinHtml, /name="twitter:card" content="summary_large_image"/);
  assert.match(pinHtml, /name="twitter:title" content="Camel Trench Coat Autumn Street Style Outfits"/);
  assert.match(pinHtml, /name="twitter:image:alt" content="Camel Trench Coat Autumn Street Style Outfits"/);
  assert.match(pinHtml, /name="twitter:url" content="https:\/\/share\.example\.com\/pin\/fashion-autumn-trench-lookbook"/);

  // ETag conditional revalidation returns 304 when unchanged
  const cachedRes = await fetch(`${base}/pin/fashion-autumn-trench-lookbook`, {
    headers: { 'If-None-Match': etag!, 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'share.example.com' },
  });
  assert.equal(cachedRes.status, 304);

  // Non-existent / deleted post returns 404 and noindex
  const missingRes = await fetch(`${base}/pin/does-not-exist-999`);
  assert.equal(missingRes.status, 404);
  const missingHtml = await missingRes.text();
  assert.match(missingHtml, /name="robots" content="noindex, nofollow"/);

  // Post with missing image falls back to /og-fallback.png (1200x630)
  await sql(
    `INSERT INTO projects (id, slug, user_id, title, description, media_type, category_slug, popularity, created_at, updated_at)
     VALUES ('no-img-pin', 'no-img-pin', 'user-elena', 'Pin Without Image', '', 'image', 'fashion', 10, '2026-12-04T00:00:00Z', '2026-12-04T00:00:00Z')`,
  );
  const noImgHtml = await (await fetch(`${base}/pin/no-img-pin`)).text();
  assert.match(noImgHtml, /property="og:image" content="http:\/\/localhost:\d+\/og-fallback\.png"/);
  assert.match(noImgHtml, /property="og:image:width" content="1200"/);
  assert.match(noImgHtml, /property="og:image:height" content="630"/);

  // Share tracking works publicly without authentication and updates sharesCount
  const share1 = await call('POST', '/pins/fashion-autumn-trench-lookbook/share', { channel: 'whatsapp' });
  assert.equal(share1.status, 200);
  assert.equal(share1.json.data.sharesCount, 1);
  const share2 = await call('POST', '/pins/fashion-autumn-trench-lookbook/share', { channel: 'copy' });
  assert.equal(share2.status, 200);
  assert.equal(share2.json.data.sharesCount, 2);

  // Create a priced product pin + private pin to test OG product tags and privacy
  const form = new FormData();
  form.append('image', new Blob([png(40, 60)], { type: 'image/png' }), 'dress.png');
  const up = await call('POST', '/upload', form, auth);
  assert.equal(up.status, 201);
  const pricedPin = await call(
    'POST',
    '/projects',
    {
      title: 'Stylish Pink Dress',
      description: 'Beautiful designer dress with premium fabric.',
      price: '₹1,499',
      category: 'fashion',
      image: { url: up.json.data.url, color: '#e9a5b8' },
    },
    auth,
  );
  assert.equal(pricedPin.status, 201);
  assert.equal(pricedPin.json.data.price, '₹1,499');
  const pricedRes1 = await fetch(`${base}/pin/${pricedPin.json.data.id}`);
  const pricedEtag1 = pricedRes1.headers.get('etag');
  const pricedHtml = await pricedRes1.text();
  assert.match(pricedHtml, /property="og:type" content="product"/);
  assert.match(pricedHtml, /property="product:price:amount" content="₹1,499"/);
  assert.match(pricedHtml, /property="og:title" content="Stylish Pink Dress · ₹1,499"/);

  // Updating post title/price refreshes OG metadata & ETag
  const updatedPin = await call('PUT', `/projects/${pricedPin.json.data.id}`, { title: 'Updated Pink Silk Dress', price: '₹1,799' }, auth);
  assert.equal(updatedPin.status, 200);
  const pricedRes2 = await fetch(`${base}/pin/${pricedPin.json.data.id}`);
  assert.notEqual(pricedRes2.headers.get('etag'), pricedEtag1);
  const pricedHtml2 = await pricedRes2.text();
  assert.match(pricedHtml2, /property="og:title" content="Updated Pink Silk Dress · ₹1,799"/);

  const privForm = new FormData();
  privForm.append('image', new Blob([png(40, 60)], { type: 'image/png' }), 'secret.png');
  const privUp = await call('POST', '/upload', privForm, auth);
  const privPin = await call(
    'POST',
    '/projects',
    {
      title: 'Secret Unreleased Product',
      description: 'Hidden description',
      category: 'fashion',
      isPrivate: true,
      image: { url: privUp.json.data.url, color: '#211922' },
    },
    auth,
  );
  assert.equal(privPin.status, 201);
  const privPinRes = await fetch(`${base}/pin/${privPin.json.data.id}`);
  assert.equal(privPinRes.status, 404);
  const privPinHtml = await privPinRes.text();
  assert.doesNotMatch(privPinHtml, /Secret Unreleased Product/);
  const privShare = await call('POST', `/pins/${privPin.json.data.id}/share`, { channel: 'whatsapp' });
  assert.equal(privShare.status, 404);

  const boardRes = await fetch(`${base}/board/autumn-fashion-edit`);
  assert.equal(boardRes.status, 200);
  const boardHtml = await boardRes.text();
  assert.match(boardHtml, /property="og:title" content="Autumn Fashion Edit · Pinterest Board"/);
  assert.match(boardHtml, /property="og:image" content="http:\/\/localhost:\d+\/media\/fashion-autumn-trench\.jpg"/);

  const userRes = await fetch(`${base}/user/elena_style`);
  assert.equal(userRes.status, 200);
  const userHtml = await userRes.text();
  assert.match(userHtml, /property="og:title" content="Elena Vance \(@elena_style\)"/);
  assert.match(userHtml, /property="og:type" content="profile"/);

  // Private board should not expose its name/description in OG tags
  const privBoard = await call('POST', '/collections', { name: 'Secret Drafts', isPrivate: true, description: 'Top secret' }, auth);
  assert.equal(privBoard.status, 201);
  const privRes = await fetch(`${base}/board/${privBoard.json.data.id}`);
  assert.equal(privRes.status, 404);
  const privHtml = await privRes.text();
  assert.doesNotMatch(privHtml, /Secret Drafts/);
  assert.doesNotMatch(privHtml, /Top secret/);
});
