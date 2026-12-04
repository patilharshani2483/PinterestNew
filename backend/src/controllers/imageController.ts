import { Buffer } from 'node:buffer';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { imageService, videoService } from '../container.js';
import { ApiError } from '../utils/apiError.js';
import { created, ok } from '../utils/apiResponse.js';
import type { ImageFormInput, VideoFormInput } from '../utils/schemas.js';

type WithId = RequestHandler<{ id: string }>;

export const uploadImage: RequestHandler = async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Attach an image in the "image" field');
  const { projectId, color } = req.body as ImageFormInput;
  created(res, (await imageService.saveAll([req.file.buffer], projectId, color))[0]);
};

export const uploadVideoFile: RequestHandler = async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Attach a video in the "video" field');
  const { projectId, duration, width, height } = req.body as VideoFormInput;
  created(res, await videoService.save(req.file.buffer, { projectId, duration, width, height }));
};

export const uploadImages: RequestHandler = async (req, res) => {
  const files = (req.files ?? []) as Express.Multer.File[];
  if (!files.length) throw ApiError.badRequest('Attach images in the "images" field');
  const { projectId, color } = req.body as ImageFormInput;
  created(res, await imageService.saveAll(files.map((f) => f.buffer), projectId, color));
};

export const replaceImage: WithId = async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Attach an image in the "image" field');
  ok(res, await imageService.replace(req.params.id, req.file.buffer, (req.body as ImageFormInput).color));
};

export const deleteImage: WithId = async (req, res) => {
  await imageService.remove(req.params.id);
  ok(res, { id: req.params.id });
};

/** Public media bytes (images & videos). Supports HTTP Range requests for video playback and seeking. */
export const serveUpload: RequestHandler<{ key: string }> = async (req, res) => {
  if (!/^\w[\w.-]*$/.test(req.params.key)) throw ApiError.notFound('File');
  const rangeHeader = req.get('range');
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.status(416).end();
      return;
    }
    const head = await env.images.head(req.params.key);
    if (!head) throw ApiError.notFound('File');
    const total = head.size;
    const MAX_CHUNK_BYTES = 2 * 1024 * 1024;
    const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2] || 0));
    const requestedEnd = match[2] ? Math.min(total - 1, Number(match[2])) : Math.min(total - 1, start + MAX_CHUNK_BYTES - 1);
    const end = requestedEnd;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.set('Content-Range', `bytes */${total}`).status(416).end();
      return;
    }
    const length = end - start + 1;
    const object = await env.images.get(req.params.key, { range: { offset: start, length } });
    if (!object) throw ApiError.notFound('File');
    res.status(206).set({
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(length),
      ETag: object.httpEtag,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    res.type(object.httpMetadata?.contentType ?? 'application/octet-stream').send(Buffer.from(await object.arrayBuffer()));
    return;
  }

  const object = await env.images.get(req.params.key);
  if (!object) throw ApiError.notFound('File');
  res.set({
    'Accept-Ranges': 'bytes',
    ETag: object.httpEtag,
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  if (req.get('if-none-match') === object.httpEtag) {
    await object.body.cancel();
    res.status(304).end();
    return;
  }
  res.type(object.httpMetadata?.contentType ?? 'application/octet-stream').send(Buffer.from(await object.arrayBuffer()));
};
