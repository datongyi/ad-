import fs from 'node:fs';
import path from 'node:path';
import { createPgClient } from '@ad/db/pg';
import { seedDemoCohortToPg } from './pg-seeder.js';

interface PgCliArgs {
  mode: 'pglite' | 'pg';
  dataDir: string;
  databaseUrl?: string;
  patients: number;
  includeGolden: boolean;
  answerEventMode: 'all' | 'showcase';
}

function parseArgs(argv: readonly string[]): PgCliArgs {
  let mode: 'pglite' | 'pg' = process.env['DB_DRIVER'] === 'pg' ? 'pg' : 'pglite';
  let dataDir =
    process.env['PGLITE_DATA_DIR'] ?? path.resolve(process.cwd(), 'out', 'pglite-demo-1k');
  let databaseUrl = process.env['DATABASE_URL'];
  let patients = 1000;
  let includeGolden = true;
  let answerEventMode: 'all' | 'showcase' = 'all';

  for (const arg of argv) {
    if (arg.startsWith('--mode=')) {
      const m = arg.slice('--mode='.length);
      if (m === 'pg' || m === 'pglite') mode = m;
    } else if (arg.startsWith('--data-dir=')) {
      dataDir = arg.slice('--data-dir='.length);
    } else if (arg.startsWith('--database-url=')) {
      databaseUrl = arg.slice('--database-url='.length);
    } else if (arg.startsWith('--patients=')) {
      const n = Number(arg.slice('--patients='.length));
      if (Number.isInteger(n) && n > 0) patients = n;
    } else if (arg === '--no-golden') {
      includeGolden = false;
    } else if (arg === '--answers=showcase') {
      answerEventMode = 'showcase';
    }
  }

  return { mode, dataDir, databaseUrl, patients, includeGolden, answerEventMode };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'pglite' && args.dataDir !== 'memory://') {
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    fs.mkdirSync(path.dirname(args.dataDir), { recursive: true });
  }

  const handle =
    args.mode === 'pg'
      ? await createPgClient({
          mode: 'pg',
          connectionString: args.databaseUrl ?? '',
          runMigrations: true,
        })
      : await createPgClient({
          mode: 'pglite',
          dataDir: args.dataDir,
          runMigrations: true,
        });

  try {
    const report = await seedDemoCohortToPg(handle.db, {
      patientCount: args.patients,
      includeGolden: args.includeGolden,
      answerEventMode: args.answerEventMode,
    });
    console.log(
      JSON.stringify(
        {
          mode: args.mode,
          targetLocation: args.mode === 'pg' ? 'PostgreSQL 17 (DATABASE_URL)' : args.dataDir,
          ...report,
        },
        null,
        2,
      ),
    );
  } finally {
    await handle.close();
  }
}

void main();
