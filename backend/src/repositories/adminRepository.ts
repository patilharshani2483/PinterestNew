import type { Admin } from '../types/models.js';
import { first, nowIso, run } from './db.js';

export class AdminRepository {
  findByUsername(username: string) {
    return first<Admin & { passwordHash: string }>('SELECT id, username, password_hash AS passwordHash FROM admins WHERE username = ?', username);
  }
  findBySession(tokenHash: string) {
    return first<Admin>(
      'SELECT a.id, a.username FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ? AND s.expires_at > ?',
      tokenHash, nowIso(),
    );
  }
  createSession(tokenHash: string, adminId: string, expiresAt: string) {
    return run(
      'INSERT INTO admin_sessions (token_hash, admin_id, expires_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)',
      tokenHash, adminId, expiresAt, nowIso(),
    );
  }
  deleteSession(tokenHash: string) {
    return run('DELETE FROM admin_sessions WHERE token_hash = ?', tokenHash);
  }
}
