import type { RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { ApiError } from '../utils/apiError.js';

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw ApiError.badRequest(
    'Validation failed',
    result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
  );
}

export const validateBody = (schema: z.ZodType): RequestHandler => (req, _res, next) => {
  req.body = parse(schema, req.body ?? {});
  next();
};

/** Express 5 makes req.query read-only, so the parsed value lives on res.locals. */
export const validateQuery = (schema: z.ZodType): RequestHandler => (req, res, next) => {
  res.locals.query = parse(schema, req.query);
  next();
};

export const queryOf = <T>(res: Response) => res.locals.query as T;
