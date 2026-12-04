import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { authService } from '../container.js';
import { clientAddress } from '../middleware/rateLimit.js';
import { clearSession, sessionToken, setSession } from '../middleware/session.js';
import { created, ok } from '../utils/apiResponse.js';

export const register: RequestHandler = async (req, res) => {
  const { token, expiresAt, user, admin } = await authService.register(req.body, clientAddress(req));
  await authService.logout(sessionToken(req));
  setSession(res, token, expiresAt);
  created(res, { user, admin });
};

export const login: RequestHandler = async (req, res) => {
  const { token, expiresAt, admin, user } = await authService.login(req.body, clientAddress(req));
  // Signing in again ends the session it replaces.
  await authService.logout(sessionToken(req));
  setSession(res, token, expiresAt);
  ok(res, { admin, user });
};

export const googleLogin: RequestHandler = async (req, res) => {
  const { token, expiresAt, admin, user } = await authService.googleLogin(req.body.credential, clientAddress(req));
  await authService.logout(sessionToken(req));
  setSession(res, token, expiresAt);
  ok(res, { admin, user });
};

export const forgotPassword: RequestHandler = async (req, res) => {
  ok(res, await authService.forgotPassword(req.body, clientAddress(req)));
};

export const resetPassword: RequestHandler = async (req, res) => {
  ok(res, await authService.resetPassword(req.body, clientAddress(req)));
};

export const logout: RequestHandler = async (req, res) => {
  await authService.logout(sessionToken(req));
  clearSession(res);
  ok(res, { admin: null, user: null });
};

/** Always 200, so visitors don't produce errors in their console. */
export const me: RequestHandler = async (req, res) => {
  ok(res, await authService.authenticate(sessionToken(req)));
};

export const providers: RequestHandler = (_req, res) => {
  ok(res, { googleEnabled: Boolean(env.googleClientId), googleClientId: env.googleClientId || null });
};
