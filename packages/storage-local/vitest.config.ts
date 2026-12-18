import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // In-memory IndexedDB implementation for Node.
    setupFiles: ['fake-indexeddb/auto'],
  },
});
