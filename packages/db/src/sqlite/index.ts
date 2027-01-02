export {
  SQLITE_CANONICAL_TABLES,
  answerEvents,
  assessmentScores,
  assessments,
  auditLogs,
  hospitals,
  mediaFiles,
  patientPii,
  patients,
  scaleVersions,
  sqliteSchema,
  syncOutboxConflicts,
  users,
  visits,
  type SqliteSchema,
} from './schema.js';
export {
  SQLITE_MIGRATIONS,
  applySqliteMigrations,
  type SqliteMigrationRecord,
} from './migrations.js';
export {
  SqlcipherAuthError,
  openEncryptedSqlite,
  type OpenEncryptedSqliteOptions,
  type SqlcipherDrizzleDb,
  type SqliteDatabaseHandle,
} from './client.js';
