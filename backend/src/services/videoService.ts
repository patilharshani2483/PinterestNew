import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import type { VideoRepository } from '../repositories/videoRepository.js';
import type { VideoRecord } from '../types/models.js';
import { ApiError } from '../utils/apiError.js';
import { imageUrl, parseImageUrl } from '../utils/imageUrl.js';

const badVideo = (message: string) => ApiError.badRequest('Validation failed', [{ field: 'video', message }]);

function detectVideoFormat(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;
  // ISO BMFF / MP4: bytes 4..7 == 'ftyp'
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { ext: 'mp4', mime: 'video/mp4' };
  }
  // EBML / WebM: 0x1A 0x45 0xDF 0xA3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { ext: 'webm', mime: 'video/webm' };
  }
  return null;
}

export class VideoService {
  constructor(private readonly videos: VideoRepository) {}

  async save(buffer: Buffer, meta: { projectId?: string; duration?: number; width?: number; height?: number }) {
    const fmt = detectVideoFormat(buffer);
    if (!fmt) throw ApiError.badRequest('Only valid MP4 and WebM video files are supported');
    const record: VideoRecord = {
      id: randomUUID(),
      projectId: meta.projectId ?? null,
      storage: 'r2',
      objectKey: `${Date.now()}-${randomUUID()}.${fmt.ext}`,
      contentType: fmt.mime,
      sizeBytes: buffer.length,
      duration: meta.duration ?? 0,
      width: meta.width ?? 0,
      height: meta.height ?? 0,
    };
    await env.images.put(record.objectKey, buffer, { httpMetadata: { contentType: record.contentType } });
    try {
      await this.videos.insert(record);
    } catch (e) {
      await env.images.delete(record.objectKey).catch(console.error);
      throw e;
    }
    return this.view(record);
  }

  async resolve(url: string, projectId?: string) {
    const ref = parseImageUrl(url);
    const video = ref && (await this.videos.findByKey(ref.storage, ref.key));
    if (!video) throw badVideo('Video was not found on the server');
    if (video.projectId && video.projectId !== projectId) throw badVideo('That video belongs to another pin');
    return video;
  }

  async attach(id: string, projectId: string) {
    await this.videos.attachToProject(id, projectId);
  }

  async discardByProject(projectId: string) {
    const existing = await this.videos.findByProject(projectId);
    if (!existing) return;
    await this.videos.detachProject(projectId);
    await this.discard([existing.id]);
  }

  async discard(ids: string[]) {
    const unused = ids.length ? await this.videos.unused(ids) : [];
    if (!unused.length) return 0;
    try {
      await env.images.delete(unused.map((u) => u.objectKey));
      return await this.videos.deleteUnused(unused.map((u) => u.id));
    } catch (e) {
      console.error('Video clean-up failed, will retry', e);
      return 0;
    }
  }

  async discardStale(before: string) {
    return this.discard(await this.videos.staleIds(before));
  }

  view(v: VideoRecord) {
    return {
      id: v.id,
      url: imageUrl(v.storage, v.objectKey),
      filename: v.objectKey,
      contentType: v.contentType,
      size: v.sizeBytes,
      duration: v.duration,
      width: v.width,
      height: v.height,
    };
  }
}
