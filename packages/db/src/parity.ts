import { getTableColumns, getTableName, type Table } from 'drizzle-orm';
import { CANONICAL_TABLE_NAMES, type CanonicalTableName } from '@ad/shared-types';

export interface CanonicalColumnSpec {
  property: string;
  sqlName: string;
}

/**
 * 12 张规范数据表端云唯一列契约清单（用于 CI 校验 SQLite 与 PostgreSQL 17 零字段漂移）
 */
export const CANONICAL_TABLE_COLUMNS: Record<CanonicalTableName, readonly CanonicalColumnSpec[]> = {
  hospitals: [
    { property: 'id', sqlName: 'id' },
    { property: 'code', sqlName: 'code' },
    { property: 'name', sqlName: 'name' },
    { property: 'publicKey', sqlName: 'public_key' },
    { property: 'rsaPublicKey', sqlName: 'rsa_public_key' },
    { property: 'status', sqlName: 'status' },
    { property: 'createdAt', sqlName: 'created_at' },
    { property: 'updatedAt', sqlName: 'updated_at' },
  ],
  users: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'username', sqlName: 'username' },
    { property: 'passwordHash', sqlName: 'password_hash' },
    { property: 'displayName', sqlName: 'display_name' },
    { property: 'roleCode', sqlName: 'role_code' },
    { property: 'failedAttempts', sqlName: 'failed_attempts' },
    { property: 'lockedUntil', sqlName: 'locked_until' },
    { property: 'status', sqlName: 'status' },
    { property: 'createdAt', sqlName: 'created_at' },
    { property: 'updatedAt', sqlName: 'updated_at' },
  ],
  patients: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'localMrn', sqlName: 'local_mrn' },
    { property: 'researchCode', sqlName: 'research_code' },
    { property: 'gender', sqlName: 'gender' },
    { property: 'birthYear', sqlName: 'birth_year' },
    { property: 'eduYears', sqlName: 'edu_years' },
    { property: 'eduLevel', sqlName: 'edu_level' },
    { property: 'defaultInformantRelation', sqlName: 'default_informant_relation' },
    { property: 'consentResearch', sqlName: 'consent_research' },
    { property: 'consentWithdrawnAt', sqlName: 'consent_withdrawn_at' },
    { property: 'version', sqlName: 'version' },
    { property: 'createdAt', sqlName: 'created_at' },
    { property: 'updatedAt', sqlName: 'updated_at' },
  ],
  patient_pii: [
    { property: 'patientId', sqlName: 'patient_id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'fullNameEnc', sqlName: 'full_name_enc' },
    { property: 'birthDateEnc', sqlName: 'birth_date_enc' },
    { property: 'idCardEnc', sqlName: 'id_card_enc' },
    { property: 'phoneEnc', sqlName: 'phone_enc' },
    { property: 'addressEnc', sqlName: 'address_enc' },
    { property: 'informantContactEnc', sqlName: 'informant_contact_enc' },
    { property: 'keyVersion', sqlName: 'key_version' },
    { property: 'updatedAt', sqlName: 'updated_at' },
  ],
  visits: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'patientId', sqlName: 'patient_id' },
    { property: 'visitNo', sqlName: 'visit_no' },
    { property: 'visitCode', sqlName: 'visit_code' },
    { property: 'visitDate', sqlName: 'visit_date' },
    { property: 'ageAtVisit', sqlName: 'age_at_visit' },
    { property: 'bundleCode', sqlName: 'bundle_code' },
    { property: 'informantRelation', sqlName: 'informant_relation' },
    { property: 'status', sqlName: 'status' },
    { property: 'version', sqlName: 'version' },
    { property: 'createdAt', sqlName: 'created_at' },
    { property: 'updatedAt', sqlName: 'updated_at' },
  ],
  scale_versions: [
    { property: 'id', sqlName: 'id' },
    { property: 'scaleCode', sqlName: 'scale_code' },
    { property: 'scaleName', sqlName: 'scale_name' },
    { property: 'version', sqlName: 'version' },
    { property: 'schemaJson', sqlName: 'schema_json' },
    { property: 'scoringRulesJson', sqlName: 'scoring_rules_json' },
    { property: 'checksumSha256', sqlName: 'checksum_sha256' },
    { property: 'isActive', sqlName: 'is_active' },
    { property: 'createdAt', sqlName: 'created_at' },
  ],
  assessments: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'visitId', sqlName: 'visit_id' },
    { property: 'patientId', sqlName: 'patient_id' },
    { property: 'scaleVersionId', sqlName: 'scale_version_id' },
    { property: 'scaleCode', sqlName: 'scale_code' },
    { property: 'raterId', sqlName: 'rater_id' },
    { property: 'secondRaterId', sqlName: 'second_rater_id' },
    { property: 'reviewerId', sqlName: 'reviewer_id' },
    { property: 'deliveryMode', sqlName: 'delivery_mode' },
    { property: 'status', sqlName: 'status' },
    { property: 'lastItemCode', sqlName: 'last_item_code' },
    { property: 'pausedAt', sqlName: 'paused_at' },
    { property: 'elapsedMs', sqlName: 'elapsed_ms' },
    { property: 'signedHash', sqlName: 'signed_hash' },
    { property: 'signedSignature', sqlName: 'signed_signature' },
    { property: 'signedAt', sqlName: 'signed_at' },
    { property: 'version', sqlName: 'version' },
    { property: 'createdAt', sqlName: 'created_at' },
    { property: 'updatedAt', sqlName: 'updated_at' },
  ],
  answer_events: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'assessmentId', sqlName: 'assessment_id' },
    { property: 'itemCode', sqlName: 'item_code' },
    { property: 'answerStatus', sqlName: 'answer_status' },
    { property: 'rawValue', sqlName: 'raw_value' },
    { property: 'itemScore', sqlName: 'item_score' },
    { property: 'promptLevel', sqlName: 'prompt_level' },
    { property: 'responseMs', sqlName: 'response_ms' },
    { property: 'isCurrent', sqlName: 'is_current' },
    { property: 'actorId', sqlName: 'actor_id' },
    { property: 'createdAt', sqlName: 'created_at' },
  ],
  assessment_scores: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'assessmentId', sqlName: 'assessment_id' },
    { property: 'scaleCode', sqlName: 'scale_code' },
    { property: 'totalScore', sqlName: 'total_score' },
    { property: 'exactFraction', sqlName: 'exact_fraction' },
    { property: 'subscoresJson', sqlName: 'subscores_json' },
    { property: 'cutoffFlag', sqlName: 'cutoff_flag' },
    { property: 'needsReview', sqlName: 'needs_review' },
    { property: 'engineVersion', sqlName: 'engine_version' },
    { property: 'computedAt', sqlName: 'computed_at' },
  ],
  media_files: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'assessmentId', sqlName: 'assessment_id' },
    { property: 'itemCode', sqlName: 'item_code' },
    { property: 'mediaType', sqlName: 'media_type' },
    { property: 'storageKey', sqlName: 'storage_key' },
    { property: 'fileSize', sqlName: 'file_size' },
    { property: 'sha256', sqlName: 'sha256' },
    { property: 'uploadStatus', sqlName: 'upload_status' },
    { property: 'createdAt', sqlName: 'created_at' },
  ],
  sync_outbox_conflicts: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'recordType', sqlName: 'record_type' },
    { property: 'entityType', sqlName: 'entity_type' },
    { property: 'entityId', sqlName: 'entity_id' },
    { property: 'assessmentId', sqlName: 'assessment_id' },
    { property: 'itemCode', sqlName: 'item_code' },
    { property: 'idempotencyKey', sqlName: 'idempotency_key' },
    { property: 'syncSeq', sqlName: 'sync_seq' },
    { property: 'baseVersion', sqlName: 'base_version' },
    { property: 'localPayloadJson', sqlName: 'local_payload_json' },
    { property: 'serverPayloadJson', sqlName: 'server_payload_json' },
    { property: 'status', sqlName: 'status' },
    { property: 'retryCount', sqlName: 'retry_count' },
    { property: 'resolvedBy', sqlName: 'resolved_by' },
    { property: 'resolvedAt', sqlName: 'resolved_at' },
    { property: 'createdAt', sqlName: 'created_at' },
    { property: 'updatedAt', sqlName: 'updated_at' },
  ],
  audit_logs: [
    { property: 'id', sqlName: 'id' },
    { property: 'hospitalId', sqlName: 'hospital_id' },
    { property: 'actorId', sqlName: 'actor_id' },
    { property: 'deviceId', sqlName: 'device_id' },
    { property: 'actionType', sqlName: 'action_type' },
    { property: 'targetType', sqlName: 'target_type' },
    { property: 'targetId', sqlName: 'target_id' },
    { property: 'diffSummaryJson', sqlName: 'diff_summary_json' },
    { property: 'prevHash', sqlName: 'prev_hash' },
    { property: 'recordHash', sqlName: 'record_hash' },
    { property: 'clientIp', sqlName: 'client_ip' },
    { property: 'createdAt', sqlName: 'created_at' },
  ],
} as const;

