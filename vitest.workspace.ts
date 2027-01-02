import { defineWorkspace } from 'vitest/config';

export default defineWorkspace([
  'packages/shared-types',
  'packages/crypto',
  'packages/scale-engine',
  'packages/db',
  'apps/server',
  'apps/desktop',
]);
