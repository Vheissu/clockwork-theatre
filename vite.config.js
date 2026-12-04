import { defineConfig } from 'vite';

// In development the API runs on its own port (see server/dev.js) and Vite
// forwards /api to it. In production the same server serves dist/ itself.
export default defineConfig({
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:5174', changeOrigin: true } },
  },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 900 },
});
