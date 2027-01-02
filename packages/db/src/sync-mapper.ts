import {
  AnswerEventSchema,
  AssessmentSchema,
  AssessmentScoreSchema,
  AuditLogSchema,
  HospitalSchema,
  MediaFileSchema,
  PatientPiiRecordSchema,
  PatientSchema,
  ScaleVersionSchema,
  SyncOutboxConflictSchema,
  UserSchema,
  VisitSchema,
  type AnswerEvent,
  type Assessment,
  type AssessmentScore,
  type AuditLog,
  type Hospital,
  type MediaFile,
  type Patient,
  type PatientPiiRecord,
  type ScaleVersion,
  type SyncOutboxConflict,
  type User,
  type Visit,
} from '@ad/shared-types';

/**
 * 统一将 PG timestamptz / Date / SQLite TEXT 规范化为标准 UTC ISO-8601 字符串
 */
export function normalizeIsoTimestamp(value: string | Date): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  const trimmed = value.trim();
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  return parsed.toISOString();
}

export function normalizeNullableIsoTimestamp(
  value: string | Date | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return normalizeIsoTimestamp(value);
}

/**
 * 统一将 PG DATE / Date / SQLite TEXT 规范化为 YYYY-MM-DD
 */
export function normalizeIsoDate(value: string | Date): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return value.trim().slice(0, 10);
}

/**
 * 规范化 JSON 对象字段（兼容 SQLite JSON TEXT 与 PostgreSQL JSONB）
 */
export function normalizeJsonRecord(
  value: Record<string, unknown> | string | null | undefined,
): Record<string, unknown> {
  if (value === null || value === undefined) {
    return {};
  }
  if (typeof value === 'string') {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  }
  return value;
}

export function normalizeNullableJsonRecord(
  value: Record<string, unknown> | string | null | undefined,
): Record<string, unknown> | null {
  if (value === null || value === undefined) {
    return null;
  }
  return normalizeJsonRecord(value);
}

export function normalizeNumericString(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return typeof value === 'number' ? String(value) : value;
}

export function normalizeBoolean(value: boolean | number): boolean {
  return typeof value === 'number' ? value !== 0 : Boolean(value);
}

export function normalizeNumber(value: number | string): number {
  return typeof value === 'string' ? Number(value) : value;
}

export function normalizeNullableNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return normalizeNumber(value);
}

type RawRow = Record<string, unknown>;

/**
 * 端云双库确定性映射层（SyncMapper）：
 * 在 @ad/shared-types 领域实体与 SQLite / PostgreSQL 17 双方言行记录之间执行无损校验转换
 */
