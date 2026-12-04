import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import type { AdminRepository } from '../repositories/adminRepository.js';
import { isUniqueError } from '../repositories/db.js';
import type { UserRepository } from '../repositories/userRepository.js';
import type { Admin, User } from '../types/models.js';
import { ApiError } from '../utils/apiError.js';
import { slugify } from '../utils/id.js';
import type { ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput } from '../utils/schemas.js';
import { clearLimit, hitLimit } from './rateLimitService.js';

export const SESSION_DAYS = 7;
export const REMEMBER_DAYS = 30;
const WINDOW_MS = 15 * 60_000;
const MAX_PER_ADDRESS = 5;
/** Higher than the address limit, so one attacker can't easily lock an account out. */
const MAX_PER_ACCOUNT = 50;
/** Compared against when the identifier is unknown, so both cases take equally long. */
const DUMMY_HASH = '$2b$12$.TPi2zSsJHJMYP2hsFIfwOaZGAGbQ6I6Is5iMuhasTP7ou8iaDlFm';

const digest = (value: string) => createHmac('sha256', env.sessionSecret).update(value).digest('hex');

export class AuthService {
  constructor(
    private readonly admins: AdminRepository,
    private readonly users: UserRepository,
  ) {}

  async register({ email, username, name, password, interests, requireFollowApproval }: RegisterInput, address: string) {
    await hitLimit(`reg:ip:${digest(address)}`, 15, 60 * 60_000);
    if (await this.users.findByEmail(email)) {
      throw ApiError.conflict('An account with this email already exists');
    }
    if (await this.users.findByUsername(username)) {
      throw ApiError.conflict('That username is already taken');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    let user: User;
    try {
      user = await this.users.create({
        id: `user-${randomUUID()}`,
        email: email.toLowerCase(),
        username,
        name,
        passwordHash,
        interests,
        requireFollowApproval,
      });
    } catch (e) {
      if (isUniqueError(e)) throw ApiError.conflict('Email or username is already registered');
      throw e;
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + REMEMBER_DAYS * 86_400_000);
    await this.users.createSession(digest(token), user.id, true, expiresAt.toISOString());
    return { token, expiresAt, rememberMe: true, user, admin: null as Admin | null };
  }

  async login({ identifier, password, rememberMe }: LoginInput, address: string) {
    const keys = [`login:ip:${digest(address)}`, `login:user:${digest(identifier.toLowerCase())}`];
    // Counted before checking, so parallel guesses can't slip past the limit.
    await hitLimit(keys[0], MAX_PER_ADDRESS, WINDOW_MS);
    await hitLimit(keys[1], MAX_PER_ACCOUNT, WINDOW_MS);

    const userRow = await this.users.findByIdentifier(identifier);
    if (userRow && userRow.passwordHash) {
      const valid = await bcrypt.compare(password, userRow.passwordHash);
      if (!valid) throw ApiError.unauthorized('Wrong username or password');
      await clearLimit(keys);
      const token = randomBytes(32).toString('base64url');
      const days = rememberMe ? REMEMBER_DAYS : 1;
      const expiresAt = new Date(Date.now() + days * 86_400_000);
      await this.users.createSession(digest(token), userRow.id, rememberMe, expiresAt.toISOString());
      const user = (await this.users.findById(userRow.id))!;
      const admin = user.role === 'admin' ? { id: user.id, username: user.username } : null;
      return { token, expiresAt: rememberMe ? expiresAt : undefined, rememberMe, user, admin };
    }

    const admin = await this.admins.findByUsername(identifier);
    const valid = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
    if (!admin || !valid) throw ApiError.unauthorized('Wrong username or password');
    await clearLimit(keys);
    const token = randomBytes(32).toString('base64url');
    const days = rememberMe ? SESSION_DAYS : 1;
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    await this.admins.createSession(digest(token), admin.id, expiresAt.toISOString());
    const ownerUser = (await this.users.findById('user-saurav')) ?? (await this.users.findByUsername(admin.username));
    return {
      token,
      expiresAt: rememberMe ? expiresAt : undefined,
      rememberMe,
      admin: { id: admin.id, username: admin.username },
      user: ownerUser ? await this.users.findById(ownerUser.id) : null,
    };
  }

  async googleLogin(credential: string, address: string) {
    if (!env.googleClientId) {
      throw ApiError.badRequest('Google sign-in is not configured on this server');
    }
    await hitLimit(`google:ip:${digest(address)}`, 20, WINDOW_MS);
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!res.ok) throw ApiError.unauthorized('Invalid Google credential');
    const info = (await res.json()) as {
      aud?: string;
      sub?: string;
      email?: string;
      email_verified?: string;
      name?: string;
    };
    if (info.aud !== env.googleClientId || info.email_verified !== 'true' || !info.sub || !info.email) {
      throw ApiError.unauthorized('Could not verify Google account');
    }
    let userRow = await this.users.findByGoogleId(info.sub);
    if (!userRow) {
      userRow = await this.users.findByEmail(info.email);
      if (userRow) {
        await this.users.linkGoogleId(userRow.id, info.sub);
      }
    }
    let user: User;
    if (userRow) {
      user = (await this.users.findById(userRow.id))!;
    } else {
      const base = slugify(info.email.split('@')[0]) || 'user';
      let username = base.slice(0, 24);
      while (await this.users.findByUsername(username)) {
        username = `${base.slice(0, 20)}-${randomBytes(2).toString('hex')}`;
      }
      user = await this.users.create({
        id: `user-${randomUUID()}`,
        email: info.email.toLowerCase(),
        username,
        name: info.name?.trim() || username,
        passwordHash: null,
        googleId: info.sub,
      });
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + REMEMBER_DAYS * 86_400_000);
    await this.users.createSession(digest(token), user.id, true, expiresAt.toISOString());
    return {
      token,
      expiresAt,
      user,
      admin: user.role === 'admin' ? { id: user.id, username: user.username } : null,
    };
  }

