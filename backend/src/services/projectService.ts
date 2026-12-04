import type { CategoryRepository } from '../repositories/categoryRepository.js';
import type { CollectionRepository } from '../repositories/collectionRepository.js';
import { isUniqueError } from '../repositories/db.js';
import type { ProjectRepository } from '../repositories/projectRepository.js';
import type { SocialRepository } from '../repositories/socialRepository.js';
import type { UserRepository } from '../repositories/userRepository.js';
import type { User } from '../types/models.js';
import { ApiError } from '../utils/apiError.js';
import { shortId, slugify } from '../utils/id.js';
import type { CreateProjectInput, ListProjectsQuery, SearchQuery, UpdateProjectInput } from '../utils/schemas.js';
import type { ImageService } from './imageService.js';
import type { LiveMediaService } from './liveMediaService.js';
import type { VideoService } from './videoService.js';

const splitWords = (q: string) => [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);

const INTENT_MAP: Record<string, string[]> = {
  fashion: [
    'Fashion outfits',
    'Fashion inspiration',
    'Korean fashion',
    'Winter fashion',
    'Casual fashion',
    'Party wear fashion',
    'Street style fashion',
    'Fashion photography',
  ],
  wedding: [
    'Wedding decoration',
    'Wedding dresses',
    'Bridal makeup',
    'Wedding photography',
    'Wedding hairstyles',
    'Wedding invitations',
    'Wedding inspiration',
  ],
  beauty: ['Beauty skincare', 'Glass skin', 'Bridal makeup', 'Natural makeup', 'Morning skin ritual'],
  decor: ['Home Decor', 'Minimalist living room', 'Bedroom ideas', 'Scandinavian interior', 'Apartment tour'],
  home: ['Home Decor', 'Cozy home', 'Interior design', 'Minimalist living room', 'DIY home crafts'],
  food: ['Food recipes', 'Pasta recipes', 'Matcha recipes', 'Breakfast ideas', 'Dinner ideas'],
  travel: ['Travel diary', 'Italy travel', 'Japan travel', 'Summer vacation', 'Coastal travel'],
  fitness: ['Fitness routine', 'Morning pilates', 'Home workout', 'Mobility stretch', 'Trail running'],
  design: ['Design inspiration', 'Graphic design', 'Typography poster', 'Motion design', 'UI/UX design'],
  art: ['Abstract art', 'Gouache painting', 'Wall art', 'Botanical print', 'Studio art'],
  architecture: ['Minimalist architecture', 'Concrete pavilion', 'Courtyard arches', 'Interior architecture'],
  diy: ['DIY crafts', 'Pottery DIY', 'Pressed flowers DIY', 'Handmade ceramics'],
};