export interface SchemaParityDiff {
  table: string;
  issue: string;
}

export interface SchemaParityReport {
  valid: boolean;
  checkedTables: number;
  diffs: SchemaParityDiff[];
}

function indexTablesBySqlName(tables: readonly Table[]): Map<string, Table> {
  const map = new Map<string, Table>();
  for (const tbl of tables) {
    map.set(getTableName(tbl), tbl);
  }
  return map;
}

function extractColumnSpecs(table: Table): CanonicalColumnSpec[] {
  const cols = getTableColumns(table);
  return Object.entries(cols).map(([property, col]) => ({
    property,
    sqlName: col.name,
  }));
}

/**
 * 校验 SQLite 与 PostgreSQL 17 两套独立 Drizzle Schema 与 12 张规范契约表 100% 一致
 */
export function verifyDialectSchemaParity(
  sqliteTables: readonly Table[],
  pgTables: readonly Table[],
): SchemaParityReport {
  const diffs: SchemaParityDiff[] = [];
  const sqliteMap = indexTablesBySqlName(sqliteTables);
  const pgMap = indexTablesBySqlName(pgTables);

  for (const tableName of CANONICAL_TABLE_NAMES) {
    const sqliteTbl = sqliteMap.get(tableName);
    const pgTbl = pgMap.get(tableName);
    if (!sqliteTbl) {
      diffs.push({ table: tableName, issue: 'SQLite schema 缺少规范表' });
    }
    if (!pgTbl) {
      diffs.push({ table: tableName, issue: 'PostgreSQL schema 缺少规范表' });
    }
    if (!sqliteTbl || !pgTbl) {
      continue;
    }

    const expected = CANONICAL_TABLE_COLUMNS[tableName];
    const sqliteCols = extractColumnSpecs(sqliteTbl);
    const pgCols = extractColumnSpecs(pgTbl);

    const expectedSig = expected.map((c) => `${c.property}:${c.sqlName}`);
    const sqliteSig = sqliteCols.map((c) => `${c.property}:${c.sqlName}`);
    const pgSig = pgCols.map((c) => `${c.property}:${c.sqlName}`);

    for (const sig of expectedSig) {
      if (!sqliteSig.includes(sig)) {
        diffs.push({ table: tableName, issue: `SQLite 缺少或列不匹配: ${sig}` });
      }
      if (!pgSig.includes(sig)) {
        diffs.push({ table: tableName, issue: `PostgreSQL 缺少或列不匹配: ${sig}` });
      }
    }
    for (const sig of sqliteSig) {
      if (!expectedSig.includes(sig)) {
        diffs.push({ table: tableName, issue: `SQLite 存在契约外多余列: ${sig}` });
      }
    }
    for (const sig of pgSig) {
      if (!expectedSig.includes(sig)) {
        diffs.push({ table: tableName, issue: `PostgreSQL 存在契约外多余列: ${sig}` });
      }
    }
  }

  for (const name of sqliteMap.keys()) {
    if (!(CANONICAL_TABLE_NAMES as readonly string[]).includes(name)) {
      diffs.push({ table: name, issue: 'SQLite 存在未登记在 12 规范表内的表' });
    }
  }
  for (const name of pgMap.keys()) {
    if (!(CANONICAL_TABLE_NAMES as readonly string[]).includes(name)) {
      diffs.push({ table: name, issue: 'PostgreSQL 存在未登记在 12 规范表内的表' });
    }
  }

  return {
    valid: diffs.length === 0,
    checkedTables: CANONICAL_TABLE_NAMES.length,
    diffs,
  };
}
