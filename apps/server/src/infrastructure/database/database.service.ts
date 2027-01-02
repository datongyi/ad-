import { Inject, Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { and, count, eq } from 'drizzle-orm';
import { generateUuidV7, nowIso } from '@ad/db';
import {
  allocateSyncSeq,
  assessments,
  createPgClient,
  hospitals,
  patients,
  scaleVersions,
  syncOutboxConflicts,
  users,
  withHospitalTx,
  withSystemBypassTx,
  type AnyPgDrizzleDb,
  type PgDatabaseHandle,
} from '@ad/db/pg';
import { hashPassword } from '@ad/crypto';
import { getAllScaleVersionSeeds } from '@ad/scale-engine';
import type { RoleCode, SyncEntityType } from '@ad/shared-types';
import { APP_CONFIG } from '../../common/constants.js';
import type { AppConfig } from '../../config/env.schema.js';
import { seedMultiHospitalDemoCohort } from '../../seed/demo-seeder.js';

export interface SeededAccountSpec {
  username: string;
  password: string;
  displayName: string;
  roleCode: RoleCode;
}

export const DEFAULT_SEEDED_ACCOUNTS: readonly SeededAccountSpec[] = [
  { username: 'rater01', password: 'Clinician#2026!', displayName: '张评估员', roleCode: 'rater' },
  { username: 'rater02', password: 'Clinician#2026!', displayName: '陈盲评员', roleCode: 'rater' },
  {
    username: 'reviewer01',
    password: 'Reviewer#2026!',
    displayName: '李复核医师',
    roleCode: 'reviewer',
  },
  {
    username: 'depthead01',
    password: 'DeptHead#2026!',
    displayName: '王科主任',
    roleCode: 'dept_head',
  },
  {
    username: 'researcher01',
    password: 'Research#2026!',
    displayName: '赵研究员',
    roleCode: 'researcher',
  },
  {
    username: 'admin01',
    password: 'SysAdmin#2026!',
    displayName: '周系统管理员',
    roleCode: 'admin',
  },
];

export interface RecordSyncReceiptParams {
  hospitalId: string;
  entityType: SyncEntityType;
  entityId: string;
  assessmentId?: string | null;
  itemCode?: string | null;
  idempotencyKey?: string;
  baseVersion: number;
  payload: Record<string, unknown>;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private handle?: PgDatabaseHandle;
  private defaultHospitalId?: string;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async onModuleInit(): Promise<void> {
    if (this.config.dbDriver === 'pg') {
      if (!this.config.databaseUrl) {
        throw new Error('DB_DRIVER=pg 时必须配置 DATABASE_URL');
      }
      this.handle = await createPgClient({
        mode: 'pg',
        connectionString: this.config.databaseUrl,
        runMigrations: true,
      });
    } else {
      this.handle = await createPgClient({
        mode: 'pglite',
        dataDir: this.config.pgliteDataDir,
        runMigrations: true,
      });
    }

    await this.ensureScaleVersionsSeeded();
    if (this.config.seedDefaultData) {
      await this.ensureDefaultHospitalAndUsersSeeded();
      if (this.config.deployMode === 'local_dev' && this.config.nodeEnv !== 'test') {
        await this.ensureQuickDemoCohortSeeded();
      }
    }
  }

  async getBootstrapSummary(): Promise<{
    hospitalCount: number;
    patientCount: number;
    assessmentCount: number;
    openConflictCount: number;
  }> {
    return this.withSystemBypassTx(async (tx) => {
      const [hRows, pRows, aRows, cRows] = await Promise.all([
        tx.select({ total: count() }).from(hospitals),
        tx.select({ total: count() }).from(patients),
        tx.select({ total: count() }).from(assessments),
        tx
          .select({ total: count() })
          .from(syncOutboxConflicts)
          .where(
            and(
              eq(syncOutboxConflicts.recordType, 'conflict'),
              eq(syncOutboxConflicts.status, 'conflict'),
            ),
          ),
      ]);
      return {
        hospitalCount: Number(hRows[0]?.total ?? 0),
        patientCount: Number(pRows[0]?.total ?? 0),
        assessmentCount: Number(aRows[0]?.total ?? 0),
        openConflictCount: Number(cRows[0]?.total ?? 0),
      };
    });
  }

  get db(): AnyPgDrizzleDb {
    if (!this.handle) {
      throw new Error('DatabaseService 尚未完成初始化');
    }
    return this.handle.db;
  }

  getDefaultHospitalId(): string | undefined {
    return this.defaultHospitalId;
  }

  async withHospitalTx<T>(hospitalId: string, fn: (tx: AnyPgDrizzleDb) => Promise<T>): Promise<T> {
    return withHospitalTx(this.db, hospitalId, fn);
  }

  async withSystemBypassTx<T>(fn: (tx: AnyPgDrizzleDb) => Promise<T>): Promise<T> {
    return withSystemBypassTx(this.db, fn);
  }

  async allocateSyncSeq(tx: AnyPgDrizzleDb): Promise<number> {
    return allocateSyncSeq(tx);
  }

  /**
   * 护栏 #2：所有联网常规 REST 写接口同事务追加轻量 sync_seq 变更收据，
   * 确保离线桌面端通过 GET /api/v1/sync/pull 增量拉取零漏更。
   */
  async recordSyncReceipt(tx: AnyPgDrizzleDb, params: RecordSyncReceiptParams): Promise<number> {
    const syncSeq = await allocateSyncSeq(tx);
    const now = nowIso();
    await tx.insert(syncOutboxConflicts).values({
      id: generateUuidV7(),
      hospitalId: params.hospitalId,
      recordType: 'outbox',
      entityType: params.entityType,
      entityId: params.entityId,
      assessmentId: params.assessmentId ?? null,
      itemCode: params.itemCode ?? null,
      idempotencyKey: params.idempotencyKey ?? generateUuidV7(),
      syncSeq,
      baseVersion: params.baseVersion,
      localPayloadJson: params.payload,
      serverPayloadJson: params.payload,
      status: 'synced',
      retryCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    return syncSeq;
  }

  async healthCheck(): Promise<boolean> {
    if (!this.handle) return false;
    try {
      const rows = await this.handle.executeRaw('SELECT 1 AS ok');
      return rows.length > 0;
    } catch {
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.handle) {
      await this.handle.close();
      this.handle = undefined;
    }
  }

  private async ensureScaleVersionsSeeded(): Promise<void> {
    const seeds = getAllScaleVersionSeeds();
    const now = nowIso();
    await this.withSystemBypassTx(async (tx) => {
      for (const seed of seeds) {
        await tx
          .insert(scaleVersions)
          .values({
            id: generateUuidV7(),
            scaleCode: seed.scaleCode,
            scaleName: seed.scaleName,
            version: seed.version,
            schemaJson: seed.schemaJson,
            scoringRulesJson: seed.scoringRulesJson,
            checksumSha256: seed.checksumSha256,
            isActive: seed.isActive,
            createdAt: now,
          })
          .onConflictDoNothing({ target: [scaleVersions.scaleCode, scaleVersions.version] });
      }
    });
  }

  private async ensureDefaultHospitalAndUsersSeeded(): Promise<void> {
    await this.withSystemBypassTx(async (tx) => {
      const existingHosp = await tx
        .select()
        .from(hospitals)
        .where(eq(hospitals.code, this.config.hospital.code))
        .limit(1);

      let hospId: string;
      const now = nowIso();
      if (existingHosp[0]) {
        hospId = existingHosp[0].id;
      } else {
        hospId = generateUuidV7();
        await tx.insert(hospitals).values({
          id: hospId,
          code: this.config.hospital.code,
          name: this.config.hospital.name,
          publicKey: this.config.crypto.signingPublicKeyPem,
          rsaPublicKey: this.config.crypto.exchangeRsaPublicKeyPem,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        });
      }
      this.defaultHospitalId = hospId;

      const userCountRows = await tx
        .select({ total: count() })
        .from(users)
        .where(eq(users.hospitalId, hospId));
      const existingUsers = Number(userCountRows[0]?.total ?? 0);
      if (existingUsers > 0) return;

      for (const spec of DEFAULT_SEEDED_ACCOUNTS) {
        const passwordHash = await hashPassword(spec.password);
        await tx
          .insert(users)
          .values({
            id: generateUuidV7(),
            hospitalId: hospId,
            username: spec.username,
            passwordHash,
            displayName: spec.displayName,
            roleCode: spec.roleCode,
            failedAttempts: 0,
            lockedUntil: null,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing({ target: users.username });
      }
    });
  }

  private async ensureQuickDemoCohortSeeded(): Promise<void> {
    const existingPatients = await this.withSystemBypassTx(async (tx) => {
      const rows = await tx.select({ total: count() }).from(patients);
      return Number(rows[0]?.total ?? 0);
    });
    if (existingPatients > 0) return;

    await seedMultiHospitalDemoCohort(this, this.config, {
      patientCount: 24,
      includeDetailedAnswersLimit: 24,
    });
  }
}
