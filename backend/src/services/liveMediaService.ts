import { createHash } from 'node:crypto';
import { env } from '../config/env.js';

export interface LivePinCandidate {
  id: string;
  title: string;
  description: string;
  category: string;
  mediaType: 'image' | 'video';
  imageUrl: string;
  width: number;
  height: number;
  color: string;
  videoUrl?: string | null;
  videoContentType?: string | null;
  videoDuration?: number;
  websiteUrl?: string | null;
  tags: string[];
  popularity: number;
}

const CATEGORY_KEYWORDS: Array<[string, RegExp]> = [
  ['fashion', /\b(fashion|outfit|outfits|street\s*style|dress|coat|blazer|denim|clothing|apparel|lookbook)\b/i],
  ['wedding', /\b(wedding|bridal|bride|bouquet|groom|ceremony|lehenga)\b/i],
  ['beauty', /\b(beauty|skincare|makeup|lip|serum|cosmetic|glow)\b/i],
  ['home-decor', /\b(decor|interior|bedroom|living\s*room|kitchen|furniture|minimalist\s*home)\b/i],
  ['food', /\b(food|recipe|pasta|matcha|coffee|cake|baking|dessert|breakfast|dinner)\b/i],
  ['travel', /\b(travel|vacation|beach|mountain|coast|cityscape|italy|kyoto|paris)\b/i],
  ['photography', /\b(photo|photography|portrait|camera|35mm|film|street\s*photo)\b/i],
  ['art', /\b(art|painting|drawing|sketch|watercolor|gouache|illustration|sculpture)\b/i],
  ['architecture', /\b(architecture|building|pavilion|arch|courtyard|facade|concrete)\b/i],
  ['fitness', /\b(fitness|workout|pilates|yoga|gym|running|stretch)\b/i],
  ['diy', /\b(diy|craft|pottery|ceramic|handmade|crochet|origami)\b/i],
  ['design', /\b(design|poster|typography|branding|graphic|ui|ux|logo)\b/i],
  ['technology', /\b(tech|technology|synth|gadget|hardware|computer|code|robotics)\b/i],
];

const inferCategory = (query: string, explicitCategory?: string) => {
  if (explicitCategory) return explicitCategory;
  for (const [slug, re] of CATEGORY_KEYWORDS) {
    if (re.test(query)) return slug;
  }
  return 'lifestyle';
};

