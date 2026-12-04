import type { CategorySummary } from '../types/models.js';
import { imageUrl } from '../utils/imageUrl.js';
import { first, rows } from './db.js';

interface Row {
  slug: string;
  name: string;
  count: number;
  cover: string | null;
}

export class CategoryRepository {
  async exists(slug: string) {
    return (await first('SELECT 1 FROM categories WHERE slug = ?', slug)) !== null;
  }
  async summaries(): Promise<CategorySummary[]> {
    const found = await rows<Row>(
      `SELECT c.slug, c.name, (SELECT COUNT(*) FROM projects WHERE category_slug = c.slug) AS count,
        (SELECT json_object('storage', i.storage, 'key', i.object_key, 'width', i.width, 'height', i.height, 'color', i.color)
           FROM projects p JOIN project_images i ON i.project_id = p.id AND i.position = 0 WHERE p.category_slug = c.slug
           ORDER BY p.id = c.cover_project_id DESC, p.created_at DESC LIMIT 1) AS cover
       FROM categories c ORDER BY c.position, c.slug`,
    );
    return found.map(({ cover, ...c }) => {
      if (!cover) return { ...c, image: null };
      const { storage, key, ...size } = JSON.parse(cover);
      return { ...c, image: { ...size, url: imageUrl(storage, key) } };
    });
  }
}
