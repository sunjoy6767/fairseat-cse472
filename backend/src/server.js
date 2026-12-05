// HTTP server entry point (quick local, Docker "api" service, AWS EC2 app tier).
// If frontend/dist exists it is served too, so `npm run build && npm start` gives a
// single-port app (handy for the single-EC2 baseline in the load-test comparison).

import './lib/env.js'; // must stay first: loads .env before config is read
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app, { getDefaultContext } from './app.js';
import { getConfig } from './config.js';

const config = getConfig();
const root = express();
root.disable('x-powered-by');
root.use(app);

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
const serveStatic = process.env.SERVE_STATIC !== 'false' && fs.existsSync(path.join(distDir, 'index.html'));
if (serveStatic) {
  root.use(express.static(distDir, { index: false, maxAge: '1h' }));
  root.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

// Seed the memory store / create AWS clients before accepting traffic.
await getDefaultContext();

const server = root.listen(config.port, () => {
  console.log(`[fairseat] API listening on http://localhost:${config.port} (health: /api/health)`);
  if (serveStatic) console.log(`[fairseat] serving built frontend from ${distDir}`);
});

function shutdown(signal) {
  console.log(`[fairseat] ${signal} received, closing HTTP server...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
