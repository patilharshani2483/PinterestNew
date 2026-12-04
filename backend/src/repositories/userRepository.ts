import type { FollowRequestItem, PinCreator, ProfilePatch, PublicUser, SocialLink, User } from '../types/models.js';
import { imageUrl } from '../utils/imageUrl.js';
import { first, nowIso, rows, run } from './db.js';

interface UserRow {
  id: string;
  email: string;
  username: string;
  name: string;
  passwordHash: string | null;
  googleId: string | null;
  role: 'user' | 'admin';
  bio: string;
  avatarImageId: string | null;
  avatarStorage: 'r2' | 'static' | null;
  avatarKey: string | null;
  coverImageId: string | null;
  coverStorage: 'r2' | 'static' | null;
  coverKey: string | null;
  website: string | null;
  socials: string;
  interests: string;
  requireFollowApproval: number;
  followers: number;
  following: number;
  createdAt: string;
}

interface FollowRequestRow {
  id: string;
  requesterId: string;
  targetId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  reqUsername: string;
  reqName: string;
  reqAvatarStorage: 'r2' | 'static' | null;
  reqAvatarKey: string | null;
  tgtUsername: string;
  tgtName: string;
  tgtAvatarStorage: 'r2' | 'static' | null;
  tgtAvatarKey: string | null;
}

const SELECT_USER = `
  SELECT u.id, u.email, u.username, u.name, u.password_hash AS passwordHash, u.google_id AS googleId,
    u.role, u.bio, u.avatar_image_id AS avatarImageId, a.storage AS avatarStorage, a.object_key AS avatarKey,
    u.cover_image_id AS coverImageId, c.storage AS coverStorage, c.object_key AS coverKey,
    u.website, u.socials, u.interests, u.require_follow_approval AS requireFollowApproval,
    u.followers_count AS followers, u.following_count AS following,
    u.created_at AS createdAt
  FROM users u
  LEFT JOIN project_images a ON a.id = u.avatar_image_id
  LEFT JOIN project_images c ON c.id = u.cover_image_id
`;

function toUser(r: UserRow): User {
  return {
    id: r.id,
    email: r.email,
    username: r.username,
    name: r.name,
    role: r.role,
    bio: r.bio,
    avatarUrl: r.avatarStorage && r.avatarKey ? imageUrl(r.avatarStorage, r.avatarKey) : null,
    coverUrl: r.coverStorage && r.coverKey ? imageUrl(r.coverStorage, r.coverKey) : null,
    website: r.website,
    socials: JSON.parse(r.socials) as SocialLink[],
    interests: JSON.parse(r.interests) as string[],
    requireFollowApproval: r.requireFollowApproval === 1,
    followers: r.followers,
    following: r.following,
    createdAt: r.createdAt,
  };
}

function toPublicUser(r: UserRow): PublicUser {
  const u = toUser(r);
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    bio: u.bio,
    avatarUrl: u.avatarUrl,
    coverUrl: u.coverUrl,
    website: u.website,
    socials: u.socials,
    requireFollowApproval: u.requireFollowApproval,
    followers: u.followers,
    following: u.following,
  };
}

function toFollowRequest(r: FollowRequestRow): FollowRequestItem {
  return {
    id: r.id,
    requesterId: r.requesterId,
    targetId: r.targetId,
    status: r.status,
    createdAt: r.createdAt,
    requester: {
      id: r.requesterId,
      username: r.reqUsername,
      name: r.reqName,
      avatarUrl: r.reqAvatarStorage && r.reqAvatarKey ? imageUrl(r.reqAvatarStorage, r.reqAvatarKey) : null,
    },
    target: {
      id: r.targetId,
      username: r.tgtUsername,
      name: r.tgtName,
      avatarUrl: r.tgtAvatarStorage && r.tgtAvatarKey ? imageUrl(r.tgtAvatarStorage, r.tgtAvatarKey) : null,
    },
  };
}

export class UserRepository {
  async findById(id: string) {
    const row = await first<UserRow>(`${SELECT_USER} WHERE u.id = ?`, id);
    return row ? toUser(row) : null;
  }

  async findRowById(id: string) {
    return first<UserRow>(`${SELECT_USER} WHERE u.id = ?`, id);
  }

  async findByIdentifier(identifier: string) {
    return first<UserRow>(`${SELECT_USER} WHERE u.email = ?1 OR u.username = ?1`, identifier);
  }

  async findByEmail(email: string) {
    return first<UserRow>(`${SELECT_USER} WHERE u.email = ?`, email);
  }

  async findByUsername(username: string) {
    const row = await first<UserRow>(`${SELECT_USER} WHERE u.username = ?`, username);
    return row ? toPublicUser(row) : null;
  }

