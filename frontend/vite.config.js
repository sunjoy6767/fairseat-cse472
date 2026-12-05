import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The UI always calls relative /api/... URLs.
//   dev:    Vite proxies /api -> http://localhost:3000 (the Express API)
//   docker: nginx proxies /api -> http://api:3000
//   vercel: vercel.json rewrites /api/* -> the serverless function
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  preview: { port: 4173 },
});
