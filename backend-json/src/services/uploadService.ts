import { randomUUID } from 'node:crypto';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { imageSize } from 'image-size';
import { ApiError } from '../utils/apiError.js';

/** Detected format -> stored extension. SVG is excluded on purpose: it can carry scripts. */
const EXTENSIONS: Record<string, string> = { jpg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };
export const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_SIDE = 12000;

export class UploadService {
  constructor(
    private readonly uploadsDir: string,
    private readonly mediaDir: string,
  ) {}

  /** Format comes from the bytes, never from the client's filename or MIME type. */
  async save(buffer: Buffer) {
    let info: ReturnType<typeof imageSize>;
    try {
      info = imageSize(buffer);
    } catch {
      throw ApiError.badRequest('That file is not a readable image');
    }
    const ext = EXTENSIONS[info.type ?? ''];
    if (!ext || !info.width || !info.height) {
      throw ApiError.badRequest('Only JPEG, PNG, WebP and GIF images are supported');
    }
    if (info.width > MAX_SIDE || info.height > MAX_SIDE) {
      throw ApiError.badRequest(`Images can be at most ${MAX_SIDE}px on each side`);
    }
    // EXIF orientations 5-8 are rotated a quarter turn, so browsers show them with sides swapped.
    const rotated = (info.orientation ?? 1) >= 5;
    const filename = `${Date.now()}-${randomUUID()}.${ext}`;
    await mkdir(this.uploadsDir, { recursive: true });
    await writeFile(path.join(this.uploadsDir, filename), buffer, { flag: 'wx' });
    return {
      url: `/uploads/${filename}`,
      filename,
      size: buffer.length,
      width: rotated ? info.height : info.width,
      height: rotated ? info.width : info.height,
    };
  }

  async assertExists(url: string) {
    const base = url.startsWith('/media/') ? this.mediaDir : this.uploadsDir;
    try {
      await access(path.join(base, path.basename(url)));
    } catch {
      throw ApiError.badRequest('Validation failed', [{ field: 'image', message: 'Image was not found on the server' }]);
    }
  }

  /** Deletes an uploaded file; bundled sample media is left alone. */
  async remove(url: string) {
    if (!url.startsWith('/uploads/')) return;
    await unlink(path.join(this.uploadsDir, path.basename(url))).catch(() => undefined);
  }
}