  async findByGoogleId(googleId: string) {
    return first<UserRow>(`${SELECT_USER} WHERE u.google_id = ?`, googleId);
  }

  async create(input: {
    id: string;
    email: string;
    username: string;
    name: string;
    passwordHash: string | null;
    googleId?: string | null;
    interests?: string[];
    requireFollowApproval?: boolean;
  }) {
    const now = nowIso();
    await run(
      `INSERT INTO users (id, email, username, name, password_hash, google_id, role, bio, socials, interests, require_follow_approval, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'user', '', '[]', ?7, ?8, ?9, ?9)`,
      input.id,
      input.email,
      input.username,
      input.name,
      input.passwordHash,
      input.googleId ?? null,
      JSON.stringify(input.interests ?? []),
      input.requireFollowApproval ? 1 : 0,
      now,
    );
    return (await this.findById(input.id))!;
  }

  async updateProfile(id: string, patch: ProfilePatch) {
    const columns: [string, unknown][] = [];
    const add = (c: string, v: unknown) => v !== undefined && columns.push([c, v]);
    add('name', patch.name);
    add('username', patch.username);
    add('bio', patch.bio);
    add('website', patch.website);
    add('socials', patch.socials && JSON.stringify(patch.socials));
    add('interests', patch.interests && JSON.stringify(patch.interests));
    if (patch.requireFollowApproval !== undefined) {
      columns.push(['require_follow_approval', patch.requireFollowApproval ? 1 : 0]);
    }
    add('avatar_image_id', patch.avatarImageId);
    add('cover_image_id', patch.coverImageId);
    if (!columns.length) return 0;
    return run(
      `UPDATE users SET ${[...columns.map(([c]) => `${c} = ?`), 'updated_at = ?'].join(', ')} WHERE id = ?`,
      ...columns.map(([, v]) => v),
      nowIso(),
      id,
    );
  }

  async linkGoogleId(id: string, googleId: string) {
    return run('UPDATE users SET google_id = ?, updated_at = ? WHERE id = ?', googleId, nowIso(), id);
  }

  async updatePassword(id: string, passwordHash: string) {
    return run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', passwordHash, nowIso(), id);
  }

  async createSession(tokenHash: string, userId: string, rememberMe: boolean, expiresAt: string) {
    const now = nowIso();
    return run(
      'INSERT INTO user_sessions (token_hash, user_id, remember_me, expires_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)',
      tokenHash, userId, rememberMe ? 1 : 0, expiresAt, now,
    );
  }

  async findBySession(tokenHash: string) {
    const row = await first<UserRow>(
      `${SELECT_USER} JOIN user_sessions s ON s.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ?`,
      tokenHash, nowIso(),
    );
    return row ? toUser(row) : null;
  }

  async deleteSession(tokenHash: string) {
    return run('DELETE FROM user_sessions WHERE token_hash = ?', tokenHash);
  }

  async deleteAllSessions(userId: string) {
    return run('DELETE FROM user_sessions WHERE user_id = ?', userId);
  }

  async createPasswordReset(id: string, userId: string, tokenHash: string, expiresAt: string) {
    const now = nowIso();
    return run(
      'INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)',
      id, userId, tokenHash, expiresAt, now,
    );
  }

  async findValidReset(tokenHash: string) {
    return first<{ id: string; userId: string }>(
      'SELECT id, user_id AS userId FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?',
      tokenHash, nowIso(),
    );
  }

