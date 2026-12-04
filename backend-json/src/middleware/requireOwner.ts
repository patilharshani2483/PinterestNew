import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

const digest = (v: string) => createHash('sha256').update(v).digest();
const expected = digest(env.ownerKey);

export const requireOwner: RequestHandler = (req, _res, next) => {
  const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1] ?? '';
  next(timingSafeEqual(digest(token), expected) ? undefined : ApiError.unauthorized());
};
