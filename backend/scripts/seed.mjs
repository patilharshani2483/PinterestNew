// Loads the sample content. Safe to repeat: existing rows are left alone.
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { executeSql, quote as q, readSeed, root, target } from './lib.mjs';

const now = new Date().toISOString();
const out = [];
const raw = (sql) => ({ __raw: sql });
const val = (v) => (v && typeof v === 'object' && '__raw' in v ? v.__raw : q(v));
const insert = (table, row) => out.push(`INSERT OR IGNORE INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(val).join(', ')});`);
const stamp = (at = now, up = at) => ({ created_at: at, updated_at: up });
const mediaFile = (url) => path.join(root, '../frontend/public', url);
const imageIdsByUrl = new Map();
const image = (id, projectId, url, size, at) => {
  if (!url.startsWith('/media/') || !existsSync(mediaFile(url))) throw new Error(`Missing seed image ${url}`);
  const key = path.basename(url);
  if (!projectId && imageIdsByUrl.has(url)) return imageIdsByUrl.get(url);
  insert('project_images', {
    id,
    project_id: projectId,
    storage: 'static',
    object_key: key,
    content_type: 'image/jpeg',
    size_bytes: statSync(mediaFile(url)).size,
    ...size,
    position: 0,
    ...stamp(at),
  });
  const ref = raw(`(SELECT id FROM project_images WHERE storage = 'static' AND object_key = ${q(key)} LIMIT 1)`);
  if (!projectId) imageIdsByUrl.set(url, ref);
  return ref;
};

// Seed creators first so projects and boards can reference user_id.
for (const u of readSeed('users')) {
  const avatarId = u.avatarUrl ? image(`img-avatar-${u.id}`, null, u.avatarUrl, { width: 400, height: 400, color: '#e9e9e9' }, now) : null;
  const coverId = u.coverUrl ? image(`img-cover-${u.id}`, null, u.coverUrl, { width: 1440, height: 480, color: '#211922' }, now) : null;
  insert('users', {
    id: u.id,
    email: u.email,
    username: u.username,
    name: u.name,
    role: u.role ?? 'user',
    require_follow_approval: u.requireFollowApproval ? 1 : 0,
    bio: u.bio ?? '',
    avatar_image_id: avatarId,
    cover_image_id: coverId,
    website: u.website ?? null,
    socials: JSON.stringify(u.socials ?? []),
    interests: JSON.stringify(u.interests ?? []),
    followers_count: u.followers ?? 0,
    following_count: u.following ?? 0,
    ...stamp(),
  });
  out.push(
    `UPDATE users SET avatar_image_id = COALESCE(avatar_image_id, ${val(avatarId)}), cover_image_id = COALESCE(cover_image_id, ${val(coverId)}), require_follow_approval = CASE WHEN ${u.requireFollowApproval ? 1 : 0} = 1 THEN 1 ELSE require_follow_approval END, bio = CASE WHEN bio = '' THEN ${q(u.bio ?? '')} ELSE bio END, interests = CASE WHEN interests = '[]' THEN ${q(JSON.stringify(u.interests ?? []))} ELSE interests END WHERE id = ${q(u.id)};`,
  );
}

const categories = readSeed('categories');
categories.forEach((c, i) => {
  insert('categories', { slug: c.slug, name: c.name, position: i, ...stamp() });
  out.push(`UPDATE categories SET position = ${i} WHERE slug = ${q(c.slug)};`);
});

const retiredPlaceholders = [
  'fashion-casual-weekend-denim',
  'fashion-street-minimal-archive',
  'wedding-pearl-chignon-hairstyle',
  'wedding-linen-invitations',
  'beauty-velvet-rose-lip',
  'decor-linen-sanctuary-bedroom',
  'food-matcha-latte-croissant',
  'travel-kyoto-bamboo-dawn',
  'photo-golden-hour-portrait',
  'art-abstract-terracotta-study',
  'arch-concrete-light-pavilion',
  'arch-courtyard-arches-study',
  'fitness-morning-pilates-flow',
  'diy-pressed-herbarium-frame',
  'lifestyle-slow-sunday-ritual',
  'lifestyle-capsule-wardrobe',
];
out.push(`DELETE FROM projects WHERE id IN (${retiredPlaceholders.map(q).join(', ')});`);

