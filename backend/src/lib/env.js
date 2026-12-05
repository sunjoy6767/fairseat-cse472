// Side-effect import: loads the repo-root .env file (if present) into process.env.
// Import it FIRST in entry points (server, worker, scripts) so config sees the values.
// Variables already set in the real environment win over the file.
// Not used by app.js/tests/Vercel: those rely on the real environment only.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env');

if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}
