import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { deflateSync } from 'node:zlib';

// Isolated storage; set before the app reads its environment.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'folio-test-'));
Object.assign(process.env, {
  NODE_ENV: 'test',
  OWNER_KEY: 'test-owner-key-123',
  MAX_UPLOAD_MB: '1',
  DATA_DIR: path.join(tmp, 'data'),
  UPLOADS_DIR: path.join(tmp, 'uploads'),
});
const uploads = process.env.UPLOADS_DIR!;
const auth = { Authorization: 'Bearer test-owner-key-123' };

let base = '';
let close: () => void;
before(async () => {
  const { createApp } = await import('../src/app.js');
  const server = createApp().listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
after(() => {
  close();
  rmSync(tmp, { recursive: true, force: true });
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
  assert.equal(new Set(all.map((p: any) => p.image.url)).size, all.length);
  for (const p of all) {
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
  assert.equal(cats.length, 8);
  assert.ok(cats.every((c: any) => c.count > 0 && c.image));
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
  assert.equal((await call('GET', '/search?q=qqqzzz')).json.data.length, 0);
  assert.equal((await call('GET', '/search?q=')).json.data.length, 0);
  const scoped = (await call('GET', '/search?q=react&category=saas')).json.data;
  assert.ok(scoped.length && scoped.every((p: any) => p.category === 'saas'));
});

test('search suggestions, idle and typed', async () => {
  const idle = (await call('GET', '/search/suggestions')).json.data;
  assert.ok(idle.popular.length && idle.categories.length === 8);
  const typed = (await call('GET', '/search/suggestions?q=so')).json.data;
  assert.ok(typed.projects.some((p: any) => p.id === 'sona'));
});

test('every write endpoint requires the owner key', async () => {
  const writes: [string, string][] = [
    ['POST', '/projects'], ['PUT', '/projects/sona'], ['DELETE', '/projects/sona'], ['PUT', '/profile'],
    ['POST', '/collections'], ['PUT', '/collections/x'], ['DELETE', '/collections/x'], ['POST', '/upload'],
    ['GET', '/messages'], ['PUT', '/messages/x/read'], ['DELETE', '/messages/x'], ['POST', '/owner/verify'],
  ];
  for (const [m, u] of writes) {
    assert.equal((await call(m, u, m === 'GET' || m === 'DELETE' ? undefined : {})).status, 401, `${m} ${u}`);
  }
  assert.equal((await call('POST', '/owner/verify', {}, { Authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await call('POST', '/owner/verify', {}, auth)).status, 200);
});

test('upload stores a real image under a unique name and reports its size', async () => {
  const a = await upload(png(60, 90), 'image/png', '../../evil.png');
  const b = await upload(png(60, 90), 'image/png', '../../evil.png');
  assert.equal(a.status, 201);
  assert.equal(a.json.data.width, 60);
  assert.equal(a.json.data.height, 90);
  assert.notEqual(a.json.data.url, b.json.data.url);
  assert.match(a.json.data.filename, /^\d+-[0-9a-f-]{36}\.png$/);
  assert.equal((await fetch(base + a.json.data.url)).status, 200);
});

test('upload rejects wrong types, disguised files, oversize and missing files', async () => {
  const count = readdirSync(uploads).length;
  assert.equal((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'image/svg+xml', 'a.svg')).status, 400);
  assert.equal((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'image/png', 'a.png')).status, 400);
  assert.equal((await upload(Buffer.from('<?php echo 1;'), 'image/png', 'a.png')).status, 400);
  assert.equal((await upload(Buffer.from('plain'), 'text/plain', 'a.txt')).status, 400);
  const big = await upload(Buffer.concat([png(10, 10), Buffer.alloc(1.2 * 1024 * 1024)]), 'image/png', 'big.png');
  assert.equal(big.status, 413);
  assert.equal(big.json.error.code, 'FILE_TOO_LARGE');
  assert.equal((await call('POST', '/upload', new FormData(), auth)).status, 400);
  assert.equal(readdirSync(uploads).length, count);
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
  assert.equal(existsSync(path.join(uploads, first.filename)), false);

  const board = (await call('POST', '/collections', { name: 'Holds it', projectIds: [id, 'sona'] }, auth)).json.data;
  assert.equal((await call('DELETE', `/projects/${id}`, undefined, auth)).status, 200);
  assert.equal((await call('GET', `/projects/${id}`)).status, 404);
  assert.equal(existsSync(path.join(uploads, second.filename)), false);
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
