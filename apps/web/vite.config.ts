import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Long-lived vendor chunks: app releases do not invalidate cached libraries. */
const VENDOR_CHUNKS: Record<string, readonly string[]> = {
  react: ['react', 'react-dom', 'scheduler'],
  router: ['react-router'],
  data: ['dexie', 'dexie-react-hooks', 'zod'],
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // In development the API runs separately (pnpm --filter @papertrack/api dev).
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  build: {
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          for (const [chunk, packages] of Object.entries(VENDOR_CHUNKS)) {
            if (packages.some((name) => id.includes(`/node_modules/${name}/`))) {
              return chunk;
            }
          }
          return undefined;
        },
      },
    },
  },
});
