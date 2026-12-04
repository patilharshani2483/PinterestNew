import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { MAX_FILES } from './upload.js';
import { ApiError } from '../utils/apiError.js';
import { fail } from '../utils/apiResponse.js';

export const notFoundHandler: RequestHandler = (req, _res, next) =>
  next(ApiError.notFound(`Route ${req.method} ${req.path}`));

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ApiError) {
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return void fail(res, err.status, err.code, err.message, err.details);
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb = Math.round(env.maxUploadBytes / 1024 / 1024);
      return void fail(res, 413, 'FILE_TOO_LARGE', `Images can be at most ${mb} MB`);
    }
    const message = err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? `Send up to ${MAX_FILES} files in the expected field` : err.message;
    return void fail(res, 400, 'UPLOAD_ERROR', message);
  }
  // Body-parser and similar errors carry a safe 4xx status.
  const status = typeof err?.status === 'number' ? err.status : 500;
  if (status >= 400 && status < 500) return void fail(res, status, 'BAD_REQUEST', err.message);
  console.error(err);
  fail(res, 500, 'INTERNAL_ERROR', 'Something went wrong on our side');
};