const shortHash = (input: string) => createHash('sha256').update(input).digest('hex').slice(0, 12);
const cleanText = (raw: string | undefined | null, max = 110) =>
  (raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^File:/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const isHttpsUrl = (url: unknown): url is string => typeof url === 'string' && url.startsWith('https://');
const isRasterImageUrl = (url: string) => /\.(jpe?g|png|webp)(\?.*)?$/i.test(url) || url.includes('/thumb');

export class LiveMediaService {
  /** Fetches real-time photos & videos for any query from Pexels (if key configured), Openverse, and Wikimedia Commons. */
  async searchLive(options: {
    query: string;
    category?: string;
    type: 'all' | 'images' | 'videos';
    page: number;
    limit: number;
  }): Promise<LivePinCandidate[]> {
    const q = options.query.trim();
    if (!/[a-zA-Z]{2,}/.test(q)) return [];
    const targetCategory = inferCategory(q, options.category);
    const words = q
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .slice(0, 5);
    const baseTags = [...new Set([q.slice(0, 30), ...words, targetCategory.replace('-', ' ')])].slice(0, 6);

    const results: LivePinCandidate[] = [];

    // 1. Pexels API when key is configured (optional, high-aesthetic photos & MP4 videos)
    if (env.pexelsApiKey) {
      const pexelsItems = await this.fetchPexels(q, options.type, options.page, Math.min(options.limit, 12), targetCategory, baseTags);
      results.push(...pexelsItems);
      if (results.length >= Math.min(options.limit, 10)) return results;
    }

    // 2. Openverse keyless Creative Commons photography search (images)
    if (options.type === 'all' || options.type === 'images') {
      const ovItems = await this.fetchOpenverse(q, options.page, Math.min(options.limit, 14), targetCategory, baseTags);
      results.push(...ovItems);
    }

    // 3. Wikimedia Commons keyless API (videos always when videos requested, or bitmap image fallback)
    if (options.type === 'videos' || (options.type === 'all' && results.length < 8) || (options.type === 'images' && results.length < 4)) {
      const wmKind = options.type === 'videos' ? 'video' : 'bitmap';
      const wmItems = await this.fetchWikimedia(q, wmKind, options.page, 10, targetCategory, baseTags);
      results.push(...wmItems);
    }

    return results.slice(0, options.limit);
  }

  private async fetchOpenverse(
    q: string,
    page: number,
    pageSize: number,
    category: string,
    tags: string[],
  ): Promise<LivePinCandidate[]> {
    try {
      const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page=${page}&page_size=${pageSize}&mature=false`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'PinterestStyleApp/1.0' },
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        results?: Array<{
          id?: string;
          title?: string;
          url?: string;
          thumbnail?: string;
          width?: number | null;
          height?: number | null;
          creator?: string | null;
          creator_url?: string | null;
        }>;
      };
      const out: LivePinCandidate[] = [];
      for (const item of data.results ?? []) {
        const rawUrl = isHttpsUrl(item.url) && isRasterImageUrl(item.url) ? item.url : isHttpsUrl(item.thumbnail) ? item.thumbnail : null;
        if (!rawUrl) continue;
        const w = item.width && item.width >= 200 ? Math.min(item.width, 1600) : 720;
        const h = item.height && item.height >= 200 ? Math.min(item.height, 2000) : 960;
        const title = cleanText(item.title, 100) || cleanText(q, 60);
        const creator = cleanText(item.creator, 40);
        out.push({
          id: `live-ov-${shortHash(item.id || rawUrl)}`,
          title,
          description: creator ? `Discovered live for “${q}” · Credit: ${creator}` : `Discovered live for “${q}”`,
          category,
          mediaType: 'image',
          imageUrl: rawUrl,
          width: w,
          height: h,
          color: '#e6e3dd',
          websiteUrl: isHttpsUrl(item.creator_url) ? item.creator_url : null,
          tags,
          popularity: 420,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  private async fetchWikimedia(
    q: string,
    kind: 'bitmap' | 'video',
    page: number,
    limit: number,
    category: string,
    tags: string[],
  ): Promise<LivePinCandidate[]> {
    try {
      const offset = (page - 1) * limit;
      const gsr = `${q} filetype:${kind}`;
      const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=${limit}&gsroffset=${offset}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=640&gsrsearch=${encodeURIComponent(gsr)}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'PinterestStyleApp/1.0' },
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              pageid?: number;
              title?: string;
              imageinfo?: Array<{
                url?: string;
                thumburl?: string;
                descriptionurl?: string;
                thumbwidth?: number;
                thumbheight?: number;
                width?: number;
                height?: number;
                mime?: string;
                duration?: number;
                extmetadata?: { Artist?: { value?: string }; ImageDescription?: { value?: string } };
              }>;
            }
          >;
        };
      };
      const out: LivePinCandidate[] = [];
      for (const pageObj of Object.values(data.query?.pages ?? {})) {
        const info = pageObj.imageinfo?.[0];
        if (!info?.mime) continue;
        const isImg = kind === 'bitmap' && ['image/jpeg', 'image/png', 'image/webp'].includes(info.mime);
        const isVid = kind === 'video' && ['video/webm', 'video/mp4'].includes(info.mime);
        if (!isImg && !isVid) continue;
        const poster = isHttpsUrl(info.thumburl) ? info.thumburl : isImg && isHttpsUrl(info.url) ? info.url : null;
        if (!poster) continue;
        const videoUrl = isVid && isHttpsUrl(info.url) ? info.url : null;
        if (isVid && !videoUrl) continue;

        const w = info.thumbwidth && info.thumbwidth >= 150 ? info.thumbwidth : info.width && info.width >= 150 ? info.width : 640;
        const h = info.thumbheight && info.thumbheight >= 150 ? info.thumbheight : info.height && info.height >= 150 ? info.height : 480;
        const title = cleanText(pageObj.title, 100) || cleanText(q, 60);
        const desc = cleanText(info.extmetadata?.ImageDescription?.value, 180) || `Live media result for “${q}”`;

        out.push({
          id: `live-wm-${pageObj.pageid ?? shortHash(poster)}`,
          title,
          description: desc,
          category,
          mediaType: isVid ? 'video' : 'image',
          imageUrl: poster,
          width: w,
          height: h,
          color: '#dad6ce',
          videoUrl,
          videoContentType: isVid ? info.mime : null,
          videoDuration: isVid ? Math.max(1, Math.round(info.duration ?? 6)) : 0,
          websiteUrl: isHttpsUrl(info.descriptionurl) ? info.descriptionurl : null,
          tags,
          popularity: 410,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  private async fetchPexels(
    q: string,
    type: 'all' | 'images' | 'videos',
    page: number,
    perPage: number,
    category: string,
    tags: string[],
  ): Promise<LivePinCandidate[]> {
    const out: LivePinCandidate[] = [];
    const headers = { Authorization: env.pexelsApiKey, Accept: 'application/json' };
    try {
      if (type === 'all' || type === 'images') {
        const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&page=${page}&per_page=${perPage}`, {
          headers,
          signal: AbortSignal.timeout(3500),
        });
        if (r.ok) {
          const data = (await r.json()) as {
            photos?: Array<{
              id: number;
              width: number;
              height: number;
              avg_color?: string;
              url?: string;
              alt?: string;
              photographer?: string;
              src?: { large?: string; medium?: string };
            }>;
          };
          for (const ph of data.photos ?? []) {
            const img = ph.src?.large || ph.src?.medium;
            if (!isHttpsUrl(img)) continue;
            out.push({
              id: `live-px-${ph.id}`,
              title: cleanText(ph.alt, 100) || cleanText(q, 60),
              description: ph.photographer ? `Photo by ${ph.photographer}` : `Live photo for “${q}”`,
              category,
              mediaType: 'image',
              imageUrl: img,
              width: ph.width || 800,
              height: ph.height || 1000,
              color: ph.avg_color || '#e5e5e0',
              websiteUrl: isHttpsUrl(ph.url) ? ph.url : null,
              tags,
              popularity: 460,
            });
          }
        }
      }
      if (type === 'all' || type === 'videos') {
        const r = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&page=${page}&per_page=${Math.min(perPage, 6)}`, {
          headers,
          signal: AbortSignal.timeout(3500),
        });
        if (r.ok) {
          const data = (await r.json()) as {
            videos?: Array<{
              id: number;
              width: number;
              height: number;
              duration: number;
              image?: string;
              url?: string;
              user?: { name?: string };
              video_files?: Array<{ link?: string; file_type?: string; width?: number }>;
            }>;
          };
          for (const vd of data.videos ?? []) {
            const file =
              vd.video_files?.find((f) => f.file_type === 'video/mp4' && (f.width ?? 0) <= 960) ??
              vd.video_files?.find((f) => f.file_type === 'video/mp4');
            if (!isHttpsUrl(vd.image) || !isHttpsUrl(file?.link)) continue;
            out.push({
              id: `live-pxv-${vd.id}`,
              title: `${cleanText(q, 60)} Video`,
              description: vd.user?.name ? `Video by ${vd.user.name}` : `Live video for “${q}”`,
              category,
              mediaType: 'video',
              imageUrl: vd.image,
              width: vd.width || 720,
              height: vd.height || 1280,
              color: '#211922',
              videoUrl: file.link,
              videoContentType: 'video/mp4',
              videoDuration: Math.max(1, Math.round(vd.duration || 5)),
              websiteUrl: isHttpsUrl(vd.url) ? vd.url : null,
              tags,
              popularity: 470,
            });
          }
        }
      }
    } catch {
      return out;
    }
    return out;
  }
}
