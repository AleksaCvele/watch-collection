import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // relative paths, so the built app works from any folder (e.g. GitHub Pages /repo-name/)
  base: './',
  server: { port: 5173 },
  // three.js makes one big chunk; that's fine for a local app
  build: { chunkSizeWarningLimit: 1600 },
  test: {
    include: ['tests/**/*.test.ts'],
    // clock changes are part of what's tested, so pin a zone that has them
    env: { TZ: 'Europe/Paris' },
  },
});