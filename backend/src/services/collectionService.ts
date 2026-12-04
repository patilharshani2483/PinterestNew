import type { CollectionRepository } from '../repositories/collectionRepository.js';
import { isUniqueError } from '../repositories/db.js';
import type { ImageService } from './imageService.js';
import { ApiError } from '../utils/apiError.js';
import { shortId, slugify } from '../utils/id.js';
import type { CreateCollectionInput, UpdateCollectionInput } from '../utils/schemas.js';

const nameTaken = (e: unknown) => (isUniqueError(e) ? ApiError.conflict('You already have a board with that name') : e);

export class CollectionService {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly images: ImageService,
  ) {}

  list(viewerId?: string | null, ownerUserId?: string) {
    return this.collections.findAll(viewerId, ownerUserId);
  }

  async getForViewer(id: string, viewerId?: string | null) {
    const board = await this.get(id);
    if (board.isPrivate && board.userId !== viewerId) throw ApiError.notFound('Collection');
    return board;
  }

  async create(userId: string, input: CreateCollectionInput) {
    const id = `${slugify(input.name) || 'board'}-${shortId()}`;
    const coverImageId = input.coverUrl ? (await this.images.resolve([input.coverUrl]))[0].id : null;
    try {
      await this.collections.create(id, userId, input.name, input.description, input.isPrivate, coverImageId, input.projectIds);
    } catch (e) {
      throw nameTaken(e);
    }
    return this.get(id);
  }

  async update(id: string, actor: { id: string; isAdmin: boolean }, patch: UpdateCollectionInput) {
    const before = await this.get(id);
    if (before.userId !== actor.id && !actor.isAdmin) throw ApiError.forbidden();
    const coverImageId = patch.coverUrl ? (await this.images.resolve([patch.coverUrl]))[0].id : patch.coverUrl;
    try {
      await this.collections.update(id, {
        name: patch.name,
        description: patch.description,
        isPrivate: patch.isPrivate,
        coverImageId,
        projectIds: patch.projectIds,
      });
    } catch (e) {
      throw nameTaken(e);
    }
    if (before.coverImageId && coverImageId !== undefined && coverImageId !== before.coverImageId) {
      await this.images.discard([before.coverImageId]);
    }
    return this.get(id);
  }

  async remove(id: string, actor: { id: string; isAdmin: boolean }) {
    const before = await this.get(id);
    if (before.userId !== actor.id && !actor.isAdmin) throw ApiError.forbidden();
    if (!(await this.collections.remove(id))) throw ApiError.notFound('Collection');
    if (before.coverImageId) await this.images.discard([before.coverImageId]);
  }

  private async get(id: string) {
    const found = await this.collections.findById(id);
    if (!found) throw ApiError.notFound('Collection');
    return found;
  }
}
