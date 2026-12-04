import { isUniqueError } from '../repositories/db.js';
import type { ProfileRepository } from '../repositories/profileRepository.js';
import type { UserRepository } from '../repositories/userRepository.js';
import { ApiError } from '../utils/apiError.js';
import type { UpdateProfileInput } from '../utils/schemas.js';
import type { ImageService } from './imageService.js';

export class ProfileService {
  constructor(
    private readonly profiles: ProfileRepository,
    private readonly users: UserRepository,
    private readonly images: ImageService,
  ) {}

  async get(viewerId?: string | null) {
    if (viewerId) {
      const user = await this.users.findById(viewerId);
      if (user) {
        return {
          id: user.id,
          name: user.name,
          username: user.username,
          bio: user.bio,
          avatarUrl: user.avatarUrl,
          coverUrl: user.coverUrl,
          website: user.website,
          socials: user.socials,
          interests: user.interests,
          requireFollowApproval: user.requireFollowApproval,
          followers: user.followers,
          following: user.following,
        };
      }
    }
    return (await this.row()).profile;
  }

  async update(userId: string, { avatarUrl, coverUrl, ...patch }: UpdateProfileInput) {
    const userRow = await this.users.findRowById(userId);
    if (!userRow) throw ApiError.notFound('User');

    const avatarImageId = avatarUrl ? (await this.images.resolve([avatarUrl]))[0].id : avatarUrl;
    const coverImageId = coverUrl ? (await this.images.resolve([coverUrl]))[0].id : coverUrl;

    try {
      await this.users.updateProfile(userId, { ...patch, avatarImageId, coverImageId });
    } catch (e) {
      if (isUniqueError(e)) throw ApiError.conflict('That username is already taken');
      throw e;
    }

    if (userId === 'user-saurav') {
      const before = await this.profiles.get();
      if (before) {
        await this.profiles.update(before.id, { ...patch, avatarImageId });
      }
    }

    const toDiscard: string[] = [];
    if (userRow.avatarImageId && avatarImageId !== undefined && avatarImageId !== userRow.avatarImageId) {
      toDiscard.push(userRow.avatarImageId);
    }
    if (userRow.coverImageId && coverImageId !== undefined && coverImageId !== userRow.coverImageId) {
      toDiscard.push(userRow.coverImageId);
    }
    if (toDiscard.length) await this.images.discard(toDiscard);

    return this.get(userId);
  }

  private async row() {
    const row = await this.profiles.get();
    if (!row) throw ApiError.notFound('Profile');
    return row;
  }
}
