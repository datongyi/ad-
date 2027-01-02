import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export default defineConfig({
  resolve: {
    alias: {
      '@ad/shared-types': path.join(rootDir, 'packages', 'shared-types', 'dist', 'index.js'),
      '@ad/crypto': path.join(rootDir, 'packages', 'crypto', 'dist', 'index.js'),
      '@ad/scale-engine': path.join(rootDir, 'packages', 'scale-engine', 'dist', 'index.js'),
      '@ad/db/pg': path.join(rootDir, 'packages', 'db', 'dist', 'pg', 'index.js'),
      '@ad/db/sqlite': path.join(rootDir, 'packages', 'db', 'dist', 'sqlite', 'index.js'),
      '@ad/db': path.join(rootDir, 'packages', 'db', 'dist', 'index.js'),
    },
  },
  test: {
    environment: 'node',
    include: ['scripts/datasets/__tests__/**/*.test.ts'],
    testTimeout: 60000,
  },
});
