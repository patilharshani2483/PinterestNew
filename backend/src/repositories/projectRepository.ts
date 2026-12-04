import type { PinCreator, PinVideo, Project, ProjectImage, Tag } from '../types/models.js';
import { imageUrl } from '../utils/imageUrl.js';
import { batch, first, nowIso, rows, sql } from './db.js';

export interface ProjectFilter {
  words?: string[];
  category?: string;
  tag?: string;
  featured?: boolean;
  mediaType?: 'image' | 'video';
  userId?: string;
  username?: string;
  followingUserIds?: string[];
  preferredCategories?: string[];
  viewerId?: string | null;
  ids?: string[];
  sort: 'recent' | 'oldest' | 'trending' | 'title' | 'relevance' | 'for-you' | 'explore';
  page: number;
  limit: number;
}

/** Everything stored on the projects row itself. */
export type ProjectFields = Pick<
  Project,
  'title' | 'description' | 'category' | 'websiteUrl' | 'githubUrl' | 'demoUrl' | 'price' | 'featured' | 'mediaType' | 'isPrivate'
>;

export interface ImageLink {
  id: string;
  color?: string;
}

export interface VideoLink {
  storage: 'r2' | 'static';
  objectKey: string;
  contentType: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
}

interface Row {
  id: string;
  slug: string;
  userId: string | null;
  title: string;
  description: string;
  mediaType: 'image' | 'video';
  videoStorage: 'r2' | 'static' | null;
  videoKey: string | null;
  videoContentType: string | null;
  videoSizeBytes: number;
  videoDuration: number;
  videoWidth: number | null;
  videoHeight: number | null;
  liveVideoUrl: string | null;
  category: string;
  websiteUrl: string | null;
  githubUrl: string | null;
  demoUrl: string | null;
  price: string | null;
  featured: number;
  isPrivate: number;
  popularity: number;
  likesCount: number;
  savesCount: number;
  commentsCount: number;
  sharesCount: number;
  createdAt: string;
  updatedAt: string;
  creatorUsername: string | null;
  creatorName: string | null;
  creatorAvatarStorage: 'r2' | 'static' | null;
  creatorAvatarKey: string | null;
  tags: string;
  images: string;
}

interface ImageJson extends Omit<ProjectImage, 'url'> {
  storage: 'r2' | 'static';
  key: string;
  externalUrl?: string | null;
}

const SELECT = `SELECT p.id, p.slug, p.user_id AS userId, p.title, p.description, p.media_type AS mediaType,
  p.video_storage AS videoStorage, p.video_key AS videoKey, p.video_content_type AS videoContentType,
  p.video_size_bytes AS videoSizeBytes, p.video_duration AS videoDuration,
  pv.width AS videoWidth, pv.height AS videoHeight, p.live_video_url AS liveVideoUrl,
  p.category_slug AS category, p.website_url AS websiteUrl, p.github_url AS githubUrl, p.demo_url AS demoUrl, p.price,
  p.featured, p.is_private AS isPrivate, p.popularity, p.likes_count AS likesCount, p.saves_count AS savesCount, p.comments_count AS commentsCount, p.shares_count AS sharesCount,
  p.created_at AS createdAt, p.updated_at AS updatedAt,
  u.username AS creatorUsername, u.name AS creatorName, av.storage AS creatorAvatarStorage, av.object_key AS creatorAvatarKey,
  (SELECT json_group_array(name) FROM (SELECT t.name FROM project_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id ORDER BY pt.position)) AS tags,
  (SELECT json_group_array(json_object('id', id, 'storage', storage, 'key', object_key, 'externalUrl', external_url, 'width', width, 'height', height, 'color', color))
     FROM (SELECT * FROM project_images WHERE project_id = p.id ORDER BY position)) AS images`;

const BASE_JOINS = `
  LEFT JOIN users u ON u.id = p.user_id
  LEFT JOIN project_images av ON av.id = u.avatar_image_id
  LEFT JOIN pin_videos pv ON pv.project_id = p.id
`;

