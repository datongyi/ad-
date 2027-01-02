import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { SyncMapper } from '@ad/db';
import { scaleVersions } from '@ad/db/pg';
import { sha256Hex } from '@ad/crypto';
import {
  CLINICAL_BUNDLES,
  DELAYED_RECALL_TIMERS,
  SCALE_DEFINITIONS,
  SCALE_ENGINE_VERSION,
} from '@ad/scale-engine';
import type { ScaleVersion } from '@ad/shared-types';
import { DomainException } from '../../common/errors.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';

@Injectable()
export class ScalesService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listActiveDefinitions(): Promise<{
    engineVersion: string;
    etag: string;
    scaleVersions: ScaleVersion[];
    definitions: typeof SCALE_DEFINITIONS;
  }> {
    const rows = await this.database.withSystemBypassTx(async (tx) =>
      tx.select().from(scaleVersions).where(eq(scaleVersions.isActive, true)),
    );
    const mapped = rows
      .map((r) => SyncMapper.scaleVersionToDomain(r as unknown as Record<string, unknown>))
      .sort((a, b) => a.scaleCode.localeCompare(b.scaleCode));

    const etag = `"${sha256Hex(mapped.map((m) => `${m.scaleCode}:${m.version}:${m.checksumSha256}`).join('|')).slice(0, 24)}"`;

    return {
      engineVersion: SCALE_ENGINE_VERSION,
      etag,
      scaleVersions: mapped,
      definitions: SCALE_DEFINITIONS,
    };
  }

  async resolveActiveScaleVersion(scaleCode: string, explicitId?: string): Promise<ScaleVersion> {
    const row = await this.database.withSystemBypassTx(async (tx) => {
      if (explicitId) {
        const rows = await tx
          .select()
          .from(scaleVersions)
          .where(and(eq(scaleVersions.id, explicitId), eq(scaleVersions.scaleCode, scaleCode)))
          .limit(1);
        return rows[0] ?? null;
      }
      const rows = await tx
        .select()
        .from(scaleVersions)
        .where(and(eq(scaleVersions.scaleCode, scaleCode), eq(scaleVersions.isActive, true)))
        .limit(1);
      return rows[0] ?? null;
    });

    if (!row) {
      throw new DomainException(
        'NOT_FOUND',
        `未找到启用的量表版本配置：scaleCode=${scaleCode}`,
        HttpStatus.NOT_FOUND,
      );
    }
    return SyncMapper.scaleVersionToDomain(row as unknown as Record<string, unknown>);
  }

  listBundles() {
    return {
      engineVersion: SCALE_ENGINE_VERSION,
      bundles: CLINICAL_BUNDLES,
      delayedTimers: DELAYED_RECALL_TIMERS,
    };
  }
}