export const SyncMapper = {
  hospitalToDomain(row: RawRow): Hospital {
    return HospitalSchema.parse({
      id: row['id'],
      code: row['code'],
      name: row['name'],
      publicKey: row['publicKey'] ?? null,
      rsaPublicKey: row['rsaPublicKey'] ?? null,
      status: row['status'],
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
      updatedAt: normalizeIsoTimestamp(row['updatedAt'] as string | Date),
    });
  },

  userToDomain(row: RawRow): User {
    return UserSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      username: row['username'],
      passwordHash: row['passwordHash'],
      displayName: row['displayName'],
      roleCode: row['roleCode'],
      failedAttempts: normalizeNumber(row['failedAttempts'] as number | string),
      lockedUntil: normalizeNullableIsoTimestamp(row['lockedUntil'] as string | Date | null),
      status: row['status'],
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
      updatedAt: normalizeIsoTimestamp(row['updatedAt'] as string | Date),
    });
  },

  patientToDomain(row: RawRow): Patient {
    return PatientSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      localMrn: row['localMrn'],
      researchCode: row['researchCode'],
      gender: row['gender'],
      birthYear: normalizeNumber(row['birthYear'] as number | string),
      eduYears: normalizeNumber(row['eduYears'] as number | string),
      eduLevel: row['eduLevel'],
      defaultInformantRelation: row['defaultInformantRelation'] ?? null,
      consentResearch: normalizeBoolean(row['consentResearch'] as boolean | number),
      consentWithdrawnAt: normalizeNullableIsoTimestamp(
        row['consentWithdrawnAt'] as string | Date | null,
      ),
      version: normalizeNumber(row['version'] as number | string),
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
      updatedAt: normalizeIsoTimestamp(row['updatedAt'] as string | Date),
    });
  },

  patientPiiToDomain(row: RawRow): PatientPiiRecord {
    return PatientPiiRecordSchema.parse({
      patientId: row['patientId'],
      hospitalId: row['hospitalId'],
      fullNameEnc: row['fullNameEnc'],
      birthDateEnc: row['birthDateEnc'],
      idCardEnc: row['idCardEnc'] ?? null,
      phoneEnc: row['phoneEnc'] ?? null,
      addressEnc: row['addressEnc'] ?? null,
      informantContactEnc: row['informantContactEnc'] ?? null,
      keyVersion: normalizeNumber(row['keyVersion'] as number | string),
      updatedAt: normalizeIsoTimestamp(row['updatedAt'] as string | Date),
    });
  },

  visitToDomain(row: RawRow): Visit {
    return VisitSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      patientId: row['patientId'],
      visitNo: normalizeNumber(row['visitNo'] as number | string),
      visitCode: row['visitCode'],
      visitDate: normalizeIsoDate(row['visitDate'] as string | Date),
      ageAtVisit: normalizeNumber(row['ageAtVisit'] as number | string),
      bundleCode: row['bundleCode'] ?? null,
      informantRelation: row['informantRelation'] ?? null,
      status: row['status'],
      version: normalizeNumber(row['version'] as number | string),
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
      updatedAt: normalizeIsoTimestamp(row['updatedAt'] as string | Date),
    });
  },

  scaleVersionToDomain(row: RawRow): ScaleVersion {
    return ScaleVersionSchema.parse({
      id: row['id'],
      scaleCode: row['scaleCode'],
      scaleName: row['scaleName'],
      version: row['version'],
      schemaJson: normalizeJsonRecord(row['schemaJson'] as Record<string, unknown> | string),
      scoringRulesJson: normalizeJsonRecord(
        row['scoringRulesJson'] as Record<string, unknown> | string,
      ),
      checksumSha256: row['checksumSha256'],
      isActive: normalizeBoolean(row['isActive'] as boolean | number),
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
    });
  },

  assessmentToDomain(row: RawRow): Assessment {
    return AssessmentSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      visitId: row['visitId'],
      patientId: row['patientId'],
      scaleVersionId: row['scaleVersionId'],
      scaleCode: row['scaleCode'],
      raterId: row['raterId'],
      secondRaterId: row['secondRaterId'] ?? null,
      reviewerId: row['reviewerId'] ?? null,
      deliveryMode: row['deliveryMode'],
      status: row['status'],
      lastItemCode: row['lastItemCode'] ?? null,
      pausedAt: normalizeNullableIsoTimestamp(row['pausedAt'] as string | Date | null),
      elapsedMs: normalizeNumber(row['elapsedMs'] as number | string),
      signedHash: row['signedHash'] ?? null,
      signedSignature: row['signedSignature'] ?? null,
      signedAt: normalizeNullableIsoTimestamp(row['signedAt'] as string | Date | null),
      version: normalizeNumber(row['version'] as number | string),
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
      updatedAt: normalizeIsoTimestamp(row['updatedAt'] as string | Date),
    });
  },

  answerEventToDomain(row: RawRow): AnswerEvent {
    let rawValue: unknown = row['rawValue'] ?? null;
    if (typeof rawValue === 'string') {
      try {
        rawValue = JSON.parse(rawValue) as unknown;
      } catch {
        // 保留原始文本值
      }
    }
    return AnswerEventSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      assessmentId: row['assessmentId'],
      itemCode: row['itemCode'],
      answerStatus: row['answerStatus'],
      rawValue,
      itemScore: normalizeNumericString(row['itemScore'] as string | number | null),
      promptLevel: normalizeNullableNumber(row['promptLevel'] as number | string | null),
      responseMs: normalizeNullableNumber(row['responseMs'] as number | string | null),
      isCurrent: normalizeBoolean(row['isCurrent'] as boolean | number),
      actorId: row['actorId'],
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
    });
  },

  assessmentScoreToDomain(row: RawRow): AssessmentScore {
    return AssessmentScoreSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      assessmentId: row['assessmentId'],
      scaleCode: row['scaleCode'],
      totalScore: normalizeNumericString(row['totalScore'] as string | number | null),
      exactFraction: row['exactFraction'] ?? null,
      subscoresJson: normalizeJsonRecord(row['subscoresJson'] as Record<string, unknown> | string),
      cutoffFlag: row['cutoffFlag'] ?? null,
      needsReview: normalizeBoolean(row['needsReview'] as boolean | number),
      engineVersion: row['engineVersion'],
      computedAt: normalizeIsoTimestamp(row['computedAt'] as string | Date),
    });
  },

  mediaFileToDomain(row: RawRow): MediaFile {
    return MediaFileSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      assessmentId: row['assessmentId'],
      itemCode: row['itemCode'],
      mediaType: row['mediaType'],
      storageKey: row['storageKey'],
      fileSize: normalizeNumber(row['fileSize'] as number | string),
      sha256: row['sha256'],
      uploadStatus: row['uploadStatus'],
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
    });
  },

  syncOutboxConflictToDomain(row: RawRow): SyncOutboxConflict {
    return SyncOutboxConflictSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      recordType: row['recordType'],
      entityType: row['entityType'],
      entityId: row['entityId'],
      assessmentId: row['assessmentId'] ?? null,
      itemCode: row['itemCode'] ?? null,
      idempotencyKey: row['idempotencyKey'],
      syncSeq: normalizeNullableNumber(row['syncSeq'] as number | string | null),
      baseVersion: normalizeNumber(row['baseVersion'] as number | string),
      localPayloadJson: normalizeJsonRecord(
        row['localPayloadJson'] as Record<string, unknown> | string,
      ),
      serverPayloadJson: normalizeNullableJsonRecord(
        row['serverPayloadJson'] as Record<string, unknown> | string | null,
      ),
      status: row['status'],
      retryCount: normalizeNumber(row['retryCount'] as number | string),
      resolvedBy: row['resolvedBy'] ?? null,
      resolvedAt: normalizeNullableIsoTimestamp(row['resolvedAt'] as string | Date | null),
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
      updatedAt: normalizeIsoTimestamp(row['updatedAt'] as string | Date),
    });
  },

  auditLogToDomain(row: RawRow): AuditLog {
    return AuditLogSchema.parse({
      id: row['id'],
      hospitalId: row['hospitalId'],
      actorId: row['actorId'] ?? null,
      deviceId: row['deviceId'] ?? null,
      actionType: row['actionType'],
      targetType: row['targetType'],
      targetId: row['targetId'] ?? null,
      diffSummaryJson: normalizeNullableJsonRecord(
        row['diffSummaryJson'] as Record<string, unknown> | string | null,
      ),
      prevHash: row['prevHash'],
      recordHash: row['recordHash'],
      clientIp: row['clientIp'] ?? null,
      createdAt: normalizeIsoTimestamp(row['createdAt'] as string | Date),
    });
  },
} as const;
