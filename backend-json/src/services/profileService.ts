import type { ProfileRepository } from '../repositories/types.js';
import type { UpdateProfileInput } from '../utils/schemas.js';
import type { UploadService } from './uploadService.js';

export class ProfileService {
  constructor(
    private readonly profile: ProfileRepository,
    private readonly uploads: UploadService,
  ) {}

  get() {
    return this.profile.get();
  }

  async update(patch: UpdateProfileInput) {
    const before = await this.profile.get();
    if (patch.avatarUrl) await this.uploads.assertExists(patch.avatarUrl);
    const after = await this.profile.update(patch);
    if (before.avatarUrl && before.avatarUrl !== after.avatarUrl) await this.uploads.remove(before.avatarUrl);
    return after;
  }
}
