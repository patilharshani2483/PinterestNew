import { env } from '../config/env.js';

/** Public address of an image or video. External URLs pass through as-is; R2 objects use the bucket's domain when set. */
export const imageUrl = (storage: 'r2' | 'static', key: string, externalUrl?: string | null) =>
  externalUrl || (storage === 'static' ? `/media/${key}` : `${env.publicImageBase || '/uploads'}/${key}`);

/** Inverse of imageUrl, or null when the address isn't one of ours. */
export function parseImageUrl(url: string): { storage: 'r2' | 'static'; key: string } | null {
  const bases: ['r2' | 'static', string][] = [['static', '/media/'], ['r2', '/uploads/']];
  if (env.publicImageBase) bases.push(['r2', `${env.publicImageBase}/`]);
  for (const [storage, base] of bases) {
    if (!url.startsWith(base)) continue;
    const key = url.slice(base.length);
    if (/^\w[\w.-]*$/.test(key)) return { storage, key };
  }
  return null;
}
