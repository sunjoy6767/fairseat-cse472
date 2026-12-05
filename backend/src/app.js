// The Express app. Exported WITHOUT calling listen(), so the same app runs as:
//   - a normal server        (src/server.js: local, Docker, AWS EC2)
//   - a serverless function  (api/index.js: Vercel)
//   - an in-process app      (tests)

import express from 'express';
import { createContainer } from './container.js';
import { errorHandler, notFoundHandler } from './lib/errors.js';
import authRoutes from './routes/auth.js';
import sectionRoutes from './routes/sections.js';
import registrationRoutes from './routes/registration.js';
import studentRoutes from './routes/student.js';
import systemRoutes from './routes/system.js';

/**
 * @param {{ getContext: () => Promise<object> }} options
 *   getContext resolves the drivers (lazy, so cold starts and imports stay cheap).
 */
export function createApp({ getContext }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true); // behind nginx / ALB / Vercel
  app.use(express.json({ limit: '16kb' }));

  app.use('/api', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    req.ctx = await getContext();
    next();
  });

  app.use('/api', systemRoutes);
  app.use('/api', authRoutes);
  app.use('/api', sectionRoutes);
  app.use('/api', registrationRoutes);
  app.use('/api', studentRoutes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

// Process-wide context, created on first use and shared by every request.
let contextPromise;
export function getDefaultContext() {
  contextPromise ??= createContainer().catch((err) => {
    contextPromise = undefined; // allow a retry on the next request
    throw err;
  });
  return contextPromise;
}

export const app = createApp({ getContext: getDefaultContext });
export default app;
