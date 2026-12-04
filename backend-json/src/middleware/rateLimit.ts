import type { RequestHandler } from 'express';
import { ApiError } from '../utils/apiError.js';

/** Small fixed-window limiter, in memory and per IP. */
export function rateLimit(max: number, windowMs: number): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, _res, next) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
    const key = req.ip ?? 'unknown';
    const entry = hits.get(key);
    if (!entry || entry.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    next(entry.count > max ? new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Try again in a minute.') : undefined);
  };
}
