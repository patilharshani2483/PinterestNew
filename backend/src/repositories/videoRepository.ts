import type { VideoRecord } from '../types/models.js';
import { first, nowIso, rows, run } from './db.js';

const COLUMNS = `id, project_id AS projectId, storage, object_key AS objectKey, content_type AS contentType,
  size_bytes AS sizeBytes, duration, width, height`;

export class VideoRepository {
  findById(id: string) {
    return first<VideoRecord>(`SELECT ${COLUMNS} FROM pin_videos WHERE id = ?`, id);
  }
  findByKey(storage: string, key: string) {
    return first<VideoRecord>(`SELECT ${COLUMNS} FROM pin_videos WHERE storage = ? AND object_key = ?`, storage, key);
  }
  findByProject(projectId: string) {
    return first<VideoRecord>(`SELECT ${COLUMNS} FROM pin_videos WHERE project_id = ?`, projectId);
  }
  insert(v: VideoRecord) {
    const now = nowIso();
    return run(
      `INSERT INTO pin_videos (id, project_id, storage, object_key, content_type, size_bytes, duration, width, height, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)`,
      v.id, v.projectId, v.storage, v.objectKey, v.contentType, v.sizeBytes, v.duration, v.width, v.height, now,
    );
  }
  attachToProject(id: string, projectId: string) {
    return run('UPDATE pin_videos SET project_id = ?, updated_at = ? WHERE id = ?', projectId, nowIso(), id);
  }
  detachProject(projectId: string) {
    return run('UPDATE pin_videos SET project_id = NULL, updated_at = ? WHERE project_id = ?', nowIso(), projectId);
  }
  unused(ids: string[]) {
    return rows<{ id: string; objectKey: string }>(
      `SELECT id, object_key AS objectKey FROM pin_videos WHERE id IN (SELECT value FROM json_each(?)) AND project_id IS NULL AND storage = 'r2'`,
      JSON.stringify(ids),
    );
  }
  deleteUnused(ids: string[]) {
    return run(
      `DELETE FROM pin_videos WHERE id IN (SELECT value FROM json_each(?)) AND project_id IS NULL AND storage = 'r2'`,
      JSON.stringify(ids),
    );
  }
  async staleIds(before: string) {
    const found = await rows<{ id: string }>(
      `SELECT id FROM pin_videos WHERE project_id IS NULL AND storage = 'r2' AND updated_at < ? LIMIT 500`,
      before,
    );
    return found.map((r) => r.id);
  }
}
