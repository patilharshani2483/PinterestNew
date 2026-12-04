import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import { fail } from '../utils/apiResponse.js';

export const notFoundHandler: RequestHandler = (req, _res, next) =>
  next(ApiError.notFound(`Route ${req.method} ${req.path}`));

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ApiError) return void fail(res, err.status, err.code, err.message, err.details);
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb = Math.round(env.maxUploadBytes / 1024 / 1024);
      return void fail(res, 413, 'FILE_TOO_LARGE', `Images can be at most ${mb} MB`);
    }
    return void fail(res, 400, 'UPLOAD_ERROR', err.message);
  }
  // Body-parser and similar errors carry a safe 4xx status.
  const status = typeof err?.status === 'number' ? err.status : 500;
  if (status >= 400 && status < 500) return void fail(res, status, 'BAD_REQUEST', err.message);
  console.error(err);
  fail(res, 500, 'INTERNAL_ERROR', 'Something went wrong on our side');
};
