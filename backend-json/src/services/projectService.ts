import type { Collection, Project } from '../types/models.js';
import type { CategoryRepository, Repository } from '../repositories/types.js';
import type { CreateProjectInput, ListProjectsQuery, UpdateProjectInput } from '../utils/schemas.js';
import { ApiError } from '../utils/apiError.js';
import { shortId, slugify } from '../utils/id.js';
import { paginate } from '../utils/paginate.js';
import type { UploadService } from './uploadService.js';

const byRecent = (a: Project, b: Project) => b.createdAt.localeCompare(a.createdAt);
const byTrending = (a: Project, b: Project) => b.popularity - a.popularity;

export class ProjectService {
  constructor(
    private readonly projects: Repository<Project>,
    private readonly categories: CategoryRepository,
    private readonly collections: Repository<Collection>,
    private readonly uploads: UploadService,
  ) {}

  async list(query: ListProjectsQuery) {
    let items = [...(await this.projects.findAll())];
    if (query.category) items = items.filter((p) => p.category === query.category);
    if (query.tag) {
      const tag = query.tag.toLowerCase();
      items = items.filter((p) => p.tags.some((t) => t.toLowerCase() === tag));
    }
    if (query.featured !== undefined) items = items.filter((p) => p.featured === query.featured);
    if (query.ids) {
      // Callers asking for specific ids want them back in the order they gave.
      const order = new Map(query.ids.map((id, i) => [id, i]));
      items = items.filter((p) => order.has(p.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    } else {
      items.sort(query.sort === 'trending' ? byTrending : byRecent);
    }
    return paginate(items, query.page, query.limit);
  }

  async get(id: string) {
    const project = await this.projects.findById(id);
    if (!project) throw ApiError.notFound('Project');
    return project;
  }

  /** Ranks by shared tags first, then same category, then popularity. */
  async related(id: string, limit: number) {
    const base = await this.get(id);
    const tags = new Set(base.tags.map((t) => t.toLowerCase()));
    const score = (p: Project) =>
      p.tags.filter((t) => tags.has(t.toLowerCase())).length * 2 +
      (p.category === base.category ? 3 : 0) +
      p.popularity / 10000;
    return (await this.projects.findAll())
      .filter((p) => p.id !== id)
      .sort((a, b) => score(b) - score(a))
      .slice(0, limit);
  }

  async create(input: CreateProjectInput) {
    await this.assertCategory(input.category);
    await this.uploads.assertExists(input.image.url);
    const now = new Date().toISOString();
    return this.projects.insert({
      ...input,
      id: `${slugify(input.title) || 'project'}-${shortId()}`,
      popularity: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  async update(id: string, patch: UpdateProjectInput) {
    const before = await this.get(id);
    if (patch.category) await this.assertCategory(patch.category);
    if (patch.image) await this.uploads.assertExists(patch.image.url);
    const updated = await this.projects.update(id, { ...patch, updatedAt: new Date().toISOString() });
    if (!updated) throw ApiError.notFound('Project');
    if (before.image.url !== updated.image.url) await this.discardImage(before.image.url);
    return updated;
  }

  async remove(id: string) {
    const project = await this.get(id);
    await this.projects.remove(id);
    for (const c of await this.collections.findAll()) {
      if (c.projectIds.includes(id)) {
        await this.collections.update(c.id, { projectIds: c.projectIds.filter((p) => p !== id) });
      }
    }
    await this.discardImage(project.image.url);
  }

  async listCategories() {
    const [categories, projects] = await Promise.all([this.categories.findAll(), this.projects.findAll()]);
    return categories.map((c) => {
      const members = projects.filter((p) => p.category === c.slug);
      const cover = members.find((p) => p.id === c.coverProjectId) ?? members[0] ?? null;
      return { slug: c.slug, name: c.name, count: members.length, image: cover?.image ?? null };
    });
  }

  async popularTags(limit = 18) {
    const tally = new Map<string, { name: string; count: number }>();
    for (const p of await this.projects.findAll()) {
      for (const t of p.tags) {
        const entry = tally.get(t.toLowerCase()) ?? { name: t, count: 0 };
        entry.count += 1;
        tally.set(t.toLowerCase(), entry);
      }
    }
    return [...tally.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
  }

  private async assertCategory(slug: string) {
    if (!(await this.categories.findAll()).some((c) => c.slug === slug)) {
      throw ApiError.badRequest('Validation failed', [{ field: 'category', message: 'Unknown category' }]);
    }
  }

  private async discardImage(url: string) {
    const stillUsed = (await this.projects.findAll()).some((p) => p.image.url === url);
    if (!stillUsed) await this.uploads.remove(url);
  }
}