const discoveryIds = new Set(readSeed('discovery_pins').map((d) => d.id));
const allPins = [...readSeed('projects'), ...readSeed('discovery_pins')];
for (const p of allPins) {
  const isVideo = p.mediaType === 'video' && p.video?.url;
  let videoRow = {};
  if (isVideo) {
    const vFile = mediaFile(p.video.url);
    if (!existsSync(vFile)) throw new Error(`Missing seed video ${p.video.url}`);
    const vKey = path.basename(p.video.url);
    const vType = vKey.endsWith('.mp4') ? 'video/mp4' : 'video/webm';
    const vSize = statSync(vFile).size;
    videoRow = {
      media_type: 'video',
      video_storage: 'static',
      video_key: vKey,
      video_content_type: vType,
      video_size_bytes: vSize,
      video_duration: p.video.duration ?? 4,
    };
  }
  insert('projects', {
    id: p.id,
    slug: p.id,
    user_id: p.userId ?? 'user-saurav',
    title: p.title,
    description: p.description,
    category_slug: p.category,
    website_url: p.websiteUrl ?? null,
    github_url: p.githubUrl ?? null,
    demo_url: p.demoUrl ?? null,
    featured: p.featured ? 1 : 0,
    popularity: p.popularity ?? 500,
    ...videoRow,
    ...stamp(p.createdAt, p.updatedAt ?? p.createdAt),
  });
  if (isVideo) {
    insert('pin_videos', {
      id: `vid-${p.id}`,
      project_id: p.id,
      storage: 'static',
      object_key: videoRow.video_key,
      content_type: videoRow.video_content_type,
      size_bytes: videoRow.video_size_bytes,
      duration: videoRow.video_duration,
      width: p.video.width ?? p.image.width,
      height: p.video.height ?? p.image.height,
      ...stamp(p.createdAt),
    });
  }
  image(`img-${p.id}`, p.id, p.image.url, { width: p.image.width, height: p.image.height, color: p.image.color }, p.createdAt);
  if (discoveryIds.has(p.id)) {
    out.push(`UPDATE projects SET category_slug = ${q(p.category)}, featured = ${p.featured ? 1 : 0}, popularity = ${p.popularity ?? 500} WHERE id = ${q(p.id)};`);
    out.push(`UPDATE project_images SET size_bytes = ${statSync(mediaFile(p.image.url)).size}, width = ${p.image.width}, height = ${p.image.height} WHERE project_id = ${q(p.id)} AND position = 0;`);
    if (isVideo) {
      out.push(`UPDATE projects SET video_size_bytes = ${videoRow.video_size_bytes}, video_duration = ${videoRow.video_duration} WHERE id = ${q(p.id)};`);
      out.push(`UPDATE pin_videos SET size_bytes = ${videoRow.video_size_bytes}, duration = ${videoRow.video_duration}, width = ${p.video.width ?? p.image.width}, height = ${p.video.height ?? p.image.height} WHERE project_id = ${q(p.id)};`);
    }
  }
  p.tags.forEach((t, i) => {
    insert('tags', { name: t, ...stamp() });
    out.push(`INSERT OR IGNORE INTO project_tags (project_id, tag_id, position, created_at, updated_at) SELECT ${q(p.id)}, id, ${i}, ${q(now)}, ${q(now)} FROM tags WHERE name = ${q(t)};`);
  });
}

for (const c of categories) out.push(`UPDATE categories SET cover_project_id = ${q(c.coverProjectId)} WHERE slug = ${q(c.slug)};`);

const seededBoards = [
  ...readSeed('collections').map((c) => ({ ...c, userId: 'user-saurav' })),
  {
    id: 'autumn-fashion-edit',
    userId: 'user-elena',
    name: 'Autumn Fashion Edit',
    description: 'Trench coats, Korean street style, and cozy winter layers.',
    projectIds: ['fashion-autumn-trench-lookbook', 'fashion-korean-street-look', 'fashion-winter-layering-guide', 'fashion-street-editorial-video'],
    createdAt: '2026-12-03T06:00:00.000Z',
    updatedAt: '2026-12-03T06:00:00.000Z',
  },
  {
    id: 'garden-wedding-inspo',
    userId: 'user-flora',
    name: 'Garden Wedding Inspo',
    description: 'Floral arches, bridal bouquets, soft glam makeup, and invitations.',
    projectIds: ['wedding-garden-floral-arch', 'wedding-bridal-peony-bouquet', 'wedding-soft-bridal-makeup', 'wedding-ceremony-video-reel'],
    createdAt: '2026-12-03T06:00:00.000Z',
    updatedAt: '2026-12-03T06:00:00.000Z',
  },
];
seededBoards.forEach((c) => {
  insert('collections', { id: c.id, user_id: c.userId, name: c.name, description: c.description, is_private: 0, ...stamp(c.createdAt, c.updatedAt) });
  c.projectIds.forEach((id, i) => insert('collection_projects', { collection_id: c.id, project_id: id, position: i, ...stamp() }));
});

const p = readSeed('profile');
const profileAvatarId = p.avatarUrl ? image('img-avatar', null, p.avatarUrl, { width: 400, height: 400, color: '#e9e9e9' }, now) : null;
insert('profiles', { id: 'main', username: p.username, name: p.name, bio: p.bio, avatar_image_id: profileAvatarId, website: p.website, socials: JSON.stringify(p.socials), followers: p.followers, following: p.following, ...stamp() });

executeSql(out.join('\n'), target(process.argv));
console.log(`Seeded ${out.length} statements (${target(process.argv)[0]})`);
