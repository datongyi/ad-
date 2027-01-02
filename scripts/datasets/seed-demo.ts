import fs from 'node:fs';
import path from 'node:path';
import { dekToSqlCipherHexKey, generateSqlCipherDek } from '@ad/crypto';
import { createPgClient } from '@ad/db/pg';
import { openEncryptedSqlite } from '@ad/db/sqlite';
import { seedDemoCohortToPg, seedDemoCohortToSqlite } from './pg-seeder.js';

interface CliOptions {
  target: 'sqlite' | 'pglite' | 'both';
  patients: number;
  outDir: string;
  includeGolden: boolean;
  answerEventMode: 'all' | 'showcase';
}

function parseArgs(argv: readonly string[]): CliOptions {
  let target: 'sqlite' | 'pglite' | 'both' = 'sqlite';
  let patients = 1000;
  let outDir = path.resolve(process.cwd(), 'out', 'demo-seed');
  let includeGolden = true;
  let answerEventMode: 'all' | 'showcase' = 'all';

  for (const arg of argv) {
    if (arg.startsWith('--target=')) {
      const t = arg.slice('--target='.length);
      if (t === 'sqlite' || t === 'pglite' || t === 'both') target = t;
    } else if (arg.startsWith('--patients=')) {
      const parsed = Number(arg.slice('--patients='.length));
      if (Number.isInteger(parsed) && parsed > 0) patients = parsed;
    } else if (arg.startsWith('--out-dir=')) {
      outDir = path.resolve(process.cwd(), arg.slice('--out-dir='.length));
    } else if (arg === '--no-golden') {
      includeGolden = false;
    } else if (arg === '--answers=showcase') {
      answerEventMode = 'showcase';
    }
  }

  return { target, patients, outDir, includeGolden, answerEventMode };
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  fs.mkdirSync(opts.outDir, { recursive: true });

  const reports: Record<string, unknown> = {
    patientsRequested: opts.patients,
    includeGolden: opts.includeGolden,
    scoredBy: '@ad/scale-engine',
  };

  if (opts.target === 'sqlite' || opts.target === 'both') {
    const dbPath = path.join(opts.outDir, 'demo-clinic.sqlcipher.db');
    for (const candidate of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      if (fs.existsSync(candidate)) {
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        fs.unlinkSync(candidate);
      }
    }
    const keyHex = dekToSqlCipherHexKey(generateSqlCipherDek());
    const handle = openEncryptedSqlite({ filePath: dbPath, encryptionKeyHex: keyHex });
    try {
      const sqliteReport = await seedDemoCohortToSqlite(handle, {
        patientCount: opts.patients,
        includeGolden: opts.includeGolden,
        answerEventMode: opts.answerEventMode,
      });
      reports['sqlite'] = {
        dbFile: dbPath,
        cipher: 'SQLCipher 4 (AES-256-CBC + HMAC-SHA512)',
        ...sqliteReport,
      };
    } finally {
      handle.close();
    }
  }

  if (opts.target === 'pglite' || opts.target === 'both') {
    const pgliteDir = path.join(opts.outDir, 'pglite-demo');
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (fs.existsSync(pgliteDir)) {
      fs.rmSync(pgliteDir, { recursive: true, force: true });
    }
    const pgHandle = await createPgClient({
      mode: 'pglite',
      dataDir: pgliteDir,
      runMigrations: true,
    });
    try {
      const pgReport = await seedDemoCohortToPg(pgHandle.db, {
        patientCount: opts.patients,
        includeGolden: opts.includeGolden,
        answerEventMode: opts.answerEventMode,
      });
      reports['pglite'] = {
        dataDir: pgliteDir,
        engine: 'PostgreSQL 17.5 (PGlite)',
        ...pgReport,
      };
    } finally {
      await pgHandle.close();
    }
  }

  const summaryPath = path.join(opts.outDir, 'seed-summary.json');
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  fs.writeFileSync(summaryPath, JSON.stringify(reports, null, 2), 'utf8');
  console.log(JSON.stringify(reports, null, 2));
}

void main();
