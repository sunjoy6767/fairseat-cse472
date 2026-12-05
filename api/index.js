// Vercel entry point: the whole Express API as one serverless function.
// vercel.json rewrites /api/(.*) here; req.url keeps the original /api/... path,
// so the normal Express routes match. Runs in memory mode with no env vars.
import app from '../backend/src/app.js';

export default app;
