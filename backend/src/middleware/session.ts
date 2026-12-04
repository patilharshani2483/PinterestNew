import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { env } from '../config/env.js';
import { authService } from '../container.js';
import type { Admin, User } from '../types/models.js';
import { ApiError } from '../utils/apiError.js';

/** The __Host- prefix makes browsers insist on Secure, Path=/ and no Domain. */
const name = () => (env.isProduction ? '__Host-pinterest_session' : 'pinterest_session');
const options = (): CookieOptions => ({ httpOnly: true, secure: env.isProduction, sameSite: 'strict', path: '/' });

export function sessionToken(req: Request) {
  for (const part of (req.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name()) return part.slice(at + 1).trim();
  }
  return '';
}

export const setSession = (res: Response, token: string, expires?: Date) =>
  res.cookie(name(), token, expires ? { ...options(), expires } : options());

export const clearSession = (res: Response) => res.clearCookie(name(), options());

export const attachSession: RequestHandler = async (req, res, next) => {
  const token = sessionToken(req);
  if (token) {
    const auth = await authService.authenticate(token);
    res.locals.user = auth.user;
    res.locals.admin = auth.admin;
  } else {
    res.locals.user = null;
    res.locals.admin = null;
  }
  next();
};

export const currentUser = (res: Response): User | null => (res.locals.user as User | null) ?? null;
export const currentAdmin = (res: Response): Admin | null => (res.locals.admin as Admin | null) ?? null;

export const requireUser: RequestHandler = async (req, res, next) => {
  if (!res.locals.user && !res.locals.admin) {
    const auth = await authService.authenticate(sessionToken(req));
    res.locals.user = auth.user;
    res.locals.admin = auth.admin;
  }
  if (!res.locals.user) throw ApiError.unauthorized('Sign in to continue');
  next();
};

export const requireAdmin: RequestHandler = async (req, res, next) => {
  if (!res.locals.admin) {
    const auth = await authService.authenticate(sessionToken(req));
    res.locals.user = auth.user;
    res.locals.admin = auth.admin;
  }
  if (!res.locals.admin) throw ApiError.unauthorized('Sign in as the owner first');
  next();
};
