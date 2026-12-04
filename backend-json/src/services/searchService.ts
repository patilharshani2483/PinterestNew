import type { Project } from '../types/models.js';
import type { CategoryRepository, Repository } from '../repositories/types.js';
import type { SearchQuery } from '../utils/schemas.js';
import { paginate } from '../utils/paginate.js';
import type { ProjectService } from './projectService.js';

export class SearchService {
  constructor(
    private readonly projects: Repository<Project>,
    private readonly categories: CategoryRepository,
    private readonly projectService: ProjectService,
  ) {}

  /** Every word must match somewhere; title outranks tags, category, then description. */
  async search({ q, category, page, limit }: SearchQuery) {
    const names = await this.categoryNames();
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const scored = (await this.projects.findAll())
      .filter((p) => !category || p.category === category)
      .map((p) => ({ p, score: this.score(p, names.get(p.category) ?? '', words) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || b.p.popularity - a.p.popularity)
      .map(({ p }) => p);
    return paginate(words.length ? scored : [], page, limit);
  }

  async suggestions(q: string) {
    const needle = q.toLowerCase();
    const [projects, categories, tags] = await Promise.all([
      this.projects.findAll(),
      this.projectService.listCategories(),
      this.projectService.popularTags(60),
    ]);
    if (!needle) {
      return { popular: tags.slice(0, 8).map((t) => t.name), terms: [], projects: [], categories };
    }
    const startsFirst = (a: string, b: string) =>
      Number(b.toLowerCase().startsWith(needle)) - Number(a.toLowerCase().startsWith(needle));
    const terms = tags.map((t) => t.name).filter((n) => n.toLowerCase().includes(needle)).sort(startsFirst).slice(0, 5);
    const matches = projects
      .filter((p) => p.title.toLowerCase().includes(needle))
      .sort((a, b) => startsFirst(a.title, b.title) || b.popularity - a.popularity)
      .slice(0, 5)
      .map((p) => ({ id: p.id, title: p.title, image: p.image }));
    return {
      popular: [],
      terms,
      projects: matches,
      categories: categories.filter((c) => c.name.toLowerCase().includes(needle)),
    };
  }

  private async categoryNames() {
    return new Map((await this.categories.findAll()).map((c) => [c.slug, c.name]));
  }

  private score(p: Project, categoryName: string, words: string[]) {
    const title = p.title.toLowerCase();
    const tags = p.tags.map((t) => t.toLowerCase());
    const category = categoryName.toLowerCase();
    const description = p.description.toLowerCase();
    let total = 0;
    for (const w of words) {
      let best = 0;
      if (title.startsWith(w)) best = 12;
      else if (title.includes(w)) best = 10;
      else if (tags.includes(w)) best = 9;
      else if (tags.some((t) => t.includes(w))) best = 6;
      else if (category.includes(w)) best = 5;
      else if (description.includes(w)) best = 2;
      if (!best) return 0;
      total += best;
    }
    return total;
  }
}