  async forgotPassword({ email }: ForgotPasswordInput, address: string) {
    await hitLimit(`forgot:ip:${digest(address)}`, 10, WINDOW_MS);
    const row = await this.users.findByEmail(email);
    if (!row) {
      return { message: 'If an account with that email exists, a reset link has been prepared.' };
    }
    const rawToken = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();
    await this.users.createPasswordReset(randomUUID(), row.id, digest(rawToken), expiresAt);
    return {
      message: 'If an account with that email exists, a reset link has been prepared.',
      ...(env.isProduction ? {} : { devResetToken: rawToken }),
    };
  }

  async resetPassword({ token, password }: ResetPasswordInput, address: string) {
    await hitLimit(`reset:ip:${digest(address)}`, 10, WINDOW_MS);
    const reset = await this.users.findValidReset(digest(token));
    if (!reset) throw ApiError.badRequest('This reset link is invalid or has expired');
    const passwordHash = await bcrypt.hash(password, 10);
    await this.users.updatePassword(reset.userId, passwordHash);
    await this.users.markResetUsed(reset.id);
    await this.users.deleteAllSessions(reset.userId);
    return { message: 'Your password has been updated. Please log in.' };
  }

  async authenticate(token: string): Promise<{ admin: Admin | null; user: User | null }> {
    if (!token) return { admin: null, user: null };
    const hashed = digest(token);
    const user = await this.users.findBySession(hashed);
    if (user) {
      return {
        user,
        admin: user.role === 'admin' ? { id: user.id, username: user.username } : null,
      };
    }
    const admin = await this.admins.findBySession(hashed);
    if (!admin) return { admin: null, user: null };
    const ownerUser = (await this.users.findById('user-saurav')) ?? (await this.users.findByUsername(admin.username));
    return {
      admin,
      user: ownerUser ? await this.users.findById(ownerUser.id) : null,
    };
  }

  async logout(token: string) {
    if (!token) return;
    const hashed = digest(token);
    await Promise.all([this.users.deleteSession(hashed), this.admins.deleteSession(hashed)]);
  }
}
