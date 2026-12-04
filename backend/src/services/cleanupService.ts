import { imageService, videoService } from '../container.js';
import { nowIso, run } from '../repositories/db.js';

/** Daily housekeeping, run by the cron trigger. */
export async function cleanUp() {
  const now = nowIso();
  await run('DELETE FROM admin_sessions WHERE expires_at <= ?', now);
  await run('DELETE FROM user_sessions WHERE expires_at <= ?', now);
  await run('DELETE FROM password_resets WHERE expires_at <= ?', now);
  await run('DELETE FROM rate_limits WHERE reset_at <= ?', Date.now());
  const staleBefore = new Date(Date.now() - 86_400_000).toISOString();
  const [images, videos] = await Promise.all([
    imageService.discardStale(staleBefore),
    videoService.discardStale(staleBefore),
  ]);
  console.log(`Clean-up removed ${images} unused images and ${videos} unused videos`);
}
