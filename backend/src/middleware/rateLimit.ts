import { createHash } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { hitLimit } from '../services/rateLimitService.js';

/** Cloudflare sets this header itself and overwrites anything the client sends. */
export const clientAddress = (req: Request) => req.get('cf-connecting-ip') ?? 'unknown';

export const rateLimit = (name: string, max: number, windowMs: number): RequestHandler => async (req, _res, next) => {
  const who = createHash('sha256').update(clientAddress(req)).digest('hex');
  await hitLimit(`${name}:${who}`, max, windowMs);
  next();
};
