import type { Profile, ProfilePatch } from '../types/models.js';
import { imageUrl } from '../utils/imageUrl.js';
import { first, nowIso, run } from './db.js';

type Row = Omit<Profile, 'socials' | 'avatarUrl'> & { socials: string; avatarImageId: string | null; storage: 'r2' | 'static' | null; objectKey: string | null };

export class ProfileRepository {
  /** The site has a single profile: the oldest row. */
  async get() {
    const row = await first<Row & { id: string }>(
      `SELECT p.id, p.name, p.username, p.bio, p.website, p.socials, p.followers, p.following, p.avatar_image_id AS avatarImageId,
        i.storage, i.object_key AS objectKey FROM profiles p LEFT JOIN project_images i ON i.id = p.avatar_image_id ORDER BY p.created_at LIMIT 1`,
    );
    if (!row) return null;
    const { id, avatarImageId, storage, objectKey, socials, ...rest } = row;
    const profile: Profile = { ...rest, avatarUrl: storage && objectKey ? imageUrl(storage, objectKey) : null, socials: JSON.parse(socials) };
    return { id, avatarImageId, profile };
  }
  update(id: string, patch: ProfilePatch) {
    const columns: [string, unknown][] = [];
    const add = (c: string, v: unknown) => v !== undefined && columns.push([c, v]);
    add('name', patch.name);
    add('username', patch.username);
    add('bio', patch.bio);
    add('website', patch.website);
    add('socials', patch.socials && JSON.stringify(patch.socials));
    add('avatar_image_id', patch.avatarImageId);
    return run(
      `UPDATE profiles SET ${[...columns.map(([c]) => `${c} = ?`), 'updated_at = ?'].join(', ')} WHERE id = ?`,
      ...columns.map(([, v]) => v), nowIso(), id,
    );
  }
}
