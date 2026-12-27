import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths let the production build run from any sub-folder.
  base: './',
  server: {
    port: 5173,
    open: true,
  },
  build: {
    // three.js alone is larger than Vite's default 500 kB warning threshold.
    chunkSizeWarningLimit: 1400,
  },
});
