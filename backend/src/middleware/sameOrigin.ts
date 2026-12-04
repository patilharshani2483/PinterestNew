import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

/** Second line of defence behind SameSite=Strict: other sites can't send writes. */
export const sameOrigin: RequestHandler = (req, _res, next) => {
  const origin = req.get('origin');
  if (!origin || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  let host = '';
  try {
    host = new URL(origin).host;
  } catch {
    // "null" and malformed origins never match.
  }
  const allowed = (host && host === req.get('host')) || env.corsOrigins.includes(origin);
  next(allowed ? undefined : new ApiError(403, 'FORBIDDEN', 'Requests from this site are not allowed'));
};
