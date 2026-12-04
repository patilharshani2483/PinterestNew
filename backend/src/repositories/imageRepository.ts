import type { ImageRecord } from '../types/models.js';
import { first, nowIso, rows, run } from './db.js';

const COLUMNS = `id, project_id AS projectId, storage, object_key AS objectKey, content_type AS contentType,
  size_bytes AS sizeBytes, width, height, color, position`;

const IN_USE_GUARD = `
  project_id IS NULL AND storage = 'r2'
  AND NOT EXISTS (SELECT 1 FROM profiles WHERE avatar_image_id = project_images.id)
  AND NOT EXISTS (SELECT 1 FROM users WHERE avatar_image_id = project_images.id OR cover_image_id = project_images.id)
  AND NOT EXISTS (SELECT 1 FROM collections WHERE cover_image_id = project_images.id)
`;

export class ImageRepository {
  findById(id: string) {
    return first<ImageRecord>(`SELECT ${COLUMNS} FROM project_images WHERE id = ?`, id);
  }
  findByKey(storage: string, key: string) {
    return first<ImageRecord>(`SELECT ${COLUMNS} FROM project_images WHERE storage = ? AND object_key = ?`, storage, key);
  }
  findByProject(projectId: string) {
    return rows<ImageRecord>(`SELECT ${COLUMNS} FROM project_images WHERE project_id = ? ORDER BY position`, projectId);
  }
  insert(i: ImageRecord) {
    const now = nowIso();
    return run(
      `INSERT INTO project_images (id, project_id, storage, object_key, content_type, size_bytes, width, height, color, position, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`,
      i.id, i.projectId, i.storage, i.objectKey, i.contentType, i.sizeBytes, i.width, i.height, i.color, i.position, now,
    );
  }
  /** Points an existing row at new bytes. Guarded by the old key so two replacements can't both win. */
  replace(id: string, oldKey: string, i: ImageRecord) {
    return run(
      `UPDATE project_images SET storage = ?, object_key = ?, content_type = ?, size_bytes = ?, width = ?, height = ?, color = ?, updated_at = ?
       WHERE id = ? AND object_key = ?`,
      i.storage, i.objectKey, i.contentType, i.sizeBytes, i.width, i.height, i.color, nowIso(), id, oldKey,
    );
  }
  /** Only removes rows nothing uses any more. */
  deleteUnused(ids: string[]) {
    return run(
      `DELETE FROM project_images WHERE id IN (SELECT value FROM json_each(?)) AND ${IN_USE_GUARD}`,
      JSON.stringify(ids),
    );
  }
  /** Of the given images, those that are in R2 and that nothing uses. */
  unused(ids: string[]) {
    return rows<{ id: string; objectKey: string }>(
      `SELECT id, object_key AS objectKey FROM project_images WHERE id IN (SELECT value FROM json_each(?)) AND ${IN_USE_GUARD}`,
      JSON.stringify(ids),
    );
  }
  async staleIds(before: string) {
    const found = await rows<{ id: string }>(
      `SELECT id FROM project_images WHERE ${IN_USE_GUARD} AND updated_at < ? LIMIT 500`,
      before,
    );
    return found.map((r) => r.id);
  }
}