  async markResetUsed(id: string) {
    const now = nowIso();
    return run('UPDATE password_resets SET used_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  }

  async searchProfiles(needle: string, limit = 12, viewerId?: string) {
    const p = needle.toLowerCase();
    const list = await rows<UserRow>(
      `${SELECT_USER}
       WHERE instr(lower(u.username), ?1) > 0 OR instr(lower(u.name), ?1) > 0 OR instr(lower(u.bio), ?1) > 0
       ORDER BY instr(lower(u.username), ?1) = 1 DESC, instr(lower(u.name), ?1) = 1 DESC, u.followers_count DESC LIMIT ?2`,
      p, limit,
    );
    return this.attachFollowStatuses(list.map(toPublicUser), viewerId);
  }

  async recommended(viewerId?: string, limit = 8) {
    const list = await rows<UserRow>(
      `${SELECT_USER} ${viewerId ? 'WHERE u.id <> ?1' : ''} ORDER BY u.followers_count DESC, u.created_at DESC LIMIT ?${viewerId ? 2 : 1}`,
      ...(viewerId ? [viewerId, limit] : [limit]),
    );
    return this.attachFollowStatuses(list.map(toPublicUser), viewerId);
  }

  private async attachFollowStatuses<T extends { id: string; isFollowing?: boolean; followStatus?: 'none' | 'requested' | 'following' }>(
    list: T[],
    viewerId?: string,
  ) {
    if (!viewerId || !list.length) return list.map((item) => ({ ...item, isFollowing: false, followStatus: 'none' as const }));
    const [followingIds, pendingIds] = await Promise.all([this.followingIds(viewerId), this.pendingRequestTargetIds(viewerId)]);
    const followingSet = new Set(followingIds);
    const pendingSet = new Set(pendingIds);
    return list.map((item) => {
      const isFollowing = followingSet.has(item.id);
      const followStatus: 'none' | 'requested' | 'following' = isFollowing ? 'following' : pendingSet.has(item.id) ? 'requested' : 'none';
      return { ...item, isFollowing, followStatus };
    });
  }

  async followingIds(userId: string) {
    const list = await rows<{ id: string }>('SELECT following_id AS id FROM followers WHERE follower_id = ?', userId);
    return list.map((r) => r.id);
  }

  async pendingRequestTargetIds(requesterId: string) {
    const list = await rows<{ id: string }>(
      "SELECT target_id AS id FROM follow_requests WHERE requester_id = ? AND status = 'pending'",
      requesterId,
    );
    return list.map((r) => r.id);
  }

  async isFollowing(followerId: string, followingId: string) {
    return (await first('SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ?', followerId, followingId)) !== null;
  }

  async hasPendingRequest(requesterId: string, targetId: string) {
    return (
      (await first(
        "SELECT 1 FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending'",
        requesterId, targetId,
      )) !== null
    );
  }

  async createFollowRequest(id: string, requesterId: string, targetId: string) {
    const now = nowIso();
    const existing = await first<{ id: string; status: string }>(
      'SELECT id, status FROM follow_requests WHERE requester_id = ? AND target_id = ?',
      requesterId, targetId,
    );
    if (existing) {
      if (existing.status === 'pending') return { id: existing.id, newlyCreated: false };
      await run(
        "UPDATE follow_requests SET status = 'pending', updated_at = ? WHERE id = ?",
        now, existing.id,
      );
      return { id: existing.id, newlyCreated: true };
    }
    await run(
      "INSERT INTO follow_requests (id, requester_id, target_id, status, created_at, updated_at) VALUES (?1, ?2, ?3, 'pending', ?4, ?4)",
      id, requesterId, targetId, now,
    );
    return { id, newlyCreated: true };
  }

  async cancelFollowRequest(requesterId: string, targetId: string) {
    return (await run('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', requesterId, targetId)) > 0;
  }

  async findFollowRequestById(id: string) {
    const row = await first<FollowRequestRow>(
      `SELECT fr.id, fr.requester_id AS requesterId, fr.target_id AS targetId, fr.status, fr.created_at AS createdAt,
        ru.username AS reqUsername, ru.name AS reqName, ra.storage AS reqAvatarStorage, ra.object_key AS reqAvatarKey,
        tu.username AS tgtUsername, tu.name AS tgtName, ta.storage AS tgtAvatarStorage, ta.object_key AS tgtAvatarKey
       FROM follow_requests fr
       JOIN users ru ON ru.id = fr.requester_id
       LEFT JOIN project_images ra ON ra.id = ru.avatar_image_id
       JOIN users tu ON tu.id = fr.target_id
       LEFT JOIN project_images ta ON ta.id = tu.avatar_image_id
       WHERE fr.id = ?`,
      id,
    );
    return row ? toFollowRequest(row) : null;
  }

  async listFollowRequests(userId: string) {
    const [incoming, outgoing] = await Promise.all([
      rows<FollowRequestRow>(
        `SELECT fr.id, fr.requester_id AS requesterId, fr.target_id AS targetId, fr.status, fr.created_at AS createdAt,
          ru.username AS reqUsername, ru.name AS reqName, ra.storage AS reqAvatarStorage, ra.object_key AS reqAvatarKey,
          tu.username AS tgtUsername, tu.name AS tgtName, ta.storage AS tgtAvatarStorage, ta.object_key AS tgtAvatarKey
         FROM follow_requests fr
         JOIN users ru ON ru.id = fr.requester_id
         LEFT JOIN project_images ra ON ra.id = ru.avatar_image_id
         JOIN users tu ON tu.id = fr.target_id
         LEFT JOIN project_images ta ON ta.id = tu.avatar_image_id
         WHERE fr.target_id = ? AND fr.status = 'pending'
         ORDER BY fr.created_at DESC`,
        userId,
      ),
      rows<FollowRequestRow>(
        `SELECT fr.id, fr.requester_id AS requesterId, fr.target_id AS targetId, fr.status, fr.created_at AS createdAt,
          ru.username AS reqUsername, ru.name AS reqName, ra.storage AS reqAvatarStorage, ra.object_key AS reqAvatarKey,
          tu.username AS tgtUsername, tu.name AS tgtName, ta.storage AS tgtAvatarStorage, ta.object_key AS tgtAvatarKey
         FROM follow_requests fr
         JOIN users ru ON ru.id = fr.requester_id
         LEFT JOIN project_images ra ON ra.id = ru.avatar_image_id
         JOIN users tu ON tu.id = fr.target_id
         LEFT JOIN project_images ta ON ta.id = tu.avatar_image_id
         WHERE fr.requester_id = ? AND fr.status = 'pending'
         ORDER BY fr.created_at DESC`,
        userId,
      ),
    ]);
    return {
      incoming: incoming.map(toFollowRequest),
      outgoing: outgoing.map(toFollowRequest),
    };
  }

  async acceptFollowRequest(reqItem: FollowRequestItem) {
    const now = nowIso();
    await run("UPDATE follow_requests SET status = 'accepted', updated_at = ? WHERE id = ?", now, reqItem.id);
    await this.follow(reqItem.requesterId, reqItem.targetId);
  }

  async declineFollowRequest(id: string) {
    return (await run("DELETE FROM follow_requests WHERE id = ? AND status = 'pending'", id)) > 0;
  }

  async follow(followerId: string, followingId: string) {
    const now = nowIso();
    const inserted = await run(
      'INSERT OR IGNORE INTO followers (follower_id, following_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)',
      followerId, followingId, now,
    );
    if (inserted > 0) {
      await run('UPDATE users SET followers_count = followers_count + 1, updated_at = ? WHERE id = ?', now, followingId);
      await run('UPDATE users SET following_count = following_count + 1, updated_at = ? WHERE id = ?', now, followerId);
      await run("UPDATE profiles SET followers = followers + 1, updated_at = ? WHERE id = 'main' AND EXISTS (SELECT 1 FROM users WHERE id = ? AND username = profiles.username)", now, followingId);
    }
    return inserted > 0;
  }

  async unfollow(followerId: string, followingId: string) {
    const now = nowIso();
    const removed = await run('DELETE FROM followers WHERE follower_id = ? AND following_id = ?', followerId, followingId);
    await run('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', followerId, followingId);
    if (removed > 0) {
      await run('UPDATE users SET followers_count = MAX(0, followers_count - 1), updated_at = ? WHERE id = ?', now, followingId);
      await run('UPDATE users SET following_count = MAX(0, following_count - 1), updated_at = ? WHERE id = ?', now, followerId);
      await run("UPDATE profiles SET followers = MAX(0, followers - 1), updated_at = ? WHERE id = 'main' AND EXISTS (SELECT 1 FROM users WHERE id = ? AND username = profiles.username)", now, followingId);
    }
    return removed > 0;
  }

  async listFollowers(userId: string, viewerId?: string): Promise<PinCreator[]> {
    const list = await rows<{ id: string; username: string; name: string; storage: 'r2' | 'static' | null; key: string | null }>(
      `SELECT u.id, u.username, u.name, a.storage, a.object_key AS key
       FROM followers f JOIN users u ON u.id = f.follower_id
       LEFT JOIN project_images a ON a.id = u.avatar_image_id
       WHERE f.following_id = ? ORDER BY f.created_at DESC LIMIT 100`,
      userId,
    );
    return this.attachFollowStatuses(
      list.map((r) => ({
        id: r.id,
        username: r.username,
        name: r.name,
        avatarUrl: r.storage && r.key ? imageUrl(r.storage, r.key) : null,
      })),
      viewerId,
    );
  }

  async listFollowing(userId: string, viewerId?: string): Promise<PinCreator[]> {
    const list = await rows<{ id: string; username: string; name: string; storage: 'r2' | 'static' | null; key: string | null }>(
      `SELECT u.id, u.username, u.name, a.storage, a.object_key AS key
       FROM followers f JOIN users u ON u.id = f.following_id
       LEFT JOIN project_images a ON a.id = u.avatar_image_id
       WHERE f.follower_id = ? ORDER BY f.created_at DESC LIMIT 100`,
      userId,
    );
    return this.attachFollowStatuses(
      list.map((r) => ({
        id: r.id,
        username: r.username,
        name: r.name,
        avatarUrl: r.storage && r.key ? imageUrl(r.storage, r.key) : null,
      })),
      viewerId,
    );
  }
}
