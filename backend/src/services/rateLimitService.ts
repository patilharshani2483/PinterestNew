import { first, run } from '../repositories/db.js';
import { ApiError } from '../utils/apiError.js';

/** Fixed-window counter in D1, shared by every Worker instance. */
export async function hitLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const row = await first<{ hits: number; resetAt: number }>(
    `INSERT INTO rate_limits (key, hits, reset_at) VALUES (?1, 1, ?3)
     ON CONFLICT(key) DO UPDATE SET hits = CASE WHEN reset_at <= ?2 THEN 1 ELSE hits + 1 END,
       reset_at = CASE WHEN reset_at <= ?2 THEN ?3 ELSE reset_at END
     RETURNING hits, reset_at AS resetAt`,
    key, now, now + windowMs,
  );
  if (row && row.hits > max) {
    const seconds = Math.max(1, Math.ceil((row.resetAt - now) / 1000));
    throw new ApiError(429, 'TOO_MANY_REQUESTS', `Too many attempts. Try again in ${seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`}.`, undefined, seconds);
  }
}
export const clearLimit = (keys: string[]) => run('DELETE FROM rate_limits WHERE key IN (SELECT value FROM json_each(?))', JSON.stringify(keys));
