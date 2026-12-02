import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the app calls /api/v1/b2b/portal on its own origin and Vite
// proxies it to the local backend, so CORS never comes into play. Point
// PORTAL_API_TARGET elsewhere only for a local or staging API: production's
// demo-brand is the live shop.
const apiTarget = process.env.PORTAL_API_TARGET || 'http://127.0.0.1:8000';

export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2019',
    sourcemap: false,
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    proxy: { '/api': { target: apiTarget, changeOrigin: true } },
  },
  test: {
    environment: 'jsdom',
  },
});
