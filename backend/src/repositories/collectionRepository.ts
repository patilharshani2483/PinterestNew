import type { Collection } from '../types/models.js';
import { imageUrl } from '../utils/imageUrl.js';
import { batch, first, nowIso, rows, run, sql } from './db.js';

interface Row {
  id: string;
  userId: string;
  name: string;
  description: string;
  isPrivate: number;
  coverImageId: string | null;
  coverStorage: 'r2' | 'static' | null;
  coverKey: string | null;
  creatorUsername: string | null;
  creatorName: string | null;
  creatorAvatarStorage: 'r2' | 'static' | null;
  creatorAvatarKey: string | null;
  createdAt: string;
  updatedAt: string;
  projectIds: string;
}

const SELECT = `SELECT c.id, c.user_id AS userId, c.name, c.description, c.is_private AS isPrivate,
  c.cover_image_id AS coverImageId, ci.storage AS coverStorage, ci.object_key AS coverKey,
  u.username AS creatorUsername, u.name AS creatorName, av.storage AS creatorAvatarStorage, av.object_key AS creatorAvatarKey,
  c.created_at AS createdAt, c.updated_at AS updatedAt,
  (SELECT json_group_array(project_id) FROM (SELECT project_id FROM collection_projects WHERE collection_id = c.id ORDER BY position)) AS projectIds
  FROM collections c
  LEFT JOIN project_images ci ON ci.id = c.cover_image_id
  LEFT JOIN users u ON u.id = c.user_id
  LEFT JOIN project_images av ON av.id = u.avatar_image_id`;

const toCollection = (r: Row): Collection => ({
  id: r.id,
  userId: r.userId,
  creator: r.creatorUsername
    ? {
        id: r.userId,
        username: r.creatorUsername,
        name: r.creatorName ?? r.creatorUsername,
        avatarUrl: r.creatorAvatarStorage && r.creatorAvatarKey ? imageUrl(r.creatorAvatarStorage, r.creatorAvatarKey) : null,
      }
    : null,
  name: r.name,
  description: r.description,
  isPrivate: r.isPrivate === 1,
  coverImageId: r.coverImageId,
  coverUrl: r.coverStorage && r.coverKey ? imageUrl(r.coverStorage, r.coverKey) : null,
  projectIds: JSON.parse(r.projectIds) as string[],
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

export class CollectionRepository {
  async findAll(viewerId?: string | null, ownerUserId?: string) {
    const where: string[] = [];
    const vals: unknown[] = [];
    if (ownerUserId) {
      where.push(`c.user_id = ?${vals.push(ownerUserId)}`);
    }
    if (viewerId) {
      where.push(`(c.is_private = 0 OR c.user_id = ?${vals.push(viewerId)})`);
    } else {
      where.push('c.is_private = 0');
    }
    return (await rows<Row>(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY c.created_at DESC, c.id`, ...vals)).map(toCollection);
  }

  async searchPublic(needle: string, limit = 20, viewerId?: string | null) {
    const p = needle.toLowerCase();
    const vis = viewerId ? '(c.is_private = 0 OR c.user_id = ?3)' : 'c.is_private = 0';
    const args: unknown[] = [p, limit];
    if (viewerId) args.push(viewerId);
    return (
      await rows<Row>(
        `${SELECT}
         WHERE ${vis} AND (instr(lower(c.name), ?1) > 0 OR instr(lower(c.description), ?1) > 0 OR instr(lower(COALESCE(u.username, '')), ?1) > 0)
         ORDER BY instr(lower(c.name), ?1) = 1 DESC, c.updated_at DESC LIMIT ?2`,
        ...args,
      )
    ).map(toCollection);
  }

  async findById(id: string) {
    const row = await first<Row>(`${SELECT} WHERE c.id = ?`, id);
    return row && toCollection(row);
  }

  async create(id: string, userId: string, name: string, description: string, isPrivate: boolean, coverImageId: string | null, projectIds: string[]) {
    const now = nowIso();
    await batch([
      sql(
        'INSERT INTO collections (id, user_id, name, description, is_private, cover_image_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)',
        id, userId, name, description, isPrivate ? 1 : 0, coverImageId, now,
      ),
      ...this.memberStatements(id, projectIds, now),
    ]);
  }

  async update(
    id: string,
    patch: { name?: string; description?: string; isPrivate?: boolean; coverImageId?: string | null; projectIds?: string[] },
  ) {
    const now = nowIso();
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (patch.name !== undefined) sets.push(`name = ?${vals.push(patch.name)}`);
    if (patch.description !== undefined) sets.push(`description = ?${vals.push(patch.description)}`);
    if (patch.isPrivate !== undefined) sets.push(`is_private = ?${vals.push(patch.isPrivate ? 1 : 0)}`);
    if (patch.coverImageId !== undefined) sets.push(`cover_image_id = ?${vals.push(patch.coverImageId)}`);
    sets.push(`updated_at = ?${vals.push(now)}`);
    const idParam = vals.push(id);
    const [result] = await batch([
      sql(`UPDATE collections SET ${sets.join(', ')} WHERE id = ?${idParam}`, ...vals),
      ...(patch.projectIds ? this.memberStatements(id, patch.projectIds, now) : []),
    ]);
    return result.meta.changes > 0;
  }

  async remove(id: string) {
    return (await run('DELETE FROM collections WHERE id = ?', id)) > 0;
  }

  /** Unknown projects and repeats are dropped. */
  private memberStatements(id: string, projectIds: string[], now: string) {
    return [
      sql('DELETE FROM collection_projects WHERE collection_id = ?', id),
      sql(
        `INSERT INTO collection_projects (collection_id, project_id, position, created_at, updated_at)
         SELECT c.id, p.id, MIN(j.key), ?2, ?2 FROM json_each(?3) j JOIN projects p ON p.id = j.value JOIN collections c ON c.id = ?1 GROUP BY p.id`,
        id, now, JSON.stringify(projectIds),
      ),
    ];
  }
}
