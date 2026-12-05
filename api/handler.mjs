import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SEED_DIR = path.join(ROOT, 'backend', 'seed');
const DIST_HTML_PATH = path.join(ROOT, 'frontend', 'dist', 'index.html');

const FALLBACK_IMAGE_PATH = '/og-fallback.png';
const FALLBACK_IMAGE_WIDTH = 1200;
const FALLBACK_IMAGE_HEIGHT = 630;
const DEFAULT_DESCRIPTION = 'Discover recipes, home ideas, style inspiration and other ideas to try.';
const SESSION_COOKIE = 'pinterest_vercel_session';
const ACCOUNTS_COOKIE = 'pinterest_vercel_accounts';
const LIBRARY_COOKIE = 'pinterest_vercel_library';
const COMMENTS_COOKIE = 'pinterest_vercel_comments';
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(process.env.VERCEL_PROJECT_ID || 'pinterest-vercel-auth-v1').digest('hex');
const BACKEND_URL = (process.env.BACKEND_URL || '').replace(/\/+$/, '');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(SEED_DIR, name), 'utf8'));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function clampText(value, max = 180) {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

function guessImageMime(url) {
  const clean = String(url ?? '').split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function slugify(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function getOrigin(req) {
  const protoHeader = req.headers['x-forwarded-proto'];
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || 'https').split(',')[0].trim();
  const host = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader || 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

function toAbsoluteUrl(origin, raw) {
  if (!raw || /^data:/i.test(raw)) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${origin}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

function resolveImage(origin, rawUrl, width, height, preferThumb = false) {
  let targetUrl = rawUrl;
  let targetW = width;
  let targetH = height;
  if (preferThumb && rawUrl && /^\/media\/([\w.-]+)$/.test(rawUrl) && width > 474) {
    const file = rawUrl.slice('/media/'.length);
    if (!file.startsWith('avatar-') && !file.startsWith('cover-')) {
      targetUrl = `/media/474/${file}`;
      targetW = 474;
      targetH = Math.round((height / width) * 474);
    }
  }
  const abs = toAbsoluteUrl(origin, targetUrl);
  if (abs) {
    return {
      image: abs,
      imageWidth: targetW > 0 ? targetW : FALLBACK_IMAGE_WIDTH,
      imageHeight: targetH > 0 ? targetH : FALLBACK_IMAGE_HEIGHT,
    };
  }
  return {
    image: `${origin}${FALLBACK_IMAGE_PATH}`,
    imageWidth: FALLBACK_IMAGE_WIDTH,
    imageHeight: FALLBACK_IMAGE_HEIGHT,
  };
}

function buildEtag(meta, pathname) {
  const raw = meta
    ? `${meta.canonicalUrl}|${meta.version ?? ''}|${meta.ogTitle}|${meta.description}|${meta.image}`
    : `not-found|${pathname}`;
  return `"og-${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`;
}

function buildMetaTags(meta) {
  const mime = guessImageMime(meta.image);
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="Pinterest" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:type" content="${escapeHtml(meta.type)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    ...(meta.image.startsWith('https://') ? [`<meta property="og:image:secure_url" content="${escapeHtml(meta.image)}" />`] : []),
    `<meta property="og:image:type" content="${mime}" />`,
    `<meta property="og:image:width" content="${meta.imageWidth}" />`,
    `<meta property="og:image:height" content="${meta.imageHeight}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(meta.ogTitle)}" />`,
    ...(meta.price ? [`<meta property="product:price:amount" content="${escapeHtml(meta.price)}" />`] : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(meta.ogTitle)}" />`,
    `<meta name="twitter:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
  ];
  return tags.join('\n    ');
}

function stripStaticMeta(html) {
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+(?:name|property)=["'](?:description|og:[^"']+|twitter:[^"']+|robots)["'][^>]*>/gi, '')
    .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '');
}

function injectHead(html, headTags) {
  const cleaned = stripStaticMeta(html);
  if (/<meta\s+charset=["'][^"']+["'][^>]*>/i.test(cleaned)) {
    return cleaned.replace(/(<meta\s+charset=["'][^"']+["'][^>]*>)/i, `$1\n    ${headTags}`);
  }
  if (/<\/head>/i.test(cleaned)) {
    return cleaned.replace(/<\/head>/i, `    ${headTags}\n  </head>`);
  }
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8" />${headTags}</head><body><div id="root"></div></body></html>`;
}

const FALLBACK_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="description" content="${escapeHtml(DEFAULT_DESCRIPTION)}" />
    <title>Pinterest</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

function readDistHtml() {
  try {
    if (fs.existsSync(DIST_HTML_PATH)) return fs.readFileSync(DIST_HTML_PATH, 'utf8');
  } catch {
    // Fallback if dist HTML isn't built locally.
  }
  return FALLBACK_HTML;
}

// --- Built-in Seed Store for standalone 1-click Vercel deployment ---
function createStore() {
  const seedUsers = readJson('users.json');
  const seedCategories = readJson('categories.json');
  const seedProjects = readJson('projects.json');
  const seedDiscovery = readJson('discovery_pins.json');
  const seedCollections = readJson('collections.json');
  const seedProfile = readJson('profile.json');

  const users = seedUsers.map((u) => ({
    id: u.id,
    email: u.email,
    username: u.username,
    name: u.name,
    role: u.role ?? 'user',
    bio: u.bio ?? '',
    avatarUrl: u.avatarUrl ?? null,
    coverUrl: u.coverUrl ?? null,
    website: u.website ?? null,
    socials: u.socials ?? [],
    interests: u.interests ?? [],
    requireFollowApproval: Boolean(u.requireFollowApproval),
    followers: u.followers ?? 0,
    following: u.following ?? 0,
    baseFollowers: u.followers ?? 0,
    baseFollowing: u.following ?? 0,
    passwordHash: null,
    createdAt: '2026-11-20T09:00:00.000Z',
  }));

  const userById = (id) => users.find((u) => u.id === id) ?? null;
  const toCreator = (u) => (u ? { id: u.id, username: u.username, name: u.name, avatarUrl: u.avatarUrl } : null);

  const rawPins = [...seedDiscovery, ...seedProjects];
  const seenIds = new Set();
  const projects = [];
  for (const raw of rawPins) {
    if (seenIds.has(raw.id)) continue;
    seenIds.add(raw.id);
    const userId = raw.userId || 'user-saurav';
    const image = raw.image ?? { url: '/og-fallback.png', width: 800, height: 1000, color: '#e5e5e0' };
    projects.push({
      id: raw.id,
      slug: raw.slug || raw.id,
      userId,
      creator: toCreator(userById(userId)),
      title: raw.title,
      description: raw.description ?? '',
      mediaType: raw.mediaType ?? 'image',
      image,
      images: [image],
      video: raw.video ?? null,
      category: raw.category,
      tags: raw.tags ?? [],
      websiteUrl: raw.websiteUrl ?? null,
      githubUrl: raw.githubUrl ?? null,
      demoUrl: raw.demoUrl ?? null,
      price: raw.price ?? null,
      featured: Boolean(raw.featured),
      isPrivate: Boolean(raw.isPrivate),
      popularity: raw.popularity ?? 100,
      likesCount: 0,
      savesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      createdAt: raw.createdAt ?? '2026-12-01T00:00:00.000Z',
      updatedAt: raw.updatedAt ?? raw.createdAt ?? '2026-12-01T00:00:00.000Z',
    });
  }

  const collections = [
    ...seedCollections.map((c) => ({
      id: c.id,
      userId: 'user-saurav',
      creator: toCreator(userById('user-saurav')),
      name: c.name,
      description: c.description ?? '',
      isPrivate: false,
      coverUrl: null,
      projectIds: [...(c.projectIds ?? [])],
      createdAt: c.createdAt ?? '2026-11-20T09:00:00.000Z',
      updatedAt: c.updatedAt ?? '2026-11-20T09:00:00.000Z',
    })),
    {
      id: 'autumn-fashion-edit',
      userId: 'user-elena',
      creator: toCreator(userById('user-elena')),
      name: 'Autumn Fashion Edit',
      description: 'Trench coats, Korean street style, and cozy winter layers.',
      isPrivate: false,
      coverUrl: null,
      projectIds: ['fashion-autumn-trench-lookbook', 'fashion-korean-street-look', 'fashion-winter-layering-guide', 'fashion-street-editorial-video'],
      createdAt: '2026-12-03T06:00:00.000Z',
      updatedAt: '2026-12-03T06:00:00.000Z',
    },
    {
      id: 'garden-wedding-inspo',
      userId: 'user-flora',
      creator: toCreator(userById('user-flora')),
      name: 'Garden Wedding Inspo',
      description: 'Floral arches, bridal bouquets, soft glam makeup, and invitations.',
      isPrivate: false,
      coverUrl: null,
      projectIds: ['wedding-garden-floral-arch', 'wedding-bridal-peony-bouquet', 'wedding-soft-bridal-makeup', 'wedding-ceremony-video-reel'],
      createdAt: '2026-12-03T06:00:00.000Z',
      updatedAt: '2026-12-03T06:00:00.000Z',
    },
  ];

  return {
    users,
    categories: seedCategories,
    projects,
    collections,
    profile: seedProfile,
    likesByUser: new Map(),
    savesByUser: new Map(),
    followsByUser: new Map(),
    comments: [],
    notificationsByUser: new Map(),
    searchHistoryByUser: new Map(),
    messages: [],
    uploads: new Map(),
    userById,
    toCreator,
  };
}

const store = createStore();

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(pw, salt, 32).toString('hex');
  return `${salt}:${key}`;
}

function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expected] = stored.split(':');
  const actual = crypto.scryptSync(pw, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}

function signToken(dataObj, maxAgeSec = 60 * 60 * 24 * 30) {
  const payload = Buffer.from(JSON.stringify({ ...dataObj, exp: Date.now() + maxAgeSec * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function makeCookie(name, value, maxAgeSec, isHttps) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps ? '; Secure' : ''}`;
}

function isHttpsReq(req) {
  const proto = req.headers['x-forwarded-proto'];
  const val = (Array.isArray(proto) ? proto[0] : proto || '').split(',')[0].trim();
  return val === 'https';
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function stripDataUrl(val) {
  return typeof val === 'string' && val.startsWith('data:') ? null : (val ?? null);
}

function hydrateFromCookies(req) {
  const cookies = parseCookies(req);
  const accToken = verifyToken(cookies[ACCOUNTS_COOKIE]);
  if (Array.isArray(accToken?.users)) {
    for (const u of accToken.users) {
      if (!u?.id || !u?.email || !u?.username) continue;
      const idx = store.users.findIndex((x) => x.id === u.id || x.email.toLowerCase() === String(u.email).toLowerCase());
      if (idx >= 0) {
        const existing = store.users[idx];
        store.users[idx] = {
          ...existing,
          ...u,
          avatarUrl: u.avatarUrl !== undefined ? (u.avatarUrl ?? (existing.avatarUrl?.startsWith('/media/') ? existing.avatarUrl : null)) : existing.avatarUrl ?? null,
          coverUrl: u.coverUrl !== undefined ? (u.coverUrl ?? (existing.coverUrl?.startsWith('/media/') ? existing.coverUrl : null)) : existing.coverUrl ?? null,
          baseFollowers: existing.baseFollowers ?? u.baseFollowers ?? u.followers ?? 0,
          baseFollowing: existing.baseFollowing ?? u.baseFollowing ?? u.following ?? 0,
        };
      } else {
        store.users.push({
          ...u,
          baseFollowers: u.baseFollowers ?? u.followers ?? 0,
          baseFollowing: u.baseFollowing ?? u.following ?? 0,
        });
      }
    }
  }

  const sess = verifyToken(cookies[SESSION_COOKIE]);
  let viewer = sess?.uid ? store.userById(String(sess.uid)) : null;
  if (!viewer && sess?.uid && sess?.username) {
    viewer = {
      id: String(sess.uid),
      email: String(sess.email || `${sess.username}@pinterest.local`),
      username: String(sess.username),
      name: String(sess.name || sess.username),
      role: sess.role === 'admin' ? 'admin' : 'user',
      bio: '',
      avatarUrl: null,
      coverUrl: null,
      website: null,
      socials: [],
      interests: [],
      requireFollowApproval: false,
      followers: 0,
      following: 0,
      baseFollowers: 0,
      baseFollowing: 0,
      passwordHash: null,
      createdAt: new Date().toISOString(),
    };
    store.users.push(viewer);
  }

  const libToken = verifyToken(cookies[LIBRARY_COOKIE]);
  if (viewer && libToken?.uid === viewer.id) {
    if (Array.isArray(libToken.savedIds)) {
      store.savesByUser.set(viewer.id, new Set(libToken.savedIds));
    }
    if (Array.isArray(libToken.likedIds)) {
      store.likesByUser.set(viewer.id, new Set(libToken.likedIds));
    }
    if (Array.isArray(libToken.followingIds)) {
      store.followsByUser.set(viewer.id, new Set(libToken.followingIds));
    }
    if (Array.isArray(libToken.boards)) {
      for (const b of libToken.boards) {
        if (!b?.id) continue;
        const idx = store.collections.findIndex((x) => x.id === b.id);
        const hydrated = { ...b, userId: viewer.id, creator: store.toCreator(viewer) };
        if (idx >= 0) store.collections[idx] = hydrated;
        else store.collections.unshift(hydrated);
      }
    }
  }

  const cmtToken = verifyToken(cookies[COMMENTS_COOKIE]);
  if (Array.isArray(cmtToken?.comments)) {
    for (const c of cmtToken.comments) {
      if (!c?.id || !c?.projectId || !c?.body) continue;
      const authorUser = store.userById(c.userId);
      const hydrated = {
        ...c,
        author: store.toCreator(authorUser) ?? c.author ?? { id: c.userId, username: 'user', name: 'User', avatarUrl: null },
      };
      const idx = store.comments.findIndex((x) => x.id === c.id);
      if (idx >= 0) store.comments[idx] = hydrated;
      else store.comments.push(hydrated);
    }
  }
  return { cookies, viewer };
}

function buildAccountsCookie(req, user) {
  const cookies = parseCookies(req);
  const prev = verifyToken(cookies[ACCOUNTS_COOKIE]);
  const list = Array.isArray(prev?.users) ? [...prev.users] : [];
  const { baseFollowers: _bf, baseFollowing: _bf2, ...rest } = user;
  const cleanUser = {
    ...rest,
    bio: String(rest.bio ?? '').slice(0, 240),
    avatarUrl: stripDataUrl(rest.avatarUrl),
    coverUrl: stripDataUrl(rest.coverUrl),
    socials: Array.isArray(rest.socials) ? rest.socials.slice(0, 5) : [],
  };
  const idx = list.findIndex((x) => x.id === cleanUser.id || x.email.toLowerCase() === cleanUser.email.toLowerCase());
  if (idx >= 0) list.splice(idx, 1);
  list.push(cleanUser);
  let trimmed = list.slice(-3);
  let token = signToken({ users: trimmed }, 60 * 60 * 24 * 365);
  while (trimmed.length > 1 && encodeURIComponent(token).length > 3200) {
    trimmed = trimmed.slice(1);
    token = signToken({ users: trimmed }, 60 * 60 * 24 * 365);
  }
  if (encodeURIComponent(token).length > 3200 && trimmed.length === 1) {
    trimmed = [{ ...cleanUser, bio: cleanUser.bio.slice(0, 80), socials: cleanUser.socials.slice(0, 2) }];
    token = signToken({ users: trimmed }, 60 * 60 * 24 * 365);
  }
  return makeCookie(ACCOUNTS_COOKIE, token, 60 * 60 * 24 * 365, isHttpsReq(req));
}

function buildLibraryCookie(req, userId) {
  let savedIds = [...(store.savesByUser.get(userId) ?? [])].slice(0, 60);
  let likedIds = [...(store.likesByUser.get(userId) ?? [])].slice(0, 60);
  const followingIds = [...(store.followsByUser.get(userId) ?? [])].slice(0, 80);
  let boards = store.collections
    .filter((b) => b.userId === userId)
    .slice(0, 12)
    .map(({ id, name, description, isPrivate, coverUrl, projectIds, createdAt, updatedAt }) => ({
      id,
      name,
      description: String(description ?? '').slice(0, 100),
      isPrivate,
      coverUrl: stripDataUrl(coverUrl),
      projectIds: projectIds.slice(0, 20),
      createdAt,
      updatedAt,
    }));
  let token = signToken({ uid: userId, savedIds, likedIds, followingIds, boards }, 60 * 60 * 24 * 365);
  while (encodeURIComponent(token).length > 3200) {
    if (boards.length > 0 && boards.some((b) => b.projectIds.length > 5)) {
      boards = boards.map((b) => ({ ...b, projectIds: b.projectIds.slice(0, Math.floor(b.projectIds.length / 2)) }));
    } else if (savedIds.length > 15 || likedIds.length > 15) {
      savedIds = savedIds.slice(0, Math.floor(savedIds.length / 2));
      likedIds = likedIds.slice(0, Math.floor(likedIds.length / 2));
    } else if (boards.length > 3) {
      boards = boards.slice(0, Math.floor(boards.length / 2));
    } else {
      break;
    }
    token = signToken({ uid: userId, savedIds, likedIds, followingIds, boards }, 60 * 60 * 24 * 365);
  }
  return makeCookie(
    LIBRARY_COOKIE,
    token,
    60 * 60 * 24 * 365,
    isHttpsReq(req),
  );
}

function buildCommentsCookie(req) {
  const compact = store.comments.slice(-25).map((c) => ({
    id: c.id,
    projectId: c.projectId,
    userId: c.userId,
    parentId: c.parentId ?? null,
    body: String(c.body).slice(0, 400),
    author: {
      id: c.author?.id ?? c.userId,
      username: c.author?.username ?? 'user',
      name: c.author?.name ?? 'User',
      avatarUrl: stripDataUrl(c.author?.avatarUrl),
    },
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  }));
  let list = compact;
  let token = signToken({ comments: list }, 60 * 60 * 24 * 90);
  while (list.length > 1 && encodeURIComponent(token).length > 3500) {
    list = list.slice(1);
    token = signToken({ comments: list }, 60 * 60 * 24 * 90);
  }
  return makeCookie(COMMENTS_COOKIE, token, 60 * 60 * 24 * 90, isHttpsReq(req));
}

function computeFollowersCount(u) {
  let extra = 0;
  for (const [, set] of store.followsByUser) {
    if (set.has(u.id)) extra += 1;
  }
  return (u.baseFollowers ?? u.followers ?? 0) + extra;
}

function computeFollowingCount(u) {
  const set = store.followsByUser.get(u.id);
  return (u.baseFollowing ?? u.following ?? 0) + (set ? set.size : 0);
}

function hydrateUserView(u, viewerId) {
  const followingSet = viewerId ? store.followsByUser.get(viewerId) : null;
  const isFollowing = Boolean(followingSet?.has(u.id));
  const { passwordHash: _pw, baseFollowers: _bf, baseFollowing: _bf2, ...safe } = u;
  return {
    ...safe,
    followers: computeFollowersCount(u),
    following: computeFollowingCount(u),
    isFollowing,
    followStatus: isFollowing ? 'following' : 'none',
    pinsCount: store.projects.filter((p) => p.userId === u.id && (!p.isPrivate || u.id === viewerId)).length,
    boardsCount: store.collections.filter((b) => b.userId === u.id && (!b.isPrivate || u.id === viewerId)).length,
  };
}

function readImageDimensions(buf, mime) {
  try {
    if (mime === 'image/png' && buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG') {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (mime === 'image/gif' && buf.length >= 10 && buf.toString('ascii', 0, 3) === 'GIF') {
      return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    }
    if (mime === 'image/webp' && buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8 ' && buf.length >= 30) {
        return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      }
      if (chunk === 'VP8L' && buf.length >= 25) {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (chunk === 'VP8X' && buf.length >= 30) {
        return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      }
    }
    if (mime === 'image/jpeg' || (buf[0] === 0xff && buf[1] === 0xd8)) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
          i += 2;
          continue;
        }
        const len = buf.readUInt16BE(i + 2);
        if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
          if (i + 8 < buf.length) {
            return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
          }
        }
        if (len < 2) break;
        i += 2 + len;
      }
    }
  } catch {
    // fallback
  }
  return { width: 800, height: 1000 };
}

function publicUserView(u) {
  if (!u) return null;
  const { passwordHash: _pw, baseFollowers: _bf, baseFollowing: _bf2, ...safe } = u;
  return {
    ...safe,
    followers: computeFollowersCount(u),
    following: computeFollowingCount(u),
  };
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Vercel-Stateless': '1',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

const ok = (res, data, meta, status = 200, headers = {}) => sendJson(res, status, meta ? { success: true, data, meta } : { success: true, data }, headers);
const fail = (res, status, code, message, details) =>
  sendJson(res, status, { success: false, error: details ? { code, message, details } : { code, message } });

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const raw = await readRawBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    return {};
  }
}

function hydratePin(p, viewerId) {
  const likes = viewerId ? store.likesByUser.get(viewerId) : null;
  const saves = viewerId ? store.savesByUser.get(viewerId) : null;
  return {
    ...p,
    likedByMe: likes ? likes.has(p.id) : false,
    savedByMe: saves ? saves.has(p.id) : false,
  };
}

function findVisiblePin(idOrSlug, viewerId) {
  const p = store.projects.find((x) => x.id === idOrSlug || x.slug === idOrSlug);
  if (!p || (p.isPrivate && p.userId !== viewerId)) return null;
  return p;
}

async function resolveOgFromLocal(pathname, origin) {
  const pinMatch = pathname.match(/^\/pin\/([^/]+)\/?$/);
  if (pinMatch) {
    const key = decodeURIComponent(pinMatch[1]);
    const pin = findVisiblePin(key, null);
    if (!pin) return null;
    const creator = pin.creator ? ` by ${pin.creator.name}` : '';
    const pricePrefix = pin.price ? `${pin.price} · ` : '';
    const rawDescription = pin.description?.trim() || `Discover ${pin.title}${creator} on Pinterest.`;
    const description = clampText(`${pricePrefix}${rawDescription}`);
    const media = resolveImage(origin, pin.image?.url, pin.image?.width, pin.image?.height, true);
    return {
      title: `${pin.title}${pin.price ? ` (${pin.price})` : ''} | Pinterest`,
      ogTitle: pin.price ? `${pin.title} · ${pin.price}` : pin.title,
      description,
      ...media,
      type: pin.price ? 'product' : 'article',
      canonicalUrl: `${origin}/pin/${encodeURIComponent(pin.id)}`,
      price: pin.price,
      version: pin.updatedAt,
    };
  }

  const boardMatch = pathname.match(/^\/board\/([^/]+)\/?$/);
  if (boardMatch) {
    const id = decodeURIComponent(boardMatch[1]);
    const board = store.collections.find((b) => b.id === id);
    if (!board || board.isPrivate) return null;
    let coverUrl = board.coverUrl;
    let width;
    let height;
    if (!coverUrl && board.projectIds[0]) {
      const firstPin = findVisiblePin(board.projectIds[0], null);
      if (firstPin) {
        coverUrl = firstPin.image?.url ?? null;
        width = firstPin.image?.width;
        height = firstPin.image?.height;
      }
    }
    const countLabel = `${board.projectIds.length} ${board.projectIds.length === 1 ? 'Pin' : 'Pins'}`;
    const byline = board.creator ? ` by ${board.creator.name}` : '';
    const description = clampText(board.description || `${countLabel}${byline} on Pinterest.`);
    const media = resolveImage(origin, coverUrl, width, height, true);
    return {
      title: `${board.name} | Pinterest`,
      ogTitle: `${board.name} · Pinterest Board`,
      description,
      ...media,
      type: 'website',
      canonicalUrl: `${origin}/board/${encodeURIComponent(board.id)}`,
      version: board.updatedAt,
    };
  }

  const userMatch = pathname.match(/^\/user\/([^/]+)(?:\/(?:pins|boards))?\/?$/);
  if (userMatch) {
    const username = decodeURIComponent(userMatch[1]).toLowerCase();
    const user = store.users.find((u) => u.username.toLowerCase() === username);
    if (!user) return null;
    const description = clampText(user.bio || `See what ${user.name} (@${user.username}) has discovered on Pinterest.`);
    const media = resolveImage(origin, user.avatarUrl || user.coverUrl, 400, 400);
    return {
      title: `${user.name} (@${user.username}) | Pinterest`,
      ogTitle: `${user.name} (@${user.username})`,
      description,
      ...media,
      type: 'profile',
      canonicalUrl: `${origin}/user/${encodeURIComponent(user.username)}`,
    };
  }

  const exploreCatMatch = pathname.match(/^\/explore\/([^/]+)\/?$/);
  if (exploreCatMatch) {
    const slug = decodeURIComponent(exploreCatMatch[1]).toLowerCase();
    const cat = store.categories.find((c) => c.slug.toLowerCase() === slug);
    if (!cat) return null;
    const pins = store.projects.filter((p) => !p.isPrivate && p.category === cat.slug);
    const cover = store.projects.find((p) => p.id === cat.coverProjectId) ?? pins[0];
    const media = resolveImage(origin, cover?.image?.url, cover?.image?.width, cover?.image?.height, true);
    return {
      title: `${cat.name} | Pinterest`,
      ogTitle: `${cat.name} ideas on Pinterest`,
      description: clampText(`Explore ${pins.length} ${cat.name} Pins, photos, and inspiration on Pinterest.`),
      ...media,
      type: 'website',
      canonicalUrl: `${origin}/explore/${encodeURIComponent(cat.slug)}`,
    };
  }

  if (/^\/explore\/?$/.test(pathname)) {
    const topPin = store.projects.find((p) => !p.isPrivate);
    const media = resolveImage(origin, topPin?.image?.url, topPin?.image?.width, topPin?.image?.height, true);
    return {
      title: 'Explore | Pinterest',
      ogTitle: 'Stay inspired on Pinterest',
      description: clampText('Browse categories, trending videos, featured boards, and creative inspiration.'),
      ...media,
      type: 'website',
      canonicalUrl: `${origin}/explore`,
    };
  }

  return null;
}

async function resolveOgFromRemote(pathname, origin) {
  const pinMatch = pathname.match(/^\/pin\/([^/]+)\/?$/);
  if (pinMatch) {
    const key = encodeURIComponent(decodeURIComponent(pinMatch[1]));
    let res = await fetch(`${BACKEND_URL}/api/projects/${key}`);
    if (!res.ok) res = await fetch(`${BACKEND_URL}/api/projects/slug/${key}`);
    if (!res.ok) return null;
    const json = await res.json();
    const pin = json?.data;
    if (!pin || pin.isPrivate) return null;
    const creator = pin.creator ? ` by ${pin.creator.name}` : '';
    const pricePrefix = pin.price ? `${pin.price} · ` : '';
    const rawDescription = pin.description?.trim() || `Discover ${pin.title}${creator} on Pinterest.`;
    const imgRaw = pin.image?.url?.startsWith('/uploads/') ? `${BACKEND_URL}${pin.image.url}` : pin.image?.url;
    const media = resolveImage(origin, imgRaw, pin.image?.width, pin.image?.height);
    return {
      title: `${pin.title}${pin.price ? ` (${pin.price})` : ''} | Pinterest`,
      ogTitle: pin.price ? `${pin.title} · ${pin.price}` : pin.title,
      description: clampText(`${pricePrefix}${rawDescription}`),
      ...media,
      type: pin.price ? 'product' : 'article',
      canonicalUrl: `${origin}/pin/${encodeURIComponent(pin.id)}`,
      price: pin.price,
      version: pin.updatedAt,
    };
  }

  const boardMatch = pathname.match(/^\/board\/([^/]+)\/?$/);
  if (boardMatch) {
    const id = encodeURIComponent(decodeURIComponent(boardMatch[1]));
    const res = await fetch(`${BACKEND_URL}/api/collections/${id}`);
    if (!res.ok) return null;
    const board = (await res.json())?.data;
    if (!board || board.isPrivate) return null;
    const media = resolveImage(origin, board.coverUrl, 1200, 630);
    return {
      title: `${board.name} | Pinterest`,
      ogTitle: `${board.name} · Pinterest Board`,
      description: clampText(board.description || `${board.projectIds?.length ?? 0} Pins on Pinterest.`),
      ...media,
      type: 'website',
      canonicalUrl: `${origin}/board/${encodeURIComponent(board.id)}`,
      version: board.updatedAt,
    };
  }

  const userMatch = pathname.match(/^\/user\/([^/]+)(?:\/(?:pins|boards))?\/?$/);
  if (userMatch) {
    const username = encodeURIComponent(decodeURIComponent(userMatch[1]));
    const res = await fetch(`${BACKEND_URL}/api/users/${username}`);
    if (!res.ok) return null;
    const user = (await res.json())?.data;
    if (!user) return null;
    const media = resolveImage(origin, user.avatarUrl || user.coverUrl, 400, 400);
    return {
      title: `${user.name} (@${user.username}) | Pinterest`,
      ogTitle: `${user.name} (@${user.username})`,
      description: clampText(user.bio || `See what ${user.name} (@${user.username}) has discovered on Pinterest.`),
      ...media,
      type: 'profile',
      canonicalUrl: `${origin}/user/${encodeURIComponent(user.username)}`,
    };
  }
  return null;
}

async function handlePreviewHtml(req, res, pathname) {
  const origin = getOrigin(req);
  const meta = BACKEND_URL
    ? await resolveOgFromRemote(pathname, origin).catch(() => null)
    : await resolveOgFromLocal(pathname, origin).catch(() => null);
  const etag = buildEtag(meta, pathname);
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': meta ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400' : 'no-store',
    ETag: etag,
  };
  if (meta && req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  const baseHtml = readDistHtml();
  const headTags = meta
    ? buildMetaTags(meta)
    : `<title>Not found | Pinterest</title>\n    <meta name="description" content="${escapeHtml(DEFAULT_DESCRIPTION)}" />\n    <meta name="robots" content="noindex, nofollow" />`;
  const html = injectHead(baseHtml, headTags);
  res.writeHead(meta ? 200 : 404, headers);
  res.end(req.method === 'HEAD' ? undefined : html);
}

async function proxyToBackend(req, res, pathname, search) {
  const target = `${BACKEND_URL}${pathname}${search}`;
  const fwdHeaders = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.toLowerCase() === 'host' || v === undefined) continue;
    fwdHeaders[k] = Array.isArray(v) ? v.join(', ') : v;
  }
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const body = hasBody ? await readRawBody(req) : undefined;
  const upstream = await fetch(target, { method: req.method, headers: fwdHeaders, body });
  const respHeaders = {};
  upstream.headers.forEach((v, k) => {
    if (k.toLowerCase() !== 'content-encoding' && k.toLowerCase() !== 'transfer-encoding') {
      respHeaders[k] = v;
    }
  });
  res.writeHead(upstream.status, respHeaders);
  res.end(Buffer.from(await upstream.arrayBuffer()));
}

export default async function handler(req, res) {
  const parsed = new URL(req.url || '/', 'http://localhost');
  const rawPath = parsed.searchParams.get('__path');
  const pathname = rawPath ? (rawPath.startsWith('/') ? rawPath : `/${rawPath}`) : parsed.pathname;
  parsed.searchParams.delete('__path');
  const qs = parsed.searchParams.toString();
  const search = qs ? `?${qs}` : '';

  if (['GET', 'HEAD'].includes(req.method) && /^\/(?:pin|board|user|explore)(?:\/|$)/.test(pathname)) {
    return handlePreviewHtml(req, res, pathname);
  }

  if (BACKEND_URL && (pathname.startsWith('/api/') || pathname.startsWith('/uploads/'))) {
    return proxyToBackend(req, res, pathname, search);
  }

  // Uploaded media retrieval
  const uploadMatch = pathname.match(/^\/uploads\/([^/]+)$/);
  if (uploadMatch && req.method === 'GET') {
    const file = store.uploads.get(decodeURIComponent(uploadMatch[1]));
    if (!file) return fail(res, 404, 'NOT_FOUND', 'File not found');
    res.writeHead(200, { 'Content-Type': file.contentType, 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.end(file.buffer);
    return;
  }

  const { viewer } = hydrateFromCookies(req);
  const viewerId = viewer?.id ?? null;

  // --- Health ---
  if (pathname === '/api/health' && req.method === 'GET') {
    return ok(res, { status: 'ok' });
  }

  // --- Auth ---
  if (pathname === '/api/auth/providers' && req.method === 'GET') {
    return ok(res, { googleEnabled: false, googleClientId: '' });
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const safeUser = publicUserView(viewer);
    return ok(res, {
      user: safeUser,
      admin: safeUser?.role === 'admin' ? { id: safeUser.id, username: safeUser.username } : null,
    });
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const username = String(body.username || '').trim();
    const name = String(body.name || username || 'User').trim();
    const password = String(body.password || '');
    if (!email || !username || password.length < 8) {
      return fail(res, 400, 'VALIDATION_ERROR', 'Provide valid email, username, and 8+ char password');
    }
    if (store.users.some((u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username.toLowerCase())) {
      return fail(res, 409, 'CONFLICT', 'Email or username is already registered');
    }
    const user = {
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      email,
      username,
      name,
      role: 'user',
      bio: '',
      avatarUrl: null,
      coverUrl: null,
      website: null,
      socials: [],
      interests: Array.isArray(body.interests) ? body.interests : [],
      requireFollowApproval: Boolean(body.requireFollowApproval),
      followers: 0,
      following: 0,
      baseFollowers: 0,
      baseFollowing: 0,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    const https = isHttpsReq(req);
    const sessionCookie = makeCookie(
      SESSION_COOKIE,
      signToken({ uid: user.id, email: user.email, username: user.username, name: user.name, role: user.role }, 60 * 60 * 24 * 30),
      60 * 60 * 24 * 30,
      https,
    );
    const accountsCookie = buildAccountsCookie(req, user);
    return ok(res, { user: publicUserView(user), admin: null }, undefined, 201, {
      'Set-Cookie': [sessionCookie, accountsCookie],
    });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const ident = String(body.identifier || body.username || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const rememberMe = body.rememberMe !== false;
    const user = store.users.find((u) => u.email.toLowerCase() === ident || u.username.toLowerCase() === ident);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return fail(res, 401, 'UNAUTHORIZED', 'Invalid email/username or password');
    }
    const maxAge = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
    const https = isHttpsReq(req);
    const sessionCookie = makeCookie(
      SESSION_COOKIE,
      signToken({ uid: user.id, email: user.email, username: user.username, name: user.name, role: user.role }, maxAge),
      maxAge,
      https,
    );
    const accountsCookie = buildAccountsCookie(req, user);
    return ok(res, { user: publicUserView(user), admin: null }, undefined, 200, {
      'Set-Cookie': [sessionCookie, accountsCookie],
    });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    return ok(res, { ok: true }, undefined, 200, {
      'Set-Cookie': makeCookie(SESSION_COOKIE, '', 0, isHttpsReq(req)),
    });
  }

  if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const user = store.users.find((u) => u.email.toLowerCase() === email);
    const resetToken = user ? signToken({ resetUid: user.id }, 60 * 15) : undefined;
    return ok(res, { sent: true, ...(resetToken ? { resetToken } : {}) });
  }

  if (pathname === '/api/auth/reset-password' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const parsedReset = verifyToken(String(body.token || ''));
    const password = String(body.password || '');
    const user = parsedReset?.resetUid ? store.userById(String(parsedReset.resetUid)) : null;
    if (!user || password.length < 8) {
      return fail(res, 400, 'BAD_REQUEST', 'Invalid or expired reset token');
    }
    user.passwordHash = hashPassword(password);
    const https = isHttpsReq(req);
    const sessionCookie = makeCookie(
      SESSION_COOKIE,
      signToken({ uid: user.id, email: user.email, username: user.username, name: user.name, role: user.role }, 60 * 60 * 24 * 30),
      60 * 60 * 24 * 30,
      https,
    );
    const accountsCookie = buildAccountsCookie(req, user);
    return ok(res, { user: publicUserView(user), admin: null }, undefined, 200, {
      'Set-Cookie': [sessionCookie, accountsCookie],
    });
  }

  const summarizeCategory = (c) => {
    const pins = store.projects.filter((p) => !p.isPrivate && p.category === c.slug);
    const cover = store.projects.find((p) => p.id === c.coverProjectId) ?? pins[0];
    return {
      slug: c.slug,
      name: c.name,
      count: pins.length,
      image: cover ? { url: cover.image.url, width: cover.image.width, height: cover.image.height, color: cover.image.color } : null,
    };
  };

  // --- Categories & Tags ---
  if (pathname === '/api/categories' && req.method === 'GET') {
    return ok(res, store.categories.map(summarizeCategory));
  }

  if (pathname === '/api/tags' && req.method === 'GET') {
    const counts = new Map();
    for (const p of store.projects) {
      if (p.isPrivate) continue;
      for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    const list = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 18)
      .map(([name, count]) => ({ name, count }));
    return ok(res, list);
  }

  // --- Projects (Pins) ---
  if (pathname === '/api/projects' && req.method === 'GET') {
    const sp = parsed.searchParams;
    const page = Math.max(1, Number(sp.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(sp.get('limit')) || 12));
    const category = sp.get('category') || '';
    const tag = sp.get('tag') || '';
    const featured = sp.get('featured');
    const mediaType = sp.get('mediaType') || '';
    const userId = sp.get('userId') || '';
    const username = sp.get('username') || '';
    const q = (sp.get('q') || '').trim().toLowerCase();
    const idsParam = sp.get('ids');
    const ids = idsParam ? idsParam.split(',').filter(Boolean) : null;
    const feed = sp.get('feed');
    const sort = sp.get('sort') || (feed === 'trending' ? 'trending' : feed === 'explore' ? 'explore' : 'for-you');

    let items = store.projects.filter((p) => !p.isPrivate || p.userId === viewerId);
    if (feed === 'following') {
      const followedIds = viewer ? [...(store.followsByUser.get(viewer.id) ?? [])] : [];
      items = items.filter((p) => followedIds.includes(p.userId));
    } else if (feed === 'for-you' && !category && !q && !tag && !userId && !username && viewer?.interests?.length) {
      const prefSet = new Set(viewer.interests);
      const matching = items.filter((p) => prefSet.has(p.category));
      if (matching.length) items = matching;
    }
    if (category) items = items.filter((p) => p.category === category);
    if (tag) items = items.filter((p) => p.tags.includes(tag));
    if (featured === 'true') items = items.filter((p) => p.featured);
    if (featured === 'false') items = items.filter((p) => !p.featured);
    if (mediaType) items = items.filter((p) => p.mediaType === mediaType);
    if (userId) items = items.filter((p) => p.userId === userId);
    if (username) items = items.filter((p) => p.creator?.username.toLowerCase() === username.toLowerCase());
    if (ids) {
      const order = new Map(ids.map((id, i) => [id, i]));
      items = items.filter((p) => order.has(p.id)).sort((a, b) => order.get(a.id) - order.get(b.id));
    } else if (q) {
      const words = q.split(/\s+/).filter(Boolean);
      items = items.filter((p) => {
        const hay = `${p.title} ${p.description} ${p.category} ${p.tags.join(' ')} ${p.creator?.name ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    }

    if (!ids) {
      items = [...items].sort((a, b) => {
        if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
        if (sort === 'title') return a.title.localeCompare(b.title);
        if (sort === 'trending') return b.popularity + b.likesCount * 3 + b.savesCount * 4 - (a.popularity + a.likesCount * 3 + a.savesCount * 4);
        if (sort === 'explore') return Number(b.featured) - Number(a.featured) || b.popularity - a.popularity;
        return b.createdAt.localeCompare(a.createdAt) || b.popularity - a.popularity;
      });
    }

    const total = items.length;
    const paged = items.slice((page - 1) * limit, page * limit).map((p) => hydratePin(p, viewerId));
    return ok(res, paged, { page, limit, total, hasMore: page * limit < total });
  }

  if (pathname === '/api/projects' && req.method === 'POST') {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const body = await readJsonBody(req);
    const title = String(body.title || '').trim();
    if (!title || !body.image?.url || !body.category) {
      return fail(res, 400, 'VALIDATION_ERROR', 'Title, category, and image are required');
    }
    const id = `${slugify(title) || 'pin'}-${crypto.randomUUID().slice(0, 6)}`;
    const now = new Date().toISOString();
    const pin = {
      id,
      slug: id,
      userId: viewer.id,
      creator: store.toCreator(viewer),
      title,
      description: String(body.description || '').trim(),
      mediaType: body.mediaType === 'video' ? 'video' : 'image',
      image: body.image,
      images: [body.image],
      video: body.video ?? null,
      category: String(body.category),
      tags: Array.isArray(body.tags) ? body.tags : [],
      websiteUrl: body.websiteUrl || null,
      githubUrl: body.githubUrl || null,
      demoUrl: body.demoUrl || null,
      price: body.price ? String(body.price).trim() : null,
      featured: Boolean(body.featured),
      isPrivate: Boolean(body.isPrivate),
      popularity: 100,
      likesCount: 0,
      savesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.projects.unshift(pin);
    const headers = {};
    if (body.boardId) {
      let set = store.savesByUser.get(viewer.id);
      if (!set) {
        set = new Set();
        store.savesByUser.set(viewer.id, set);
      }
      set.add(pin.id);
      pin.savesCount += 1;
      const board = store.collections.find((b) => b.id === body.boardId && b.userId === viewer.id);
      if (board && !board.projectIds.includes(pin.id)) {
        board.projectIds.unshift(pin.id);
        board.updatedAt = now;
      }
      headers['Set-Cookie'] = buildLibraryCookie(req, viewer.id);
    }
    return ok(res, hydratePin(pin, viewerId), undefined, 201, headers);
  }

  const slugMatch = pathname.match(/^\/api\/projects\/slug\/([^/]+)$/);
  if (slugMatch && req.method === 'GET') {
    const pin = findVisiblePin(decodeURIComponent(slugMatch[1]), viewerId);
    if (!pin) return fail(res, 404, 'NOT_FOUND', 'Project not found');
    return ok(res, hydratePin(pin, viewerId));
  }

  const relatedMatch = pathname.match(/^\/api\/projects\/([^/]+)\/related$/);
  if (relatedMatch && req.method === 'GET') {
    const base = findVisiblePin(decodeURIComponent(relatedMatch[1]), viewerId);
    if (!base) return fail(res, 404, 'NOT_FOUND', 'Project not found');
    const limit = Math.min(50, Math.max(1, Number(parsed.searchParams.get('limit')) || 18));
    const baseTags = new Set(base.tags);
    const items = store.projects
      .filter((p) => p.id !== base.id && (!p.isPrivate || p.userId === viewerId))
      .sort((a, b) => {
        const score = (p) =>
          (p.category === base.category ? 3 : 0) + p.tags.filter((t) => baseTags.has(t)).length * 2 + p.popularity / 10000;
        return score(b) - score(a);
      })
      .slice(0, limit)
      .map((p) => hydratePin(p, viewerId));
    return ok(res, items);
  }

  const pinCommentsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/comments$/);
  if (pinCommentsMatch) {
    const pin = findVisiblePin(decodeURIComponent(pinCommentsMatch[1]), viewerId);
    if (!pin) return fail(res, 404, 'NOT_FOUND', 'Pin not found');
    if (req.method === 'GET') {
      return ok(res, store.comments.filter((c) => c.projectId === pin.id));
    }
    if (req.method === 'POST') {
      if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
      const body = await readJsonBody(req);
      const text = String(body.body || '').trim();
      if (!text) return fail(res, 400, 'VALIDATION_ERROR', 'Write a comment');
      const now = new Date().toISOString();
      const comment = {
        id: crypto.randomUUID(),
        projectId: pin.id,
        userId: viewer.id,
        parentId: body.parentId || null,
        body: text,
        author: store.toCreator(viewer),
        createdAt: now,
        updatedAt: now,
      };
      store.comments.push(comment);
      pin.commentsCount += 1;
      return ok(res, comment, undefined, 201, { 'Set-Cookie': buildCommentsCookie(req) });
    }
  }

  const commentMatch = pathname.match(/^\/api\/comments\/([^/]+)$/);
  if (commentMatch) {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const id = decodeURIComponent(commentMatch[1]);
    const comment = store.comments.find((c) => c.id === id);
    if (!comment) return fail(res, 404, 'NOT_FOUND', 'Comment not found');
    if (comment.userId !== viewer.id && viewer.role !== 'admin') return fail(res, 403, 'FORBIDDEN', 'Forbidden');
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const text = String(body.body || '').trim();
      if (!text) return fail(res, 400, 'VALIDATION_ERROR', 'Write a comment');
      comment.body = text;
      comment.updatedAt = new Date().toISOString();
      return ok(res, comment, undefined, 200, { 'Set-Cookie': buildCommentsCookie(req) });
    }
    if (req.method === 'DELETE') {
      const before = store.comments.length;
      store.comments = store.comments.filter((c) => c.id !== id && c.parentId !== id);
      const removed = before - store.comments.length;
      const pin = store.projects.find((p) => p.id === comment.projectId);
      if (pin) pin.commentsCount = Math.max(0, pin.commentsCount - removed);
      return ok(res, { id }, undefined, 200, { 'Set-Cookie': buildCommentsCookie(req) });
    }
  }

  const projectIdMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
  if (projectIdMatch) {
    const id = decodeURIComponent(projectIdMatch[1]);
    const pin = findVisiblePin(id, viewerId);
    if (!pin) return fail(res, 404, 'NOT_FOUND', 'Project not found');
    if (req.method === 'GET') return ok(res, hydratePin(pin, viewerId));
    if (req.method === 'PUT') {
      if (!viewer || (pin.userId !== viewer.id && viewer.role !== 'admin')) return fail(res, 403, 'FORBIDDEN', 'Forbidden');
      const body = await readJsonBody(req);
      if (body.title !== undefined) pin.title = String(body.title).trim() || pin.title;
      if (body.description !== undefined) pin.description = String(body.description).trim();
      if (body.price !== undefined) pin.price = body.price ? String(body.price).trim() : null;
      if (body.category !== undefined) pin.category = String(body.category);
      if (Array.isArray(body.tags)) pin.tags = body.tags;
      if (body.websiteUrl !== undefined) pin.websiteUrl = body.websiteUrl || null;
      if (body.isPrivate !== undefined) pin.isPrivate = Boolean(body.isPrivate);
      pin.updatedAt = new Date().toISOString();
      return ok(res, hydratePin(pin, viewerId));
    }
    if (req.method === 'DELETE') {
      if (!viewer || (pin.userId !== viewer.id && viewer.role !== 'admin')) return fail(res, 403, 'FORBIDDEN', 'Forbidden');
      store.projects = store.projects.filter((p) => p.id !== pin.id);
      return ok(res, { id: pin.id });
    }
  }

  // --- Search & Suggestions ---
  if (pathname === '/api/search/suggestions' && req.method === 'GET') {
    const q = (parsed.searchParams.get('q') || '').trim().toLowerCase();
    const visible = store.projects.filter((p) => !p.isPrivate);
    if (!q) {
      return ok(res, {
        popular: ['Fashion outfits', 'Wedding inspiration', 'Home Decor', 'Korean fashion', 'UI Design', 'Travel'],
        terms: [],
        projects: [],
        categories: store.categories.map(summarizeCategory),
        profiles: [],
      });
    }
    const matchingPins = visible.filter((p) => p.title.toLowerCase().includes(q)).slice(0, 5);
    const matchingCats = store.categories.filter((c) => c.name.toLowerCase().includes(q));
    const matchingUsers = store.users.filter((u) => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)).slice(0, 4);
    const terms = [...new Set([...matchingCats.map((c) => c.name), ...matchingPins.map((p) => p.title.split(':')[0].trim())])].slice(0, 8);
    return ok(res, {
      popular: [],
      terms,
      projects: matchingPins.map((p) => ({ id: p.id, title: p.title, image: p.image, mediaType: p.mediaType })),
      categories: matchingCats.map(summarizeCategory),
      profiles: matchingUsers.map((u) => ({ id: u.id, username: u.username, name: u.name, avatarUrl: u.avatarUrl })),
    });
  }

  if (pathname === '/api/search' && req.method === 'GET') {
    const sp = parsed.searchParams;
    const q = (sp.get('q') || '').trim().toLowerCase();
    const category = sp.get('category') || '';
    const type = sp.get('type') || 'all';
    const page = Math.max(1, Number(sp.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(sp.get('limit')) || 12));
    const words = q.split(/\s+/).filter(Boolean);
    let items = store.projects.filter((p) => !p.isPrivate);
    if (category) items = items.filter((p) => p.category === category);
    if (type === 'images') items = items.filter((p) => p.mediaType === 'image');
    if (type === 'videos') items = items.filter((p) => p.mediaType === 'video');
    if (words.length) {
      items = items.filter((p) => {
        const hay = `${p.title} ${p.description} ${p.category} ${p.tags.join(' ')} ${p.creator?.name ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    }
    const profiles = q
      ? store.users
          .filter((u) => `${u.name} ${u.username} ${u.bio}`.toLowerCase().includes(q))
          .slice(0, 6)
          .map((u) => hydrateUserView(u, viewerId))
      : [];
    const boards = q
      ? store.collections.filter((b) => !b.isPrivate && `${b.name} ${b.description}`.toLowerCase().includes(q)).slice(0, 6)
      : [];
    const total = items.length;
    const paged = items.slice((page - 1) * limit, page * limit).map((p) => hydratePin(p, viewerId));
    return ok(res, paged, { page, limit, total, hasMore: page * limit < total, profiles, boards, relatedTerms: [] });
  }

  // --- Share / Save / Like ---
  const shareMatch = pathname.match(/^\/api\/pins\/([^/]+)\/share$/);
  if (shareMatch && req.method === 'POST') {
    const pin = findVisiblePin(decodeURIComponent(shareMatch[1]), viewerId);
    if (!pin) return fail(res, 404, 'NOT_FOUND', 'Pin not found');
    pin.sharesCount += 1;
    pin.popularity += 2;
    pin.updatedAt = new Date().toISOString();
    return ok(res, { sharesCount: pin.sharesCount });
  }

  const saveMatch = pathname.match(/^\/api\/pins\/([^/]+)\/save$/);
  if (saveMatch) {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const pinId = decodeURIComponent(saveMatch[1]);
    const pin = findVisiblePin(pinId, viewerId);
    let set = store.savesByUser.get(viewer.id);
    if (!set) {
      set = new Set();
      store.savesByUser.set(viewer.id, set);
    }
    if (req.method === 'POST') {
      if (!set.has(pinId)) {
        set.add(pinId);
        if (pin) pin.savesCount += 1;
      }
      const body = await readJsonBody(req);
      if (body.boardId) {
        const board = store.collections.find((b) => b.id === body.boardId && b.userId === viewer.id);
        if (board && !board.projectIds.includes(pinId)) {
          board.projectIds.unshift(pinId);
          board.updatedAt = new Date().toISOString();
        }
      }
      return ok(res, { saved: true }, undefined, 200, { 'Set-Cookie': buildLibraryCookie(req, viewer.id) });
    }
    if (req.method === 'DELETE') {
      if (set.delete(pinId) && pin) pin.savesCount = Math.max(0, pin.savesCount - 1);
      for (const b of store.collections) {
        if (b.userId === viewer.id) b.projectIds = b.projectIds.filter((x) => x !== pinId);
      }
      return ok(res, { saved: false }, undefined, 200, { 'Set-Cookie': buildLibraryCookie(req, viewer.id) });
    }
  }

  const likeMatch = pathname.match(/^\/api\/pins\/([^/]+)\/like$/);
  if (likeMatch) {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const pin = findVisiblePin(decodeURIComponent(likeMatch[1]), viewerId);
    if (!pin) return fail(res, 404, 'NOT_FOUND', 'Pin not found');
    let set = store.likesByUser.get(viewer.id);
    if (!set) {
      set = new Set();
      store.likesByUser.set(viewer.id, set);
    }
    if (req.method === 'POST') {
      if (!set.has(pin.id)) {
        set.add(pin.id);
        pin.likesCount += 1;
      }
      return ok(res, { liked: true, likesCount: pin.likesCount }, undefined, 200, { 'Set-Cookie': buildLibraryCookie(req, viewer.id) });
    }
    if (req.method === 'DELETE') {
      if (set.delete(pin.id)) pin.likesCount = Math.max(0, pin.likesCount - 1);
      return ok(res, { liked: false, likesCount: pin.likesCount }, undefined, 200, { 'Set-Cookie': buildLibraryCookie(req, viewer.id) });
    }
  }

  if (pathname === '/api/saved' && req.method === 'GET') {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    return ok(res, [...(store.savesByUser.get(viewer.id) ?? [])]);
  }

  // --- Collections (Boards) ---
  if (pathname === '/api/collections' && req.method === 'GET') {
    const ownerUserId = parsed.searchParams.get('userId');
    let list = store.collections.filter((b) => !b.isPrivate || b.userId === viewerId);
    if (ownerUserId) list = list.filter((b) => b.userId === ownerUserId);
    return ok(res, list);
  }

  if (pathname === '/api/collections' && req.method === 'POST') {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    if (!name) return fail(res, 400, 'VALIDATION_ERROR', 'Name is required');
    const now = new Date().toISOString();
    const board = {
      id: `${slugify(name) || 'board'}-${crypto.randomUUID().slice(0, 6)}`,
      userId: viewer.id,
      creator: store.toCreator(viewer),
      name,
      description: String(body.description || '').trim(),
      isPrivate: Boolean(body.isPrivate),
      coverUrl: body.coverUrl || null,
      projectIds: Array.isArray(body.projectIds) ? body.projectIds : [],
      createdAt: now,
      updatedAt: now,
    };
    store.collections.unshift(board);
    return ok(res, board, undefined, 201, { 'Set-Cookie': buildLibraryCookie(req, viewer.id) });
  }

  const colMatch = pathname.match(/^\/api\/collections\/([^/]+)$/);
  if (colMatch) {
    const board = store.collections.find((b) => b.id === decodeURIComponent(colMatch[1]));
    if (!board || (board.isPrivate && board.userId !== viewerId)) return fail(res, 404, 'NOT_FOUND', 'Collection not found');
    if (req.method === 'GET') return ok(res, board);
    if (req.method === 'PUT') {
      if (!viewer || board.userId !== viewer.id) return fail(res, 403, 'FORBIDDEN', 'Forbidden');
      const body = await readJsonBody(req);
      if (body.name !== undefined) board.name = String(body.name).trim() || board.name;
      if (body.description !== undefined) board.description = String(body.description).trim();
      if (body.isPrivate !== undefined) board.isPrivate = Boolean(body.isPrivate);
      if (body.coverUrl !== undefined) board.coverUrl = body.coverUrl;
      if (Array.isArray(body.projectIds)) board.projectIds = body.projectIds;
      board.updatedAt = new Date().toISOString();
      return ok(res, board, undefined, 200, { 'Set-Cookie': buildLibraryCookie(req, viewer.id) });
    }
    if (req.method === 'DELETE') {
      if (!viewer || board.userId !== viewer.id) return fail(res, 403, 'FORBIDDEN', 'Forbidden');
      store.collections = store.collections.filter((b) => b.id !== board.id);
      return ok(res, { id: board.id }, undefined, 200, { 'Set-Cookie': buildLibraryCookie(req, viewer.id) });
    }
  }

  // --- Profile & Users ---
  if (pathname === '/api/profile') {
    if (req.method === 'GET') {
      if (viewer) return ok(res, publicUserView(viewer));
      return ok(res, { ...store.profile, id: 'user-saurav', followers: store.profile.followers ?? 1284, following: store.profile.following ?? 96 });
    }
    if (req.method === 'PUT') {
      if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
      const body = await readJsonBody(req);
      if (body.username !== undefined) {
        const nextUsername = String(body.username).trim();
        if (!/^[a-z0-9_.-]{2,30}$/i.test(nextUsername)) {
          return fail(res, 400, 'VALIDATION_ERROR', 'Use 2-30 letters, numbers, dots, dashes or underscores');
        }
        if (store.users.some((x) => x.id !== viewer.id && x.username.toLowerCase() === nextUsername.toLowerCase())) {
          return fail(res, 409, 'CONFLICT', 'Username is already taken');
        }
        viewer.username = nextUsername;
      }
      if (body.name !== undefined) viewer.name = String(body.name).trim() || viewer.name;
      if (body.bio !== undefined) viewer.bio = String(body.bio).trim();
      if (body.website !== undefined) viewer.website = body.website || null;
      if (body.avatarUrl !== undefined) viewer.avatarUrl = body.avatarUrl;
      if (body.coverUrl !== undefined) viewer.coverUrl = body.coverUrl;
      if (Array.isArray(body.socials)) viewer.socials = body.socials;
      if (Array.isArray(body.interests)) viewer.interests = body.interests;
      if (body.requireFollowApproval !== undefined) viewer.requireFollowApproval = Boolean(body.requireFollowApproval);
      const updatedCreator = store.toCreator(viewer);
      for (const p of store.projects) if (p.userId === viewer.id) p.creator = updatedCreator;
      for (const b of store.collections) if (b.userId === viewer.id) b.creator = updatedCreator;
      for (const c of store.comments) if (c.userId === viewer.id) c.author = updatedCreator;
      const sessionCookie = makeCookie(
        SESSION_COOKIE,
        signToken({ uid: viewer.id, email: viewer.email, username: viewer.username, name: viewer.name, role: viewer.role }, 60 * 60 * 24 * 30),
        60 * 60 * 24 * 30,
        isHttpsReq(req),
      );
      return ok(res, publicUserView(viewer), undefined, 200, {
        'Set-Cookie': [sessionCookie, buildAccountsCookie(req, viewer)],
      });
    }
  }

  if (pathname === '/api/users/recommended' && req.method === 'GET') {
    return ok(res, store.users.filter((u) => u.id !== viewerId).slice(0, 6).map((u) => hydrateUserView(u, viewerId)));
  }

  const followersMatch = pathname.match(/^\/api\/users\/([^/]+)\/followers$/);
  if (followersMatch && req.method === 'GET') {
    const uname = decodeURIComponent(followersMatch[1]).toLowerCase();
    const target = store.users.find((x) => x.username.toLowerCase() === uname);
    if (!target) return fail(res, 404, 'NOT_FOUND', 'User not found');
    const explicit = [];
    for (const [uid, set] of store.followsByUser) {
      if (set.has(target.id)) {
        const u = store.userById(uid);
        if (u) explicit.push(u);
      }
    }
    const seedSample = (target.baseFollowers ?? 0) > 0
      ? store.users.filter((u) => u.id !== target.id && !explicit.some((x) => x.id === u.id)).slice(0, 4)
      : [];
    return ok(res, [...explicit, ...seedSample].map((u) => hydrateUserView(u, viewerId)));
  }

  const followingMatch = pathname.match(/^\/api\/users\/([^/]+)\/following$/);
  if (followingMatch && req.method === 'GET') {
    const uname = decodeURIComponent(followingMatch[1]).toLowerCase();
    const target = store.users.find((x) => x.username.toLowerCase() === uname);
    if (!target) return fail(res, 404, 'NOT_FOUND', 'User not found');
    const set = store.followsByUser.get(target.id);
    const explicit = set ? [...set].map((id) => store.userById(id)).filter(Boolean) : [];
    const seedSample = (target.baseFollowing ?? 0) > 0
      ? store.users.filter((u) => u.id !== target.id && !explicit.some((x) => x.id === u.id)).slice(0, 4)
      : [];
    return ok(res, [...explicit, ...seedSample].map((u) => hydrateUserView(u, viewerId)));
  }

  const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch && req.method === 'GET') {
    const uname = decodeURIComponent(userMatch[1]).toLowerCase();
    const u = store.users.find((x) => x.username.toLowerCase() === uname);
    if (!u) return fail(res, 404, 'NOT_FOUND', 'User not found');
    return ok(res, hydrateUserView(u, viewerId));
  }

  const followMatch = pathname.match(/^\/api\/users\/([^/]+)\/follow$/);
  if (followMatch) {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const rawUname = decodeURIComponent(followMatch[1]);
    const uname = rawUname.toLowerCase();
    let target = store.users.find((x) => x.username.toLowerCase() === uname);
    if (!target) {
      const fromPin = store.projects.find((p) => p.creator?.username.toLowerCase() === uname)?.creator;
      target = {
        id: fromPin?.id ?? `user-ext-${slugify(uname) || crypto.randomUUID().slice(0, 6)}`,
        email: `${uname}@pinterest.local`,
        username: fromPin?.username ?? rawUname,
        name: fromPin?.name ?? rawUname,
        role: 'user',
        bio: '',
        avatarUrl: fromPin?.avatarUrl ?? null,
        coverUrl: null,
        website: null,
        socials: [],
        interests: [],
        requireFollowApproval: false,
        followers: 0,
        following: 0,
        baseFollowers: 0,
        baseFollowing: 0,
        passwordHash: null,
        createdAt: new Date().toISOString(),
      };
      store.users.push(target);
    }
    if (target.id === viewer.id) return fail(res, 400, 'BAD_REQUEST', 'You cannot follow yourself');
    let set = store.followsByUser.get(viewer.id);
    if (!set) {
      set = new Set();
      store.followsByUser.set(viewer.id, set);
    }
    if (req.method === 'POST') {
      set.add(target.id);
      return ok(
        res,
        { following: true, requested: false, followStatus: 'following', followers: computeFollowersCount(target) },
        undefined,
        200,
        { 'Set-Cookie': buildLibraryCookie(req, viewer.id) },
      );
    }
    if (req.method === 'DELETE') {
      set.delete(target.id);
      return ok(
        res,
        { following: false, requested: false, followStatus: 'none', followers: computeFollowersCount(target) },
        undefined,
        200,
        { 'Set-Cookie': buildLibraryCookie(req, viewer.id) },
      );
    }
  }

  // --- Notifications, Search History, Follow Requests, Messages, Uploads ---
  if (pathname === '/api/notifications' && req.method === 'GET') {
    return ok(res, [], { page: 1, limit: 40, total: 0, hasMore: false, unread: 0 });
  }
  if (pathname === '/api/follow-requests' && req.method === 'GET') {
    return ok(res, { incoming: [], outgoing: [] });
  }
  if (pathname === '/api/search/history') {
    if (req.method === 'GET') return ok(res, []);
    if (req.method === 'POST') return ok(res, { id: crypto.randomUUID(), query: '', updatedAt: new Date().toISOString() }, undefined, 201);
    if (req.method === 'DELETE') return ok(res, { ok: true });
  }
  if (pathname === '/api/messages' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const id = crypto.randomUUID();
    store.messages.push({ id, name: String(body.name || ''), email: String(body.email || ''), body: String(body.body || ''), createdAt: new Date().toISOString(), read: false });
    return ok(res, { id }, undefined, 201);
  }
  if (pathname === '/api/upload' && req.method === 'POST') {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const raw = await readRawBody(req);
    const webReq = new Request('http://localhost/api/upload', { method: 'POST', headers: req.headers, body: raw });
    const form = await webReq.formData();
    const file = form.get('image');
    if (!file || typeof file === 'string') return fail(res, 400, 'BAD_REQUEST', 'Attach an image');
    const buf = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || 'image/jpeg';
    const { width, height } = readImageDimensions(buf, contentType);
    const dataUrl = `data:${contentType};base64,${buf.toString('base64')}`;
    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : contentType === 'image/gif' ? 'gif' : 'jpg';
    const key = `${crypto.randomUUID()}.${ext}`;
    store.uploads.set(key, { buffer: buf, contentType });
    return ok(res, { id: key, url: dataUrl, width, height, size: buf.length, contentType }, undefined, 201);
  }

  if (pathname === '/api/upload/video' && req.method === 'POST') {
    if (!viewer) return fail(res, 401, 'UNAUTHORIZED', 'Sign in first');
    const raw = await readRawBody(req);
    const webReq = new Request('http://localhost/api/upload/video', { method: 'POST', headers: req.headers, body: raw });
    const form = await webReq.formData();
    const file = form.get('video');
    if (!file || typeof file === 'string') return fail(res, 400, 'BAD_REQUEST', 'Attach a video');
    const buf = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || 'video/mp4';
    const duration = Math.max(1, Number(form.get('duration')) || 1);
    const width = Math.max(1, Number(form.get('width')) || 720);
    const height = Math.max(1, Number(form.get('height')) || 960);
    const dataUrl = `data:${contentType};base64,${buf.toString('base64')}`;
    return ok(res, { url: dataUrl, width, height, duration, size: buf.length, contentType }, undefined, 201);
  }

  return fail(res, 404, 'NOT_FOUND', `Route ${req.method} ${pathname} not found`);
}
