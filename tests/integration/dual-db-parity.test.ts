import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GENESIS_AUDIT_HASH,
  computeAuditRecordHash,
  dekToSqlCipherHexKey,
  generateProjectSaltHex,
  generateResearchCode,
  generateSqlCipherDek,
} from '@ad/crypto';
import { generateUuidV7, nowIso, verifyDialectSchemaParity } from '@ad/db';
import {
  PG_CANONICAL_TABLES,
  allocateSyncSeq,
  auditLogs as pgAuditLogs,
  createPgliteClient,
  hospitals as pgHospitals,
  patients as pgPatients,
  withHospitalTx,
  withSystemBypassTx,
} from '@ad/db/pg';
import {
  SQLITE_CANONICAL_TABLES,
  SqlcipherAuthError,
  auditLogs as sqliteAuditLogs,
  hospitals as sqliteHospitals,
  openEncryptedSqlite,
  patients as sqlitePatients,
} from '@ad/db/sqlite';

describe('Dual-Dialect Drizzle Parity, SQLCipher 4 Encryption & PG 17 RLS Isolation', () => {
  it('confirms zero column/table drift between SQLite and PostgreSQL 17 schemas across all 12 tables', () => {
    const report = verifyDialectSchemaParity(SQLITE_CANONICAL_TABLES, PG_CANONICAL_TABLES);
    expect(report.valid).toBe(true);
    expect(report.diffs).toEqual([]);
    expect(report.checkedTables).toBe(12);
  });

  it('encrypts SQLite on disk with SQLCipher 4 (zero plaintext leak), rejects wrong key, and blocks audit mutation', () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'zhiheng-qa-sqlite-'));
    const dbFile = path.join(tempDir, 'clinic.sqlcipher.db');
    const keyHex = dekToSqlCipherHexKey(generateSqlCipherDek());
    const wrongKeyHex = dekToSqlCipherHexKey(generateSqlCipherDek());
    const sentinelMrn = 'QA-SENTINEL-MRN-99887766';

    let activeHandle: ReturnType<typeof openEncryptedSqlite> | null = null;
    try {
      const handle = openEncryptedSqlite({
        filePath: dbFile,
        encryptionKeyHex: keyHex,
        runMigrations: true,
      });
      activeHandle = handle;

      const hospitalId = generateUuidV7();
      const patientId = generateUuidV7();
      const auditId = generateUuidV7();
      const createdAt = nowIso();
      const salt = generateProjectSaltHex();

      handle.db
        .insert(sqliteHospitals)
        .values({
          id: hospitalId,
          code: 'QA-HOSP-1',
          name: 'QA 测试医院',
          status: 'active',
          createdAt,
          updatedAt: createdAt,
        })
        .run();

      handle.db
        .insert(sqlitePatients)
        .values({
          id: patientId,
          hospitalId,
          localMrn: sentinelMrn,
          researchCode: generateResearchCode({
            projectSalt: salt,
            hospitalId,
            localMrn: sentinelMrn,
          }),
          gender: 'male',
          birthYear: 1953,
          eduYears: 9,
          eduLevel: 'middle_or_high',
          consentResearch: true,
          version: 1,
          createdAt,
          updatedAt: createdAt,
        })
        .run();

      const recordHash = computeAuditRecordHash({
        prevHash: GENESIS_AUDIT_HASH,
        hospitalId,
        actorId: null,
        actionType: 'patient.create',
        targetType: 'patient',
        targetId: patientId,
        diffSummaryJson: { mrnMasked: true },
        createdAt,
      });

      handle.db
        .insert(sqliteAuditLogs)
        .values({
          id: auditId,
          hospitalId,
          actorId: null,
          actionType: 'patient.create',
          targetType: 'patient',
          targetId: patientId,
          diffSummaryJson: { mrnMasked: true },
          prevHash: GENESIS_AUDIT_HASH,
          recordHash,
          createdAt,
        })
        .run();

      // Append-only audit trigger must reject UPDATE/DELETE
      expect(() =>
        handle.raw.prepare('DELETE FROM audit_logs WHERE id = ?').run(auditId),
      ).toThrow();

      handle.close();
      activeHandle = null;

      // Raw disk bytes MUST NOT leak plaintext sentinel MRN
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const rawDiskBytes = readFileSync(dbFile);
      expect(rawDiskBytes.includes(Buffer.from(sentinelMrn, 'utf8'))).toBe(false);

      // Re-opening with wrong SQLCipher key must throw SqlcipherAuthError
      expect(() =>
        openEncryptedSqlite({
          filePath: dbFile,
          encryptionKeyHex: wrongKeyHex,
          runMigrations: false,
        }),
      ).toThrow(SqlcipherAuthError);

      // Re-opening with correct key reads back cleanly
      const reopened = openEncryptedSqlite({
        filePath: dbFile,
        encryptionKeyHex: keyHex,
        runMigrations: false,
      });
      activeHandle = reopened;
      const rows = reopened.db.select().from(sqlitePatients).all();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.localMrn).toBe(sentinelMrn);
      reopened.close();
      activeHandle = null;
    } finally {
      activeHandle?.close();
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces PostgreSQL 17.5 (PGlite) tenant RLS isolation, monotonic sync_seq, and immutable audit_logs', async () => {
    const pgHandle = await createPgliteClient({ runMigrations: true });
    try {
      const hospA = generateUuidV7();
      const hospB = generateUuidV7();
      const patA = generateUuidV7();
      const patB = generateUuidV7();
      const createdAt = nowIso();
      const salt = generateProjectSaltHex();

      await withSystemBypassTx(pgHandle.db, async (tx) => {
        await tx.insert(pgHospitals).values([
          {
            id: hospA,
            code: 'HOSP-RLS-A',
            name: '医院A',
            status: 'active',
            createdAt,
            updatedAt: createdAt,
          },
          {
            id: hospB,
            code: 'HOSP-RLS-B',
            name: '医院B',
            status: 'active',
            createdAt,
            updatedAt: createdAt,
          },
        ]);

        await tx.insert(pgPatients).values([
          {
            id: patA,
            hospitalId: hospA,
            localMrn: 'SHARED-001',
            researchCode: generateResearchCode({
              projectSalt: salt,
              hospitalId: hospA,
              localMrn: 'SHARED-001',
            }),
            gender: 'female',
            birthYear: 1951,
            eduYears: 6,
            eduLevel: 'illiterate_or_primary',
            consentResearch: true,
            version: 1,
            createdAt,
            updatedAt: createdAt,
          },
          {
            id: patB,
            hospitalId: hospB,
            localMrn: 'SHARED-001',
            researchCode: generateResearchCode({
              projectSalt: salt,
              hospitalId: hospB,
              localMrn: 'SHARED-001',
            }),
            gender: 'male',
            birthYear: 1956,
            eduYears: 15,
            eduLevel: 'college_plus',
            consentResearch: true,
            version: 1,
            createdAt,
            updatedAt: createdAt,
          },
        ]);
      });

      // Hospital A context sees ONLY Hospital A patient
      const visibleToA = await withHospitalTx(pgHandle.db, hospA, async (tx) => {
        return tx.select().from(pgPatients);
      });
      expect(visibleToA).toHaveLength(1);
      expect(visibleToA[0]?.id).toBe(patA);

      // Hospital B context sees ONLY Hospital B patient
      const visibleToB = await withHospitalTx(pgHandle.db, hospB, async (tx) => {
        return tx.select().from(pgPatients);
      });
      expect(visibleToB).toHaveLength(1);
      expect(visibleToB[0]?.id).toBe(patB);

      // Monotonic sync_seq allocation & append-only audit_logs guard under ad_app_user
      const seqs = await withHospitalTx(pgHandle.db, hospA, async (tx) => {
        const s1 = await allocateSyncSeq(tx);
        const s2 = await allocateSyncSeq(tx);
        const auditId = generateUuidV7();
        const recordHash = computeAuditRecordHash({
          prevHash: GENESIS_AUDIT_HASH,
          hospitalId: hospA,
          actorId: null,
          actionType: 'patient.create',
          targetType: 'patient',
          targetId: patA,
          diffSummaryJson: { ok: true },
          createdAt,
        });
        await tx.insert(pgAuditLogs).values({
          id: auditId,
          hospitalId: hospA,
          actorId: null,
          actionType: 'patient.create',
          targetType: 'patient',
          targetId: patA,
          diffSummaryJson: { ok: true },
          prevHash: GENESIS_AUDIT_HASH,
          recordHash,
          createdAt,
        });
        return [s1, s2];
      });
      expect(seqs[1]!).toBeGreaterThan(seqs[0]!);

      // Deleting from audit_logs as ad_app_user MUST fail
      await expect(
        withHospitalTx(pgHandle.db, hospA, async (tx) => {
          await tx.delete(pgAuditLogs);
        }),
      ).rejects.toThrow();
    } finally {
      await pgHandle.close();
    }
  });
});
