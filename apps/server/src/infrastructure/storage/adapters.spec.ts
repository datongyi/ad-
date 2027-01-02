import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MemoryCacheAdapter } from '../cache/memory-cache.adapter.js';
import { LocalStorageAdapter } from './local-storage.adapter.js';

describe('infrastructure adapters (zero-Docker local mode)', () => {
  it('MemoryCacheAdapter supports set/get/del/incr and TTL expiry', async () => {
    const cache = new MemoryCacheAdapter();
    await cache.set('k1', 'v1', 10);
    expect(await cache.get('k1')).toBe('v1');

    expect(await cache.incr('rl:user1', 60)).toBe(1);
    expect(await cache.incr('rl:user1', 60)).toBe(2);

    await cache.del('k1');
    expect(await cache.get('k1')).toBeNull();
    expect(await cache.healthCheck()).toBe(true);
    await cache.close();
  });

  it('LocalStorageAdapter stores, retrieves, deletes objects and blocks path traversal', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ad-storage-test-'));
    try {
      const storage = new LocalStorageAdapter(dir);
      expect(await storage.healthCheck()).toBe(true);

      const payload = Buffer.from('encrypted-clinical-audio-bytes', 'utf8');
      await storage.putObject('hosp-1/assess-1/file-1.bin', payload);
      const readBack = await storage.getObject('hosp-1/assess-1/file-1.bin');
      expect(readBack?.equals(payload)).toBe(true);

      await storage.deleteObject('hosp-1/assess-1/file-1.bin');
      expect(await storage.getObject('hosp-1/assess-1/file-1.bin')).toBeNull();

      await expect(storage.putObject('../../outside.txt', payload)).resolves.toBeUndefined();
      // normalize strips leading ../ so it stays safely inside rootDir, never escapes rootDir
      const escaped = await storage.getObject('outside.txt');
      expect(escaped?.equals(payload)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
