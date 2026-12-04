import { env as bindings } from 'cloudflare:workers';

/** Typed view of the Worker's bindings. Read lazily so nothing depends on module load order. */
export const env = {
  get db() {
    return bindings.DB;
  },
  get images() {
    return bindings.IMAGES;
  },
  get isProduction() {
    return bindings.ENVIRONMENT !== 'development';
  },
  get corsOrigins() {
    return String(bindings.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  },
  get publicImageBase() {
    return String(bindings.R2_PUBLIC_URL ?? '').replace(/\/+$/, '');
  },
  get maxUploadBytes() {
    const mb = Number(bindings.MAX_UPLOAD_MB);
    return Math.round((mb > 0 && mb <= 15 ? mb : 10) * 1024 * 1024);
  },
  get maxVideoBytes() {
    const mb = Number((bindings as unknown as { MAX_VIDEO_MB?: string }).MAX_VIDEO_MB);
    return Math.round((mb > 0 && mb <= 50 ? mb : 25) * 1024 * 1024);
  },
  get googleClientId() {
    return String((bindings as unknown as { GOOGLE_CLIENT_ID?: string }).GOOGLE_CLIENT_ID ?? '').trim();
  },
  get pexelsApiKey() {
    return String((bindings as unknown as { PEXELS_API_KEY?: string }).PEXELS_API_KEY ?? '').trim();
  },
  /** Refuses to run authentication on a missing or weak secret. */
  get sessionSecret() {
    const secret = (bindings as unknown as { SESSION_SECRET?: string }).SESSION_SECRET ?? '';
    if (secret.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters');
    return secret;
  },
};
