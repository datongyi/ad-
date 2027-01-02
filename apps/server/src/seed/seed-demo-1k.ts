import 'reflect-metadata';
import { loadAppConfig } from '../config/env.schema.js';
import { DatabaseService } from '../infrastructure/database/database.service.js';
import { seedMultiHospitalDemoCohort } from './demo-seeder.js';

async function main(): Promise<void> {
  const patientCountArg = process.argv.find((arg) => arg.startsWith('--patients='));
  const patientCount = patientCountArg
    ? Math.max(10, Number.parseInt(patientCountArg.split('=')[1] ?? '1000', 10) || 1000)
    : 1000;

  const baseConfig = loadAppConfig({
    ...process.env,
    // 独立灌库默认落盘到本地 .local-pglite 目录（若已配置 DB_DRIVER=pg 则直连医院 PostgreSQL 17）
    PGLITE_DATA_DIR: process.env['PGLITE_DATA_DIR'] ?? './.local-pglite',
    SEED_DEFAULT_DATA: 'true',
  });

  const dbService = new DatabaseService({
    ...baseConfig,
    // 避免 onModuleInit 先灌 24 例精简库，直接由下方灌入完整 1,000 例
    nodeEnv: 'test',
  });

  process.stdout.write(
    `\n[知衡演示库初始化] 正在向 ${baseConfig.dbDriver === 'pg' ? 'PostgreSQL 17' : `本地 PGlite (${baseConfig.pgliteDataDir})`} 灌入 ${patientCount} 例三院纵向脱敏演示数据...\n`,
  );

  await dbService.onModuleInit();
  try {
    const summary = await seedMultiHospitalDemoCohort(dbService, baseConfig, {
      patientCount,
      includeDetailedAnswersLimit: 60,
    });
    process.stdout.write(
      [
        `[完成] 灌库成功（耗时 ${(summary.elapsedMs / 1000).toFixed(2)} 秒）：`,
        `  - 合作院区：${summary.hospitalCount} 家（含跨院同病案号隔离与多院统计）`,
        `  - 脱敏患者：${summary.patientCount} 名（隐私字段均已 AES-256-GCM 加密）`,
        `  - 纵向访视：${summary.visitCount} 次（0 / 6 / 12 / 24 月随访曲线）`,
        `  - 量表评估：${summary.assessmentCount} 份（100% 经 @ad/scale-engine 正向算分，零非法分值）`,
        `  - 演示重点：含 ${summary.openConflictCount} 条待裁决并发冲突、${summary.amb01ReviewCount} 例 CDR 规则冲突挂起、ADAS 5/3 精确分与 ECog 防除零样例`,
        `  - 启动查看：设置 PGLITE_DATA_DIR=${baseConfig.pgliteDataDir} 后运行 pnpm dev:server\n`,
      ].join('\n'),
    );
  } finally {
    await dbService.onApplicationShutdown();
  }
}

void main();
