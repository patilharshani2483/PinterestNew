import type { RequestHandler } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

const MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const VIDEO_MIME = new Set(['video/mp4', 'video/webm']);
export const MAX_FILES = 5;
/** Workers have 128 MB of memory and uploads are held in it, so a whole request is capped too. */
const MAX_REQUEST = 30 * 1024 * 1024;

const parser = () =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: env.maxUploadBytes, files: MAX_FILES, fields: 5, fieldSize: 2000 },
    fileFilter: (_req, file, cb) => {
      if (MIME.has(file.mimetype)) cb(null, true);
      else cb(ApiError.badRequest('Only JPEG, PNG, WebP and GIF images are supported'));
    },
  });

const videoParser = () =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: env.maxVideoBytes, files: 1, fields: 5, fieldSize: 2000 },
    fileFilter: (_req, file, cb) => {
      if (VIDEO_MIME.has(file.mimetype)) cb(null, true);
      else cb(ApiError.badRequest('Only MP4 and WebM videos are supported'));
    },
  });

const guard = (maxBytes = MAX_REQUEST): RequestHandler => (req, _res, next) => {
  const length = Number(req.get('content-length'));
  if (!(length > 0)) return next(new ApiError(411, 'LENGTH_REQUIRED', 'Content-Length is required'));
  next(length > maxBytes ? new ApiError(413, 'FILE_TOO_LARGE', 'That upload is too large') : undefined);
};

export const uploadOne: RequestHandler[] = [guard(), (req, res, next) => parser().single('image')(req, res, next)];
export const uploadMany: RequestHandler[] = [guard(), (req, res, next) => parser().array('images', MAX_FILES)(req, res, next)];
export const uploadVideo: RequestHandler[] = [guard(Math.max(MAX_REQUEST, env.maxVideoBytes + 1024 * 1024)), (req, res, next) => videoParser().single('video')(req, res, next)];