export class ProjectService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly categories: CategoryRepository,
    private readonly images: ImageService,
    private readonly videos: VideoService,
    private readonly users: UserRepository,
    private readonly collections: CollectionRepository,
    private readonly social: SocialRepository,
    private readonly liveMedia: LiveMediaService,
  ) {}

  async list({ q, sort, feed, ...filter }: ListProjectsQuery, viewer?: User | null) {
    const words = q ? splitWords(q) : undefined;
    let followingUserIds: string[] | undefined;
    let preferredCategories: string[] | undefined;
    let resolvedSort: 'recent' | 'oldest' | 'trending' | 'title' | 'relevance' | 'for-you' | 'explore' =
      sort ?? (words ? 'relevance' : 'recent');

    if (feed === 'following') {
      followingUserIds = viewer ? await this.users.followingIds(viewer.id) : [];
      resolvedSort = 'recent';
    } else if (feed === 'trending') {
      resolvedSort = 'trending';
    } else if (feed === 'explore') {
      resolvedSort = 'explore';
    } else if (feed === 'for-you') {
      preferredCategories = viewer?.interests;
      resolvedSort = 'for-you';
    }

    return this.projects.query({
      ...filter,
      words,
      followingUserIds,
      preferredCategories,
      viewerId: viewer?.id ?? null,
      sort: resolvedSort,
    });
  }

  async search({ q, category, type, page, limit }: SearchQuery, viewer?: User | null) {
    const words = splitWords(q);
    if (!words.length) {
      return {
        items: [],
        profiles: [],
        boards: [],
        relatedTerms: [],
        meta: { page, limit, total: 0, hasMore: false },
      };
    }

    const needle = q.trim();
    if (page === 1 && viewer) {
      await this.social.recordSearch(shortId(), viewer.id, needle);
    }

    if (type === 'profiles') {
      const profiles = await this.users.searchProfiles(needle, limit, viewer?.id);
      return { items: [], profiles, boards: [], relatedTerms: [], meta: { page: 1, limit, total: profiles.length, hasMore: false } };
    }
    if (type === 'boards') {
      const boards = await this.collections.searchPublic(needle, limit, viewer?.id);
      return { items: [], profiles: [], boards, relatedTerms: [], meta: { page: 1, limit, total: boards.length, hasMore: false } };
    }

    const mediaType = type === 'images' ? 'image' : type === 'videos' ? 'video' : undefined;
    let [result, relatedTerms, profiles, boards] = await Promise.all([
      this.projects.query({ words, category, mediaType, page, limit, sort: 'relevance', viewerId: viewer?.id ?? null }),
      page === 1 ? this.projects.relatedTagsForWords(words, 8) : Promise.resolve([]),
      page === 1 && type === 'all' ? this.users.searchProfiles(needle, 6, viewer?.id) : Promise.resolve([]),
      page === 1 && type === 'all' ? this.collections.searchPublic(needle, 6, viewer?.id) : Promise.resolve([]),
    ]);

    if (result.items.length < limit) {
      const livePins = await this.liveMedia.searchLive({
        query: needle,
        category,
        type,
        page,
        limit: Math.max(8, limit - result.items.length),
      });
      if (livePins.length) {
        await this.projects.upsertLivePins(livePins);
        result = await this.projects.query({ words, category, mediaType, page, limit, sort: 'relevance', viewerId: viewer?.id ?? null });
      }
    }

    return {
      ...result,
      profiles,
      boards,
      relatedTerms,
    };
  }

  async suggestions(q: string) {
    const needle = q.trim().toLowerCase();
    const [categories, tags] = await Promise.all([this.categories.summaries(), this.projects.popularTags(80)]);
    if (!needle) {
      const popular = [
        'Fashion outfits',
        'Wedding inspiration',
        'Home Decor',
        'Korean fashion',
        ...tags.slice(0, 6).map((t) => t.name),
      ];
      return {
        popular: [...new Set(popular)].slice(0, 10),
        terms: [],
        projects: [],
        categories,
        profiles: [],
      };
    }

    const startsFirst = (a: string, b: string) =>
      Number(b.toLowerCase().startsWith(needle)) - Number(a.toLowerCase().startsWith(needle));

    const [projects, profiles] = await Promise.all([
      this.projects.titleMatches(needle, 6),
      this.users.searchProfiles(needle, 4),
    ]);

    const candidateTerms: string[] = [];
    // 1. Dynamic topic intent matches related to entered keyword
    for (const [root, phrases] of Object.entries(INTENT_MAP)) {
      if (root.includes(needle) || needle.includes(root)) {
        candidateTerms.push(...phrases);
      }
      for (const phrase of phrases) {
        if (phrase.toLowerCase().includes(needle)) candidateTerms.push(phrase);
      }
    }
    // 2. Database tag matches
    for (const t of tags) {
      if (t.name.toLowerCase().includes(needle)) candidateTerms.push(t.name);
    }
    // 3. Matching category names
    const matchingCategories = categories.filter((c) => c.name.toLowerCase().includes(needle));
    for (const c of matchingCategories) candidateTerms.push(c.name);
    // 4. Short phrases from matching pin titles
    for (const p of projects) {
      const clean = p.title.split(':')[0].trim();
      if (clean.length <= 36) candidateTerms.push(clean);
    }

    // Deduplicate case-insensitively and rank prefix matches first
    const seen = new Set<string>();
    const uniqueTerms: string[] = [];
    for (const t of candidateTerms.sort(startsFirst)) {
      const key = t.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        uniqueTerms.push(t);
      }
    }

    return {
      popular: [],
      terms: uniqueTerms.slice(0, 8),
      projects: projects.slice(0, 5).map(({ id, title, image, mediaType }) => ({ id, title, image, mediaType })),
      categories: matchingCategories,
      profiles: profiles.map(({ id, username, name, avatarUrl }) => ({ id, username, name, avatarUrl })),
    };
  }

  async get(id: string, viewerId?: string | null) {
    const project = await this.projects.findById(id, viewerId);
    if (!project || (project.isPrivate && project.userId !== viewerId)) throw ApiError.notFound('Project');
    return project;
  }

  async getBySlug(slug: string, viewerId?: string | null) {
    const project = await this.projects.findBySlug(slug, viewerId);
    if (!project || (project.isPrivate && project.userId !== viewerId)) throw ApiError.notFound('Project');
    return project;
  }

  async related(id: string, limit: number, viewerId?: string | null) {
    return this.projects.related(await this.get(id, viewerId), limit, viewerId);
  }

  async create(userId: string, { image, images, video, tags, boardId, ...fields }: CreateProjectInput) {
    await this.assertCategory(fields.category);
    const links = await this.links(images ?? [image!]);
    const videoRecord = fields.mediaType === 'video' && video?.url ? await this.videos.resolve(video.url) : null;
    const id = `${slugify(fields.title) || 'project'}-${shortId()}`;
    const slug = slugify(fields.title);
    const videoLink = videoRecord
      ? {
          storage: videoRecord.storage,
          objectKey: videoRecord.objectKey,
          contentType: videoRecord.contentType,
          sizeBytes: videoRecord.sizeBytes,
          duration: video?.duration ?? videoRecord.duration,
          width: video?.width ?? videoRecord.width,
          height: video?.height ?? videoRecord.height,
        }
      : null;

    try {
      const free = slug && !(await this.projects.findBySlug(slug, userId));
      await this.projects.create(id, free ? slug : id, userId, { ...fields, price: fields.price ?? null, isPrivate: fields.isPrivate ?? false }, tags, links, videoLink);
    } catch (e) {
      if (!isUniqueError(e)) throw e;
      await this.projects.create(id, id, userId, { ...fields, price: fields.price ?? null, isPrivate: fields.isPrivate ?? false }, tags, links, videoLink);
    }
    if (videoRecord) await this.videos.attach(videoRecord.id, id);
    if (boardId) {
      const board = await this.collections.findById(boardId);
      if (board && board.userId === userId) {
        await this.social.savePin(userId, id, board.id);
      }
    }
    return this.get(id, userId);
  }

  async update(id: string, actor: { id: string; isAdmin: boolean }, { image, images, video, tags, boardId: _boardId, ...fields }: UpdateProjectInput) {
    const before = await this.get(id, actor.id);
    if (before.userId && before.userId !== actor.id && !actor.isAdmin) throw ApiError.forbidden();
    if (fields.category) await this.assertCategory(fields.category);

    // A lone `image` swaps the cover and leaves the other images alone.
    const wanted = images ?? (image && [image, ...before.images.slice(1).filter((i) => i.url !== image.url)]);
    const links = wanted && (await this.links(wanted, id));

    let videoLink: Parameters<ProjectRepository['update']>[4] = undefined;
    let newVideoRecordId: string | null = null;
    if (fields.mediaType === 'image') {
      videoLink = null;
    } else if (video?.url && video.url !== before.video?.url) {
      const rec = await this.videos.resolve(video.url, id);
      newVideoRecordId = rec.id;
      videoLink = {
        storage: rec.storage,
        objectKey: rec.objectKey,
        contentType: rec.contentType,
        sizeBytes: rec.sizeBytes,
        duration: video.duration ?? rec.duration,
        width: video.width ?? rec.width,
        height: video.height ?? rec.height,
      };
    }

    await this.projects.update(id, fields, tags, links, videoLink);
    if (links) {
      const kept = new Set(links.map((l) => l.id));
      await this.images.discard(before.images.map((i) => i.id).filter((i) => !kept.has(i)));
    }
    if (videoLink !== undefined) {
      await this.videos.discardByProject(id);
      if (newVideoRecordId) await this.videos.attach(newVideoRecordId, id);
    }
    return this.get(id, actor.id);
  }

  async remove(id: string, actor: { id: string; isAdmin: boolean }) {
    const project = await this.get(id, actor.id);
    if (project.userId && project.userId !== actor.id && !actor.isAdmin) throw ApiError.forbidden();
    if (!(await this.projects.remove(id))) throw ApiError.notFound('Project');
    await Promise.all([
      this.images.discard(project.images.map((i) => i.id)),
      this.videos.discardByProject(id),
    ]);
  }

  listCategories() {
    return this.categories.summaries();
  }
  popularTags(limit = 18) {
    return this.projects.popularTags(limit);
  }

  private async links(images: { url: string; color?: string }[], projectId?: string) {
    const records = await this.images.resolve(images.map((i) => i.url), projectId);
    return records.map((r, i) => ({ id: r.id, color: images[i].color }));
  }
  private async assertCategory(slug: string) {
    if (!(await this.categories.exists(slug))) {
      throw ApiError.badRequest('Validation failed', [{ field: 'category', message: 'Unknown category' }]);
    }
  }
}
