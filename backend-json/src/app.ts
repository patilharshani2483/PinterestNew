import { existsSync } from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { mediaDir } from './container.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRoutes } from './routes/index.js';

export function createApp() {
  const app = express();
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'data:', 'blob:'],
          // The app is also served over plain http on localhost.
          'upgrade-insecure-requests': null,
        },
      },
    }),
  );
  app.use(cors({ origin: env.corsOrigins }));
  app.use(express.json({ limit: '200kb' }));

  app.use('/media', express.static(mediaDir, { maxAge: '7d', index: false }));
  app.use('/uploads', express.static(env.uploadsDir, { maxAge: '7d', index: false, dotfiles: 'ignore' }));
  app.use('/api', apiRoutes);

  // After `npm run build`, the API also serves the web app, with direct links working.
  const indexHtml = path.join(env.frontendDist, 'index.html');
  if (existsSync(indexHtml)) {
    app.use(express.static(env.frontendDist));
    app.get(/^\/(?!api\/|uploads\/|media\/|assets\/)/, (_req, res) => res.sendFile(indexHtml));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
