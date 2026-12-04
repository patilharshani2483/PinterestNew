import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { sameOrigin } from './middleware/sameOrigin.js';
import { apiRoutes } from './routes/index.js';
import { serveUpload } from './controllers/imageController.js';

export function createApp() {
  const app = express();
  app.disable('etag');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, strictTransportSecurity: env.isProduction }));
  app.get('/uploads/:key', serveUpload);
  app.use('/api', cors({ origin: env.corsOrigins, credentials: true }), sameOrigin);
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', express.json({ limit: '200kb' }), apiRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
