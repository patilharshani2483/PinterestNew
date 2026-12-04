import type { CommentItem, NotificationItem, ReportItem, SearchHistoryItem } from '../types/models.js';
import { imageUrl } from '../utils/imageUrl.js';
import { first, nowIso, rows, run } from './db.js';

interface CommentRow {
  id: string;
  projectId: string;
  userId: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  username: string;
  authorName: string;
  avatarStorage: 'r2' | 'static' | null;
  avatarKey: string | null;
}

interface NotificationRow {
  id: string;
  userId: string;
  actorId: string | null;
  type: NotificationItem['type'];
  projectId: string | null;
  commentId: string | null;
  message: string;
  isRead: number;
  createdAt: string;
  actorUsername: string | null;
  actorName: string | null;
  actorAvatarStorage: 'r2' | 'static' | null;
  actorAvatarKey: string | null;
  projectTitle: string | null;
  imgId: string | null;
  imgStorage: 'r2' | 'static' | null;
  imgKey: string | null;
  imgWidth: number | null;
  imgHeight: number | null;
  imgColor: string | null;
}

export class SocialRepository {
  // --- Comments ---
  async listComments(projectId: string): Promise<CommentItem[]> {
    const list = await rows<CommentRow>(
      `SELECT c.id, c.project_id AS projectId, c.user_id AS userId, c.parent_id AS parentId, c.body,
        c.created_at AS createdAt, c.updated_at AS updatedAt,
        u.username, u.name AS authorName, a.storage AS avatarStorage, a.object_key AS avatarKey
       FROM comments c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN project_images a ON a.id = u.avatar_image_id
       WHERE c.project_id = ?
       ORDER BY c.created_at ASC`,
      projectId,
    );
    return list.map((r) => ({
      id: r.id,
      projectId: r.projectId,
      userId: r.userId,
      parentId: r.parentId,
      body: r.body,
      author: {
        id: r.userId,
        username: r.username,
        name: r.authorName,
        avatarUrl: r.avatarStorage && r.avatarKey ? imageUrl(r.avatarStorage, r.avatarKey) : null,
      },
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async findCommentById(id: string) {
    const r = await first<CommentRow>(
      `SELECT c.id, c.project_id AS projectId, c.user_id AS userId, c.parent_id AS parentId, c.body,
        c.created_at AS createdAt, c.updated_at AS updatedAt,
        u.username, u.name AS authorName, a.storage AS avatarStorage, a.object_key AS avatarKey
       FROM comments c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN project_images a ON a.id = u.avatar_image_id
       WHERE c.id = ?`,
      id,
    );
    if (!r) return null;
    return {
      id: r.id,
      projectId: r.projectId,
      userId: r.userId,
      parentId: r.parentId,
      body: r.body,
      author: {
        id: r.userId,
        username: r.username,
        name: r.authorName,
        avatarUrl: r.avatarStorage && r.avatarKey ? imageUrl(r.avatarStorage, r.avatarKey) : null,
      },
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    } satisfies CommentItem;
  }

  async createComment(id: string, projectId: string, userId: string, body: string, parentId: string | null) {
    const now = nowIso();
    await run(
      `INSERT INTO comments (id, project_id, user_id, parent_id, body, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
      id, projectId, userId, parentId, body, now,
    );
    await run('UPDATE projects SET comments_count = comments_count + 1, updated_at = ? WHERE id = ?', now, projectId);
    return (await this.findCommentById(id))!;
  }

  async updateComment(id: string, body: string) {
    await run('UPDATE comments SET body = ?, updated_at = ? WHERE id = ?', body, nowIso(), id);
    return (await this.findCommentById(id))!;
  }

  async deleteComment(id: string, projectId: string) {
    const removed = await run('DELETE FROM comments WHERE id = ?', id);
    if (removed > 0) {
      await run(
        'UPDATE projects SET comments_count = (SELECT COUNT(*) FROM comments WHERE project_id = ?), updated_at = ? WHERE id = ?',
        projectId, nowIso(), projectId,
      );
    }
    return removed > 0;
  }

  // --- Likes ---
  async isLiked(userId: string, projectId: string) {
    return (await first('SELECT 1 FROM pin_likes WHERE user_id = ? AND project_id = ?', userId, projectId)) !== null;
  }

  async likePin(userId: string, projectId: string) {
    const now = nowIso();
    const added = await run(
      'INSERT OR IGNORE INTO pin_likes (user_id, project_id, reaction, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)',
      userId, projectId, 'like', now,
    );
    if (added > 0) {
      await run('UPDATE projects SET likes_count = likes_count + 1, popularity = popularity + 2, updated_at = ? WHERE id = ?', now, projectId);
    }
    const row = await first<{ likesCount: number }>('SELECT likes_count AS likesCount FROM projects WHERE id = ?', projectId);
    return { liked: true, likesCount: row?.likesCount ?? 0, added: added > 0 };
  }

  async unlikePin(userId: string, projectId: string) {
    const now = nowIso();
    const removed = await run('DELETE FROM pin_likes WHERE user_id = ? AND project_id = ?', userId, projectId);
    if (removed > 0) {
      await run('UPDATE projects SET likes_count = MAX(0, likes_count - 1), updated_at = ? WHERE id = ?', now, projectId);
    }
    const row = await first<{ likesCount: number }>('SELECT likes_count AS likesCount FROM projects WHERE id = ?', projectId);
    return { liked: false, likesCount: row?.likesCount ?? 0 };
  }

  // --- Saved Pins ---
  async listSavedPinIds(userId: string) {
    const list = await rows<{ projectId: string }>(
      'SELECT project_id AS projectId FROM saved_pins WHERE user_id = ? ORDER BY updated_at DESC',
      userId,
    );
    return list.map((r) => r.projectId);
  }

  async savePin(userId: string, projectId: string, boardId: string | null) {
    const now = nowIso();
    const existed = await first('SELECT 1 FROM saved_pins WHERE user_id = ? AND project_id = ?', userId, projectId);
    await run(
      `INSERT INTO saved_pins (user_id, project_id, board_id, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?4)
       ON CONFLICT(user_id, project_id) DO UPDATE SET board_id = COALESCE(excluded.board_id, saved_pins.board_id), updated_at = excluded.updated_at`,
      userId, projectId, boardId, now,
    );
    if (!existed) {
      await run('UPDATE projects SET saves_count = saves_count + 1, popularity = popularity + 3, updated_at = ? WHERE id = ?', now, projectId);
    }
    if (boardId) {
      await run(
        `INSERT OR IGNORE INTO collection_projects (collection_id, project_id, position, created_at, updated_at)
         VALUES (?1, ?2, 0, ?3, ?3)`,
        boardId, projectId, now,
      );
    }
    return { saved: true, newlySaved: !existed };
  }

  async unsavePin(userId: string, projectId: string) {
    const now = nowIso();
    const removed = await run('DELETE FROM saved_pins WHERE user_id = ? AND project_id = ?', userId, projectId);
    await run(
      `DELETE FROM collection_projects WHERE project_id = ?1 AND collection_id IN (SELECT id FROM collections WHERE user_id = ?2)`,
      projectId, userId,
    );
    if (removed > 0) {
      await run('UPDATE projects SET saves_count = MAX(0, saves_count - 1), updated_at = ? WHERE id = ?', now, projectId);
    }
    return { saved: false };
  }

  async recordShare(projectId: string) {
    const now = nowIso();
    await run('UPDATE projects SET shares_count = shares_count + 1, popularity = popularity + 2, updated_at = ? WHERE id = ?', now, projectId);
    const row = await first<{ sharesCount: number }>('SELECT shares_count AS sharesCount FROM projects WHERE id = ?', projectId);
    return { sharesCount: row?.sharesCount ?? 0 };
  }

  // --- Notifications ---
  async createNotification(input: {
    id: string;
    userId: string;
    actorId: string | null;
    type: NotificationItem['type'];
    projectId?: string | null;
    commentId?: string | null;
    message: string;
  }) {
    if (input.actorId && input.actorId === input.userId) return;
    const now = nowIso();
    await run(
      `INSERT INTO notifications (id, user_id, actor_id, type, project_id, comment_id, message, is_read, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?8)`,
      input.id,
      input.userId,
      input.actorId,
      input.type,
      input.projectId ?? null,
      input.commentId ?? null,
      input.message,
      now,
    );
  }

  async listNotifications(userId: string, limit = 40): Promise<NotificationItem[]> {
    const list = await rows<NotificationRow>(
      `SELECT n.id, n.user_id AS userId, n.actor_id AS actorId, n.type, n.project_id AS projectId, n.comment_id AS commentId,
        n.message, n.is_read AS isRead, n.created_at AS createdAt,
        u.username AS actorUsername, u.name AS actorName, a.storage AS actorAvatarStorage, a.object_key AS actorAvatarKey,
        p.title AS projectTitle,
        pi.id AS imgId, pi.storage AS imgStorage, pi.object_key AS imgKey, pi.width AS imgWidth, pi.height AS imgHeight, pi.color AS imgColor
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       LEFT JOIN project_images a ON a.id = u.avatar_image_id
       LEFT JOIN projects p ON p.id = n.project_id
       LEFT JOIN project_images pi ON pi.project_id = p.id AND pi.position = 0
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC
       LIMIT ?`,
      userId, limit,
    );
    return list.map((r) => ({
      id: r.id,
      userId: r.userId,
      actorId: r.actorId,
      actor: r.actorId && r.actorUsername
        ? {
            id: r.actorId,
            username: r.actorUsername,
            name: r.actorName ?? r.actorUsername,
            avatarUrl: r.actorAvatarStorage && r.actorAvatarKey ? imageUrl(r.actorAvatarStorage, r.actorAvatarKey) : null,
          }
        : null,
      type: r.type,
      projectId: r.projectId,
      project: r.projectId && r.imgId && r.imgStorage && r.imgKey
        ? {
            id: r.projectId,
            title: r.projectTitle ?? '',
            image: {
              id: r.imgId,
              url: imageUrl(r.imgStorage, r.imgKey),
              width: r.imgWidth ?? 400,
              height: r.imgHeight ?? 400,
              color: r.imgColor ?? '#e9e9e9',
            },
          }
        : null,
      commentId: r.commentId,
      message: r.message,
      read: r.isRead === 1,
      createdAt: r.createdAt,
    }));
  }

  async markNotificationRead(id: string, userId: string) {
    return (await run('UPDATE notifications SET is_read = 1, updated_at = ? WHERE id = ? AND user_id = ?', nowIso(), id, userId)) > 0;
  }

  async markAllNotificationsRead(userId: string) {
    await run('UPDATE notifications SET is_read = 1, updated_at = ? WHERE user_id = ? AND is_read = 0', nowIso(), userId);
  }

  // --- Search History ---
  async recordSearch(id: string, userId: string, query: string) {
    const clean = query.trim();
    if (!clean) return;
    const now = nowIso();
    await run(
      `INSERT INTO search_history (id, user_id, query, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?4)
       ON CONFLICT(user_id, query) DO UPDATE SET updated_at = excluded.updated_at`,
      id, userId, clean, now,
    );
  }

  listSearchHistory(userId: string, limit = 10) {
    return rows<SearchHistoryItem>(
      'SELECT id, query, updated_at AS updatedAt FROM search_history WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?',
      userId, limit,
    );
  }

  async removeSearchHistoryItem(userId: string, queryOrId: string) {
    return (await run('DELETE FROM search_history WHERE user_id = ? AND (id = ? OR query = ?)', userId, queryOrId, queryOrId)) > 0;
  }

  async clearSearchHistory(userId: string) {
    await run('DELETE FROM search_history WHERE user_id = ?', userId);
  }

  // --- Reports ---
  async createReport(input: { id: string; reporterId: string | null; projectId?: string | null; commentId?: string | null; reason: string; details: string }) {
    const now = nowIso();
    await run(
      `INSERT INTO reports (id, reporter_id, project_id, comment_id, reason, details, status, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'open', ?7, ?7)`,
      input.id,
      input.reporterId,
      input.projectId ?? null,
      input.commentId ?? null,
      input.reason,
      input.details,
      now,
    );
    return {
      id: input.id,
      reporterId: input.reporterId,
      projectId: input.projectId ?? null,
      commentId: input.commentId ?? null,
      reason: input.reason,
      details: input.details,
      status: 'open',
      createdAt: now,
    } satisfies ReportItem;
  }
}