function toProject(row: Row): Project {
  const list = (JSON.parse(row.images) as ImageJson[]).map(({ storage, key, externalUrl, ...i }) => ({
    ...i,
    url: imageUrl(storage, key, externalUrl),
  }));
  const creator: PinCreator | null =
    row.userId && row.creatorUsername
      ? {
          id: row.userId,
          username: row.creatorUsername,
          name: row.creatorName ?? row.creatorUsername,
          avatarUrl: row.creatorAvatarStorage && row.creatorAvatarKey ? imageUrl(row.creatorAvatarStorage, row.creatorAvatarKey) : null,
        }
      : null;
  const video: PinVideo | null =
    row.mediaType === 'video' && (row.liveVideoUrl || (row.videoStorage && row.videoKey))
      ? {
          url: row.liveVideoUrl || imageUrl(row.videoStorage!, row.videoKey!),
          contentType: row.videoContentType ?? 'video/webm',
          sizeBytes: row.videoSizeBytes ?? 0,
          duration: row.videoDuration ?? 0,
          width: row.videoWidth || list[0]?.width || 720,
          height: row.videoHeight || list[0]?.height || 960,
        }
      : null;

  return {
    id: row.id,
    slug: row.slug,
    userId: row.userId,
    creator,
    title: row.title,
    description: row.description,
    mediaType: row.mediaType ?? 'image',
    image: list[0],
    images: list,
    video,
    category: row.category,
    tags: JSON.parse(row.tags) as string[],
    websiteUrl: row.websiteUrl,
    githubUrl: row.githubUrl,
    demoUrl: row.demoUrl,
    price: row.price ?? null,
    featured: row.featured === 1,
    isPrivate: row.isPrivate === 1,
    popularity: row.popularity,
    likesCount: row.likesCount ?? 0,
    savesCount: row.savesCount ?? 0,
    commentsCount: row.commentsCount ?? 0,
    sharesCount: row.sharesCount ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const COLUMN: Record<keyof ProjectFields, string> = {
  title: 'title',
  description: 'description',
  category: 'category_slug',
  websiteUrl: 'website_url',
  githubUrl: 'github_url',
  demoUrl: 'demo_url',
  price: 'price',
  featured: 'featured',
  mediaType: 'media_type',
  isPrivate: 'is_private',
};

export class ProjectRepository {
  async query(f: ProjectFilter) {
    if (f.followingUserIds && f.followingUserIds.length === 0) {
      return { items: [], meta: { page: f.page, limit: f.limit, total: 0, hasMore: false } };
    }

    const values: unknown[] = [];
    const param = (v: unknown) => `?${values.push(v)}`;
    const where: string[] = [];
    let from = `projects p ${BASE_JOINS}`;
    const score: string[] = [];

    if (f.viewerId) {
      where.push(`(p.is_private = 0 OR p.user_id = ${param(f.viewerId)})`);
    } else {
      where.push('p.is_private = 0');
    }

    if (f.category) where.push(`p.category_slug = ${param(f.category)}`);
    if (f.featured !== undefined) where.push(`p.featured = ${param(f.featured ? 1 : 0)}`);
    if (f.mediaType) where.push(`p.media_type = ${param(f.mediaType)}`);
    if (f.userId) where.push(`p.user_id = ${param(f.userId)}`);
    if (f.username) where.push(`u.username = ${param(f.username)}`);
    if (f.followingUserIds?.length) {
      where.push(`p.user_id IN (SELECT value FROM json_each(${param(JSON.stringify(f.followingUserIds))}))`);
    }
    if (f.tag) {
      where.push(`EXISTS (SELECT 1 FROM project_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id AND t.name = ${param(f.tag)})`);
    }
    if (f.ids) {
      from += ` JOIN (SELECT value, MIN(key) AS ord FROM json_each(${param(JSON.stringify(f.ids))}) GROUP BY value) j ON j.value = p.id`;
    }
    if (f.words?.length) {
      from += ' JOIN categories c ON c.slug = p.category_slug';
      // Every word must match somewhere; title outranks tags, category, creator, then description.
      for (const w of f.words) {
        const p = param(w);
        const tag = (test: string) => `EXISTS (SELECT 1 FROM project_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id AND ${test})`;
        const points = `CASE WHEN instr(lower(p.title), ${p}) = 1 THEN 12 WHEN instr(lower(p.title), ${p}) > 0 THEN 10
          WHEN ${tag(`t.name = ${p}`)} THEN 9 WHEN ${tag(`instr(lower(t.name), ${p}) > 0`)} THEN 6
          WHEN instr(lower(c.name), ${p}) > 0 THEN 5
          WHEN instr(lower(COALESCE(u.username, '')), ${p}) > 0 OR instr(lower(COALESCE(u.name, '')), ${p}) > 0 THEN 4
          WHEN instr(lower(p.description), ${p}) > 0 THEN 2 ELSE 0 END`;
        where.push(`${points} > 0`);
        score.push(points);
      }
    }

    const body = `FROM ${from}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`;
    const countValues = [...values];

    let forYouExpr = 'p.created_at DESC, p.id';
    if (f.sort === 'for-you') {
      if (f.preferredCategories?.length) {
        const prefParam = param(JSON.stringify(f.preferredCategories));
        forYouExpr = `(p.category_slug IN (SELECT value FROM json_each(${prefParam}))) DESC, p.popularity DESC, p.created_at DESC, p.id`;
      } else {
        forYouExpr = 'p.created_at DESC, p.popularity DESC, p.id';
      }
    }

    const order = f.ids
      ? 'j.ord'
      : {
          recent: 'p.created_at DESC, p.id',
          oldest: 'p.created_at, p.id',
          trending: '(p.popularity + p.likes_count * 3 + p.saves_count * 4) DESC, p.id',
          explore: 'p.featured DESC, (p.popularity + p.likes_count * 3 + p.saves_count * 4) DESC, p.created_at DESC, p.id',
          'for-you': forYouExpr,
          title: 'p.title COLLATE NOCASE, p.id',
          relevance: `${score.length ? `(${score.join(' + ')}) DESC, ` : ''}(p.popularity + p.likes_count * 3 + p.saves_count * 4) DESC, p.id`,
        }[f.sort];

    const page = `${SELECT} ${body} ORDER BY ${order} LIMIT ${param(f.limit)} OFFSET ${param((f.page - 1) * f.limit)}`;
    const [list, count] = await batch([sql(page, ...values), sql(`SELECT COUNT(DISTINCT p.id) AS n ${body}`, ...countValues)]);
    const total = (count.results[0] as { n: number }).n;
    const items = (list.results as unknown as Row[]).map(toProject);
    await this.hydrateViewerFlags(items, f.viewerId);
    return {
      items,
      meta: { page: f.page, limit: f.limit, total, hasMore: f.page * f.limit < total },
    };
  }

  async findById(id: string, viewerId?: string | null) {
    const row = await first<Row>(`${SELECT} FROM projects p ${BASE_JOINS} WHERE p.id = ?`, id);
    if (!row) return null;
    const p = toProject(row);
    await this.hydrateViewerFlags([p], viewerId);
    return p;
  }

  async findBySlug(slug: string, viewerId?: string | null) {
    const row = await first<Row>(`${SELECT} FROM projects p ${BASE_JOINS} WHERE p.slug = ?`, slug);
    if (!row) return null;
    const p = toProject(row);
    await this.hydrateViewerFlags([p], viewerId);
    return p;
  }

  /** Ranks by shared tags first, then same category, then engagement. */
  async related(base: Project, limit: number, viewerId?: string | null) {
    const vis = viewerId ? '(p.is_private = 0 OR p.user_id = ?4)' : 'p.is_private = 0';
    const args: unknown[] = [base.id, base.category, limit];
    if (viewerId) args.push(viewerId);
    const found = await rows<Row>(
      `${SELECT} FROM projects p ${BASE_JOINS} WHERE p.id <> ?1 AND ${vis}
       ORDER BY (SELECT COUNT(*) FROM project_tags a JOIN project_tags b ON b.tag_id = a.tag_id WHERE a.project_id = p.id AND b.project_id = ?1) * 2
         + (p.category_slug = ?2) * 3 + (p.media_type = '${base.mediaType === 'video' ? 'video' : 'image'}') + (p.popularity + p.likes_count * 3 + p.saves_count * 4) / 10000.0 DESC, p.id LIMIT ?3`,
      ...args,
    );
    const items = found.map(toProject);
    await this.hydrateViewerFlags(items, viewerId);
    return items;
  }

  async create(
    id: string,
    slug: string,
    userId: string,
    fields: ProjectFields,
    tags: string[],
    images: ImageLink[],
    video?: VideoLink | null,
  ) {
    const now = nowIso();
    await batch([
      sql(
        `INSERT INTO projects (id, slug, user_id, title, description, media_type, video_storage, video_key, video_content_type, video_size_bytes, video_duration, category_slug, website_url, github_url, demo_url, price, featured, is_private, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?19)`,
        id,
        slug,
        userId,
        fields.title,
        fields.description,
        fields.mediaType,
        video?.storage ?? null,
        video?.objectKey ?? null,
        video?.contentType ?? null,
        video?.sizeBytes ?? 0,
        video?.duration ?? 0,
        fields.category,
        fields.websiteUrl,
        fields.githubUrl,
        fields.demoUrl,
        fields.price ?? null,
        fields.featured ? 1 : 0,
        fields.isPrivate ? 1 : 0,
        now,
      ),
      ...this.tagStatements(id, tags, now),
      ...this.imageStatements(id, images, now),
    ]);
  }

  async update(
    id: string,
    fields: Partial<ProjectFields>,
    tags?: string[],
    images?: ImageLink[],
    video?: VideoLink | null,
  ) {
    const now = nowIso();
    const entries = Object.entries(fields).filter(([, v]) => v !== undefined) as [keyof ProjectFields, unknown][];
    const sets = entries.map(([k]) => `${COLUMN[k]} = ?`);
    const values = entries.map(([, v]) => (typeof v === 'boolean' ? Number(v) : v));
    if (video !== undefined) {
      sets.push('video_storage = ?', 'video_key = ?', 'video_content_type = ?', 'video_size_bytes = ?', 'video_duration = ?');
      values.push(
        video?.storage ?? null,
        video?.objectKey ?? null,
        video?.contentType ?? null,
        video?.sizeBytes ?? 0,
        video?.duration ?? 0,
      );
    }
    sets.push('updated_at = ?');
    await batch([
      sql(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`, ...values, now, id),
      ...(tags ? this.tagStatements(id, tags, now) : []),
      ...(images ? this.imageStatements(id, images, now) : []),
    ]);
  }

  /** Images are detached by the foreign key; boards, tags and covers follow theirs. */
  async remove(id: string) {
    const [, , result] = await batch([
      sql('UPDATE project_images SET updated_at = ? WHERE project_id = ?', nowIso(), id),
      sql('UPDATE pin_videos SET project_id = NULL, updated_at = ? WHERE project_id = ?', nowIso(), id),
      sql('DELETE FROM projects WHERE id = ?', id),
      this.dropUnusedTags(),
    ]);
    return result.meta.changes > 0;
  }

  popularTags(limit: number) {
    return rows<Tag>(
      `SELECT t.name, COUNT(*) AS count FROM tags t JOIN project_tags pt ON pt.tag_id = t.id GROUP BY t.id ORDER BY count DESC, t.name LIMIT ?`,
      limit,
    );
  }

  async titleMatches(needle: string, limit: number) {
    const found = await rows<Row>(
      `${SELECT} FROM projects p ${BASE_JOINS} WHERE p.is_private = 0 AND instr(lower(p.title), ?1) > 0
       ORDER BY instr(lower(p.title), ?1) = 1 DESC, p.popularity DESC, p.id LIMIT ?2`,
      needle, limit,
    );
    return found.map(toProject);
  }

  async relatedTagsForWords(words: string[], limit = 8) {
    if (!words.length) return [];
    const conds = words.map((_, i) => `instr(lower(p.title || ' ' || p.description), ?${i + 1}) > 0`).join(' OR ');
    const list = await rows<{ name: string; count: number }>(
      `SELECT t.name, COUNT(*) AS count FROM tags t
       JOIN project_tags pt ON pt.tag_id = t.id
       JOIN projects p ON p.id = pt.project_id
       WHERE p.is_private = 0 AND (${conds})
       GROUP BY t.id ORDER BY count DESC, t.name LIMIT ?${words.length + 1}`,
      ...words, limit,
    );
    return list.map((r) => r.name);
  }

  private async hydrateViewerFlags(items: Project[], viewerId?: string | null) {
    if (!viewerId || !items.length) return;
    const idsJson = JSON.stringify(items.map((i) => i.id));
    const [likes, saves] = await batch([
      sql('SELECT project_id AS id FROM pin_likes WHERE user_id = ?1 AND project_id IN (SELECT value FROM json_each(?2))', viewerId, idsJson),
      sql('SELECT project_id AS id FROM saved_pins WHERE user_id = ?1 AND project_id IN (SELECT value FROM json_each(?2))', viewerId, idsJson),
    ]);
    const likedSet = new Set((likes.results as { id: string }[]).map((r) => r.id));
    const savedSet = new Set((saves.results as { id: string }[]).map((r) => r.id));
    for (const item of items) {
      item.likedByMe = likedSet.has(item.id);
      item.savedByMe = savedSet.has(item.id);
    }
  }

  /** Makes `images` the project's complete, ordered list. The first one is the cover. */
  imageStatements(projectId: string, images: ImageLink[], now: string) {
    const json = JSON.stringify(images);
    return [
      sql(
        `UPDATE project_images SET project_id = NULL, position = 0, updated_at = ?2
         WHERE project_id = ?1 AND id NOT IN (SELECT json_extract(value, '$.id') FROM json_each(?3))`,
        projectId, now, json,
      ),
      sql(
        `UPDATE project_images SET project_id = ?1, updated_at = ?2, position = j.key, color = COALESCE(json_extract(j.value, '$.color'), color)
         FROM json_each(?3) j WHERE project_images.id = json_extract(j.value, '$.id')`,
        projectId, now, json,
      ),
    ];
  }

  private tagStatements(projectId: string, tags: string[], now: string) {
    const json = JSON.stringify(tags);
    return [
      sql('INSERT INTO tags (name, created_at, updated_at) SELECT value, ?1, ?1 FROM json_each(?2) WHERE true ON CONFLICT(name) DO NOTHING', now, json),
      sql('DELETE FROM project_tags WHERE project_id = ?', projectId),
      sql(
        `INSERT INTO project_tags (project_id, tag_id, position, created_at, updated_at)
         SELECT ?1, t.id, j.key, ?2, ?2 FROM json_each(?3) j JOIN tags t ON t.name = j.value`,
        projectId, now, json,
      ),
      this.dropUnusedTags(),
    ];
  }

  private dropUnusedTags() {
    return sql('DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM project_tags WHERE tag_id = tags.id)');
  }

  /** Persists discovered live search pins idempotently so users can save, board, like, and open them. */
  async upsertLivePins(
    pins: Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      mediaType: 'image' | 'video';
      imageUrl: string;
      width: number;
      height: number;
      color: string;
      videoUrl?: string | null;
      videoContentType?: string | null;
      videoDuration?: number;
      websiteUrl?: string | null;
      tags: string[];
      popularity?: number;
    }>,
  ) {
    if (!pins.length) return;
    const now = nowIso();
    const stmts: D1PreparedStatement[] = [];
    for (const p of pins) {
      stmts.push(
        sql(
          `INSERT OR IGNORE INTO projects (id, slug, user_id, title, description, media_type, video_content_type, video_duration, live_video_url, category_slug, website_url, popularity, created_at, updated_at)
           VALUES (?1, ?1, 'user-aria', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`,
          p.id,
          p.title,
          p.description,
          p.mediaType,
          p.videoContentType ?? null,
          p.videoDuration ?? 0,
          p.videoUrl ?? null,
          p.category,
          p.websiteUrl ?? null,
          p.popularity ?? 450,
          now,
        ),
        sql(
          `INSERT OR IGNORE INTO project_images (id, project_id, storage, object_key, external_url, content_type, size_bytes, width, height, color, position, created_at, updated_at)
           VALUES (?1, ?2, 'static', ?3, ?4, 'image/jpeg', 0, ?5, ?6, ?7, 0, ?8, ?8)`,
          `img-${p.id}`,
          p.id,
          p.id,
          p.imageUrl,
          Math.max(1, Math.round(p.width)),
          Math.max(1, Math.round(p.height)),
          p.color,
          now,
        ),
      );
      if (p.mediaType === 'video' && p.videoUrl) {
        stmts.push(
          sql(
            `INSERT OR IGNORE INTO pin_videos (id, project_id, storage, object_key, content_type, size_bytes, duration, width, height, created_at, updated_at)
             VALUES (?1, ?2, 'static', ?3, ?4, 0, ?5, ?6, ?7, ?8, ?8)`,
            `vid-${p.id}`,
            p.id,
            p.id,
            p.videoContentType ?? 'video/mp4',
            p.videoDuration ?? 5,
            Math.max(1, Math.round(p.width)),
            Math.max(1, Math.round(p.height)),
            now,
          ),
        );
      }
      if (p.tags.length) {
        const json = JSON.stringify(p.tags);
        stmts.push(
          sql('INSERT INTO tags (name, created_at, updated_at) SELECT value, ?1, ?1 FROM json_each(?2) WHERE true ON CONFLICT(name) DO NOTHING', now, json),
          sql(
            `INSERT OR IGNORE INTO project_tags (project_id, tag_id, position, created_at, updated_at)
             SELECT ?1, t.id, j.key, ?2, ?2 FROM json_each(?3) j JOIN tags t ON t.name = j.value`,
            p.id,
            now,
            json,
          ),
        );
      }
    }
    if (stmts.length) await batch(stmts);
  }
}
