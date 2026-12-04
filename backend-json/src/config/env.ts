import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

/** Absolute path of the backend package, identical for src/ (tsx) and dist/ (node). */
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
dotenv.config({ path: path.join(backendRoot, '.env'), quiet: true });

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    API_PORT: z.coerce.number().int().positive().optional(),
    // Set by most hosts. Ignored in development, where it usually belongs to the web server.
    PORT: z.coerce.number().int().positive().optional(),
    CORS_ORIGINS: z.string().default('http://localhost:5180'),
    OWNER_KEY: z.string().min(8),
    MAX_UPLOAD_MB: z.coerce.number().positive().max(50).default(10),
    DATA_DIR: z.string().optional(),
    UPLOADS_DIR: z.string().optional(),
  })
  .refine((e) => e.NODE_ENV !== 'production' || (e.OWNER_KEY.length >= 16 && e.OWNER_KEY !== 'change-me-owner-key'), {
    message: 'Set a private OWNER_KEY of at least 16 characters in production',
    path: ['OWNER_KEY'],
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration (see backend/.env.example):');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

const e = parsed.data;
export const env = {
  nodeEnv: e.NODE_ENV,
  isProduction: e.NODE_ENV === 'production',
  port: e.API_PORT ?? (e.NODE_ENV === 'production' ? e.PORT : undefined) ?? 4100,
  corsOrigins: e.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
  ownerKey: e.OWNER_KEY,
  maxUploadBytes: Math.round(e.MAX_UPLOAD_MB * 1024 * 1024),
  seedDir: path.join(backendRoot, 'data', 'seed'),
  dataDir: e.DATA_DIR ?? path.join(backendRoot, 'data', 'runtime'),
  uploadsDir: e.UPLOADS_DIR ?? path.join(backendRoot, 'uploads'),
  frontendDist: path.resolve(backendRoot, '..', 'frontend', 'dist'),
};
