import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export default defineConfig({
  root: rootDir,
  resolve: {
    alias: [
      {
        find: '@ad/shared-types',
        replacement: path.join(rootDir, 'packages/shared-types/src/index.ts'),
      },
      {
        find: '@ad/crypto',
        replacement: path.join(rootDir, 'packages/crypto/src/index.ts'),
      },
      {
        find: '@ad/scale-engine',
        replacement: path.join(rootDir, 'packages/scale-engine/src/index.ts'),
      },
      {
        find: '@ad/db/sqlite',
        replacement: path.join(rootDir, 'packages/db/src/sqlite/index.ts'),
      },
      {
        find: '@ad/db/pg',
        replacement: path.join(rootDir, 'packages/db/src/pg/index.ts'),
      },
      {
        find: '@ad/db',
        replacement: path.join(rootDir, 'packages/db/src/index.ts'),
      },
    ],
  },
  test: {
    name: 'qa-cross-layer',
    include: ['tests/contract/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    globals: false,
  },
});
