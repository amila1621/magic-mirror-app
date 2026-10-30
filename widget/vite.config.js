import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const widgetRoot = fileURLToPath(new URL('.', import.meta.url));
// Translations live with the consumer app (plan 6.5); the widget only reads
// <lang>/widget.json from there.
const localesDir = fileURLToPath(new URL('../frontend/src/i18n/locales', import.meta.url));

// The iframe app is served at /frame/ (plan 6.1); its hashed assets stay in
// /assets/ so they can be cached immutably.
function frameHtml() {
  return {
    name: 'mm-frame-html',
    apply: 'build',
    writeBundle(options) {
      mkdirSync(join(options.dir, 'frame'), { recursive: true });
      renameSync(join(options.dir, 'index.html'), join(options.dir, 'frame/index.html'));
    },
  };
}

export default defineConfig(({ mode }) => {
  // Entry 1: the loader, a dependency-free IIFE at dist/v1/loader.js.
  if (mode === 'loader') {
    return {
      publicDir: false,
      build: {
        outDir: 'dist/v1',
        emptyOutDir: false,
        target: 'es2017',
        lib: {
          entry: 'src/loader/loader.js',
          name: 'MagicMirrorLoader',
          formats: ['iife'],
          fileName: () => 'loader.js',
        },
      },
    };
  }

  // Entry 2: the iframe app (index.html -> dist/frame/index.html + dist/assets/*).
  return {
    base: '/',
    plugins: [react(), frameHtml()],
    resolve: { alias: { '@locales': localesDir } },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      target: 'es2019',
      modulePreload: { polyfill: false },
      rollupOptions: { input: 'index.html' },
    },
    server: {
      // IPv4 so both http://localhost:5173 and http://127.0.0.1:5173 work; the
      // dev host page uses the second as a different origin from the frame.
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      // MM_API_TARGET lets a local API run on another port when 8000 is taken.
      proxy: { '/api': { target: process.env.MM_API_TARGET || 'http://localhost:8000' } },
      fs: { allow: [widgetRoot, localesDir] },
    },
  };
});
