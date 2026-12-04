import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { imageSize } from 'image-size';
import { env } from '../config/env.js';
import type { ImageRepository } from '../repositories/imageRepository.js';
import { batch, nowIso } from '../repositories/db.js';
import type { ProjectRepository } from '../repositories/projectRepository.js';
import type { ImageRecord } from '../types/models.js';
import { ApiError } from '../utils/apiError.js';
import { imageUrl, parseImageUrl } from '../utils/imageUrl.js';
import { MAX_IMAGES } from '../utils/schemas.js';

/** Detected format -> stored type. SVG is excluded on purpose: it can carry scripts. */
const FORMATS: Record<string, { ext: string; mime: string }> = {
  jpg: { ext: 'jpg', mime: 'image/jpeg' },
  png: { ext: 'png', mime: 'image/png' },
  webp: { ext: 'webp', mime: 'image/webp' },
  gif: { ext: 'gif', mime: 'image/gif' },
};
const MAX_SIDE = 12000;

const badImage = (message: string) => ApiError.badRequest('Validation failed', [{ field: 'image', message }]);

export class ImageService {
  constructor(
    private readonly images: ImageRepository,
    private readonly projects: ProjectRepository,
  ) {}

  /** Stores every file or none of them. */
  async saveAll(files: Buffer[], projectId?: string, color?: string) {
    const checked = files.map((f) => this.inspect(f));
    const existing = projectId ? await this.images.findByProject(projectId) : [];
    if (projectId && !(await this.projects.findById(projectId))) throw ApiError.notFound('Project');
    if (projectId && existing.length + files.length > MAX_IMAGES) {
      throw ApiError.badRequest(`A project can have at most ${MAX_IMAGES} images`);
    }
    const saved: ImageRecord[] = [];
    try {
      for (const [i, info] of checked.entries()) {
        const record: ImageRecord = {
          id: randomUUID(),
          projectId: projectId ?? null,
          position: projectId ? existing.length + i : 0,
          color: color ?? '#e9e9e9',
          ...info,
        };
        await env.images.put(record.objectKey, files[i], { httpMetadata: { contentType: record.contentType } });
        saved.push(record);
        await this.images.insert(record);
      }
    } catch (e) {
      await env.images.delete(saved.map((r) => r.objectKey)).catch(console.error);
      for (const r of saved) await this.forceDetach(r.id).catch(console.error);
      throw e;
    }
    return saved.map((r) => this.view(r));
  }

  /** Swaps the bytes behind an image; its place in the project stays the same. */
  async replace(id: string, file: Buffer, color?: string) {
    const before = await this.get(id);
    const after: ImageRecord = { ...before, ...this.inspect(file), color: color ?? before.color };
    await env.images.put(after.objectKey, file, { httpMetadata: { contentType: after.contentType } });
    const changed = await this.images.replace(id, before.objectKey, after).catch((e) => {
      void env.images.delete(after.objectKey);
      throw e;
    });
    if (!changed) {
      await env.images.delete(after.objectKey);
      throw ApiError.conflict('That image was changed by another request');
    }
    if (before.storage === 'r2') await env.images.delete(before.objectKey).catch(console.error);
    return this.view(after);
  }

  async remove(id: string) {
    const image = await this.get(id);
    if (image.projectId) {
      const rest = (await this.images.findByProject(image.projectId)).filter((i) => i.id !== id);
      if (!rest.length) throw ApiError.conflict("A project's only image can't be deleted. Replace it instead.");
      await batch(this.projects.imageStatements(image.projectId, rest.map((i) => ({ id: i.id })), nowIso()));
    }
    await this.discard([id]);
    if (await this.images.findById(id)) throw ApiError.conflict('That image is in use');
  }

  /** Resolves addresses sent by a client to stored images this project may use. */
  async resolve(urls: string[], projectId?: string) {
    const found: ImageRecord[] = [];
    for (const url of urls) {
      const ref = parseImageUrl(url);
      const image = ref && (await this.images.findByKey(ref.storage, ref.key));
      if (!image) throw badImage('Image was not found on the server');
      if (image.projectId && image.projectId !== projectId) throw badImage('That image belongs to another project');
      if (found.some((f) => f.id === image.id)) throw badImage('The same image was added twice');
      found.push(image);
    }
    return found;
  }

  /**
   * Deletes images nothing uses any more. Bytes go first: if that fails the row
   * survives and the daily clean-up tries again.
   */
  async discard(ids: string[]) {
    const unused = ids.length ? await this.images.unused(ids) : [];
    if (!unused.length) return 0;
    try {
      await env.images.delete(unused.map((u) => u.objectKey));
      return await this.images.deleteUnused(unused.map((u) => u.id));
    } catch (e) {
      console.error('Image clean-up failed, will retry', e);
      return 0;
    }
  }
  async discardStale(before: string) {
    return this.discard(await this.images.staleIds(before));
  }

  view(i: ImageRecord) {
    return {
      id: i.id,
      url: imageUrl(i.storage, i.objectKey),
      filename: i.objectKey,
      contentType: i.contentType,
      size: i.sizeBytes,
      width: i.width,
      height: i.height,
      color: i.color,
    };
  }

  private async get(id: string) {
    const image = await this.images.findById(id);
    if (!image) throw ApiError.notFound('Image');
    return image;
  }
  private async forceDetach(id: string) {
    const r = await this.images.findById(id);
    if (!r) return;
    if (r.projectId) {
      const rest = (await this.images.findByProject(r.projectId)).filter((i) => i.id !== id);
      await batch(this.projects.imageStatements(r.projectId, rest.map((i) => ({ id: i.id })), nowIso()));
    }
    await this.images.deleteUnused([id]);
  }

  /** Format comes from the bytes, never from the client's filename or MIME type. */
  private inspect(buffer: Buffer) {
    let info: ReturnType<typeof imageSize>;
    try {
      info = imageSize(buffer);
    } catch {
      throw ApiError.badRequest('That file is not a readable image');
    }
    const format = FORMATS[info.type ?? ''];
    if (!format || !info.width || !info.height) throw ApiError.badRequest('Only JPEG, PNG, WebP and GIF images are supported');
    if (info.width > MAX_SIDE || info.height > MAX_SIDE) throw ApiError.badRequest(`Images can be at most ${MAX_SIDE}px on each side`);
    // EXIF orientations 5-8 are rotated a quarter turn, so browsers show them with sides swapped.
    const rotated = (info.orientation ?? 1) >= 5;
    return {
      storage: 'r2' as const,
      objectKey: `${Date.now()}-${randomUUID()}.${format.ext}`,
      contentType: format.mime,
      sizeBytes: buffer.length,
      width: rotated ? info.height : info.width,
      height: rotated ? info.width : info.height,
    };
  }
}
