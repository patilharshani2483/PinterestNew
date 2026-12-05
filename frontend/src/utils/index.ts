export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const primaryLink = (p: { websiteUrl: string | null; demoUrl: string | null; githubUrl?: string | null }) =>
  p.websiteUrl ?? p.demoUrl ?? null;

export const compactNumber = (n: number) =>
  new Intl.NumberFormat('en', { notation: n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);

export function timeAgo(iso: string) {
  const seconds = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  for (const [unit, size] of [['y', 31536000], ['mo', 2592000], ['w', 604800], ['d', 86400], ['h', 3600], ['m', 60]] as const) {
    if (seconds >= size) return `${Math.floor(seconds / size)}${unit}`;
  }
  return 'now';
}

export const plural = (n: number, word: string) => `${compactNumber(n)} ${word}${n === 1 ? '' : 's'}`;

export const uid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const MAX_UPLOAD_WIDTH = 1600;

/** Shrinks oversized photos before upload. GIFs are left alone so they keep animating. */
export async function shrinkImage(file: File, maxWidth = MAX_UPLOAD_WIDTH, quality = 0.88): Promise<File> {
  if (file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width <= maxWidth) return file;
    const canvas = document.createElement('canvas');
    canvas.width = maxWidth;
    canvas.height = Math.round((bitmap.height * maxWidth) / bitmap.width);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const type = file.type === 'image/png' ? 'image/webp' : file.type;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    return blob && blob.size < file.size ? new File([blob], file.name, { type: blob.type }) : file;
  } finally {
    bitmap.close();
  }
}

/** Reads size and average colour of a local image file. */
export function readImageFile(file: File): Promise<{ width: number; height: number; color: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const previewUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let color = '#e9e9e9';
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        color = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      }
      resolve({ width: img.naturalWidth, height: img.naturalHeight, color, previewUrl });
    };
    img.onerror = () => {
      URL.revokeObjectURL(previewUrl);
      reject(new Error('That file is not a readable image'));
    };
    img.src = previewUrl;
  });
}
