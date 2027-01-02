export { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
export { CANONICAL_TABLE_NAMES, type CanonicalTableName } from '@ad/shared-types';
export { generateUuidV7, nowIso } from './ids.js';
export {
  CANONICAL_TABLE_COLUMNS,
  verifyDialectSchemaParity,
  type CanonicalColumnSpec,
  type SchemaParityDiff,
  type SchemaParityReport,
} from './parity.js';
export {
  SyncMapper,
  normalizeBoolean,
  normalizeIsoDate,
  normalizeIsoTimestamp,
  normalizeJsonRecord,
  normalizeNullableIsoTimestamp,
  normalizeNullableJsonRecord,
  normalizeNullableNumber,
  normalizeNumber,
  normalizeNumericString,
} from './sync-mapper.js';
