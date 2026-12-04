import type { Collection, Project } from '../types/models.js';
import type { Repository } from '../repositories/types.js';
import type { CreateCollectionInput, UpdateCollectionInput } from '../utils/schemas.js';
import { ApiError } from '../utils/apiError.js';
import { shortId, slugify } from '../utils/id.js';

export class CollectionService {
  constructor(
    private readonly collections: Repository<Collection>,
    private readonly projects: Repository<Project>,
  ) {}

  list() {
    return this.collections.findAll();
  }

  async create(input: CreateCollectionInput) {
    await this.assertNameFree(input.name);
    const now = new Date().toISOString();
    return this.collections.insert({
      ...input,
      projectIds: await this.knownIds(input.projectIds),
      id: `${slugify(input.name) || 'board'}-${shortId()}`,
      createdAt: now,
      updatedAt: now,
    });
  }

  async update(id: string, patch: UpdateCollectionInput) {
    if (patch.name) await this.assertNameFree(patch.name, id);
    const updated = await this.collections.update(id, {
      ...patch,
      ...(patch.projectIds && { projectIds: await this.knownIds(patch.projectIds) }),
      updatedAt: new Date().toISOString(),
    });
    if (!updated) throw ApiError.notFound('Collection');
    return updated;
  }

  async remove(id: string) {
    if (!(await this.collections.remove(id))) throw ApiError.notFound('Collection');
  }

  private async assertNameFree(name: string, exceptId?: string) {
    const taken = (await this.collections.findAll()).some(
      (c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw ApiError.conflict('You already have a board with that name');
  }

  private async knownIds(ids: string[]) {
    const known = new Set((await this.projects.findAll()).map((p) => p.id));
    return [...new Set(ids)].filter((id) => known.has(id));
  }
}
