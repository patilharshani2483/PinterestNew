import { collectionRepository, projectRepository, userRepository } from '../container.js';

interface PreviewMeta {
  title: string;
  ogTitle: string;
  description: string;
  image: string;
  imageWidth: number;
  imageHeight: number;
  type: 'article' | 'product' | 'website' | 'profile';
  canonicalUrl: string;
  price?: string | null;
  version?: string;
}

const DEFAULT_DESCRIPTION = 'Discover recipes, home ideas, style inspiration and other ideas to try.';
const FALLBACK_IMAGE_PATH = '/og-fallback.png';
const FALLBACK_IMAGE_WIDTH = 1200;
const FALLBACK_IMAGE_HEIGHT = 630;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function clampText(value: string, max = 180): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

function guessImageMime(url: string): string {
  const path = url.split('?')[0].toLowerCase();
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(':', '');
  const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host') || url.host;
  return `${proto}://${host}`;
}

function toAbsoluteUrl(origin: string, raw?: string | null): string | null {
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${origin}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

function resolveImage(origin: string, rawUrl?: string | null, width?: number | null, height?: number | null) {
  const absolute = toAbsoluteUrl(origin, rawUrl);
  if (absolute) {
    return {
      image: absolute,
      imageWidth: width && width > 0 ? width : FALLBACK_IMAGE_WIDTH,
      imageHeight: height && height > 0 ? height : FALLBACK_IMAGE_HEIGHT,
    };
  }
  return {
    image: `${origin}${FALLBACK_IMAGE_PATH}`,
    imageWidth: FALLBACK_IMAGE_WIDTH,
    imageHeight: FALLBACK_IMAGE_HEIGHT,
  };
}

function buildEtag(meta: PreviewMeta | null, pathname: string): string {
  const raw = meta ? `${meta.canonicalUrl}|${meta.version ?? ''}|${meta.ogTitle}|${meta.description}|${meta.image}` : `not-found|${pathname}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `"og-${(hash >>> 0).toString(36)}"`;
}

async function resolvePreview(pathname: string, origin: string): Promise<PreviewMeta | null> {
  const pinMatch = pathname.match(/^\/pin\/([^/]+)\/?$/);
  if (pinMatch) {
    const key = decodeURIComponent(pinMatch[1]);
    const pin = (await projectRepository.findById(key, null)) ?? (await projectRepository.findBySlug(key, null));
    if (!pin || pin.isPrivate) return null;
    const creator = pin.creator ? ` by ${pin.creator.name}` : '';
    const pricePrefix = pin.price ? `${pin.price} · ` : '';
    const rawDescription = pin.description?.trim() || `Discover ${pin.title}${creator} on Pinterest.`;
    const description = clampText(`${pricePrefix}${rawDescription}`);
    const media = resolveImage(origin, pin.image?.url, pin.image?.width, pin.image?.height);
    return {
      title: `${pin.title}${pin.price ? ` (${pin.price})` : ''} | Pinterest`,
      ogTitle: pin.price ? `${pin.title} · ${pin.price}` : pin.title,
      description,
      ...media,
      type: pin.price ? 'product' : 'article',
      canonicalUrl: `${origin}/pin/${encodeURIComponent(pin.id)}`,
      price: pin.price,
      version: pin.updatedAt,
    };
  }

  const boardMatch = pathname.match(/^\/board\/([^/]+)\/?$/);
  if (boardMatch) {
    const id = decodeURIComponent(boardMatch[1]);
    const board = await collectionRepository.findById(id);
    if (!board || board.isPrivate) return null;
    let coverUrl = board.coverUrl;
    let width: number | undefined;
    let height: number | undefined;
    if (!coverUrl && board.projectIds[0]) {
      const firstPin = await projectRepository.findById(board.projectIds[0], null);
      if (firstPin && !firstPin.isPrivate) {
        coverUrl = firstPin.image?.url ?? null;
        width = firstPin.image?.width;
        height = firstPin.image?.height;
      }
    }
    const countLabel = `${board.projectIds.length} ${board.projectIds.length === 1 ? 'Pin' : 'Pins'}`;
    const byline = board.creator ? ` by ${board.creator.name}` : '';
    const description = clampText(board.description || `${countLabel}${byline} on Pinterest.`);
    const media = resolveImage(origin, coverUrl, width, height);
    return {
      title: `${board.name} | Pinterest`,
      ogTitle: `${board.name} · Pinterest Board`,
      description,
      ...media,
      type: 'website',
      canonicalUrl: `${origin}/board/${encodeURIComponent(board.id)}`,
      version: board.updatedAt,
    };
  }

  const userMatch = pathname.match(/^\/user\/([^/]+)(?:\/(?:pins|boards))?\/?$/);
  if (userMatch) {
    const username = decodeURIComponent(userMatch[1]);
    const user = await userRepository.findByUsername(username);
    if (!user) return null;
    const description = clampText(user.bio || `See what ${user.name} (@${user.username}) has discovered on Pinterest.`);
    const media = resolveImage(origin, user.avatarUrl || user.coverUrl, 400, 400);
    return {
      title: `${user.name} (@${user.username}) | Pinterest`,
      ogTitle: `${user.name} (@${user.username})`,
      description,
      ...media,
      type: 'profile',
      canonicalUrl: `${origin}/user/${encodeURIComponent(user.username)}`,
    };
  }

  return null;
}

function buildMetaTags(meta: PreviewMeta): string {
  const mime = guessImageMime(meta.image);
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="Pinterest" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:type" content="${escapeHtml(meta.type)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    ...(meta.image.startsWith('https://') ? [`<meta property="og:image:secure_url" content="${escapeHtml(meta.image)}" />`] : []),
    `<meta property="og:image:type" content="${mime}" />`,
    `<meta property="og:image:width" content="${meta.imageWidth}" />`,
    `<meta property="og:image:height" content="${meta.imageHeight}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(meta.ogTitle)}" />`,
    ...(meta.price ? [`<meta property="product:price:amount" content="${escapeHtml(meta.price)}" />`] : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(meta.ogTitle)}" />`,
    `<meta name="twitter:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
  ];

  return tags.join('\n    ');
}

function stripStaticMeta(html: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\s+(?:name|property)=["'](?:description|og:[^"']+|twitter:[^"']+|robots)["'][^>]*>/gi, '')
    .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '');
}

function injectHead(html: string, headTags: string): string {
  const cleaned = stripStaticMeta(html);
  if (/<meta\s+charset=["'][^"']+["'][^>]*>/i.test(cleaned)) {
    return cleaned.replace(/(<meta\s+charset=["'][^"']+["'][^>]*>)/i, `$1\n    ${headTags}`);
  }
  if (/<\/head>/i.test(cleaned)) {
    return cleaned.replace(/<\/head>/i, `    ${headTags}\n  </head>`);
  }
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8" />${headTags}</head><body><div id="root"></div></body></html>`;
}

const FALLBACK_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="description" content="${escapeHtml(DEFAULT_DESCRIPTION)}" />
    <title>Pinterest</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

export function isPreviewPagePath(pathname: string): boolean {
  return /^\/(?:pin|board|user)\//.test(pathname);
}

export async function renderPreviewHtml(request: Request, assets?: Fetcher): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const url = new URL(request.url);
  if (!isPreviewPagePath(url.pathname)) return null;

  const origin = requestOrigin(request);
  const meta = await resolvePreview(url.pathname, origin).catch(() => null);
  const etag = buildEtag(meta, url.pathname);
  const headers: Record<string, string> = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': meta ? 'public, max-age=0, must-revalidate' : 'no-store',
    ETag: etag,
  };

  if (meta && request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers });
  }

  let baseHtml = FALLBACK_HTML;
  if (assets) {
    const assetRes = await assets.fetch(new Request(new URL('/index.html', request.url), { headers: { Accept: 'text/html' } }));
    if (assetRes.ok) baseHtml = await assetRes.text();
  }

  const headTags = meta
    ? buildMetaTags(meta)
    : `<title>Not found | Pinterest</title>\n    <meta name="description" content="${escapeHtml(DEFAULT_DESCRIPTION)}" />\n    <meta name="robots" content="noindex, nofollow" />`;

  const html = injectHead(baseHtml, headTags);

  return new Response(request.method === 'HEAD' ? null : html, {
    status: meta ? 200 : 404,
    headers,
  });
}
