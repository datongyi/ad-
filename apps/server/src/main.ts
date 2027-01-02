import 'reflect-metadata';
import { createServerApp } from './app.factory.js';
import { APP_CONFIG } from './common/constants.js';
import type { AppConfig } from './config/env.schema.js';
import { DatabaseService } from './infrastructure/database/database.service.js';

async function bootstrap(): Promise<void> {
  const app = await createServerApp({ enableSwagger: true });
  const config = app.get<AppConfig>(APP_CONFIG);
  const dbService = app.get(DatabaseService);

  await app.listen(config.port, config.host);
  const baseUrl = `http://${config.host}:${config.port}`;
  const modeLabel =
    config.deployMode === 'hospital'
      ? '医院内网服务模式'
      : config.deployMode === 'center'
        ? '多中心汇总节点模式'
        : '本机零 Docker 开箱演示模式';

  const summary = await dbService.getBootstrapSummary();
  const lines = [
    '',
    '================================================================',
    '  知衡 AD 认知评估系统 · 服务端已启动',
    '================================================================',
    `  运行模式：${modeLabel}`,
    `  数据存储：${config.dbDriver === 'pg' ? 'PostgreSQL 17' : `内置数据库 (${config.pgliteDataDir})`}`,
    `  服务接口：${baseUrl}/api/v1`,
    `  接口文档：${baseUrl}/api/docs`,
    `  家属填写：${baseUrl}/informant  （手机/平板浏览器免装软件直接扫码填写）`,
    `  当前数据：${summary.hospitalCount} 家院区 / ${summary.patientCount} 位患者 / ${summary.assessmentCount} 份评估 / ${summary.openConflictCount} 条待裁决冲突`,
  ];

  if (config.seedDefaultData && config.nodeEnv !== 'production') {
    lines.push(
      '----------------------------------------------------------------',
      '  默认体验账号（可直接登录）：',
      '    评估员：rater01 / Clinician#2026!',
      '    复核医师：reviewer01 / Reviewer#2026!',
      '    科主任：depthead01 / DeptHead#2026!',
      '    研究员：researcher01 / Research#2026!',
      '    管理员：admin01 / SysAdmin#2026!',
      '  一键导入 1,000 例三院纵向演示库：pnpm --filter @ad/server seed:demo-1k',
    );
  }
  lines.push('================================================================', '');

  process.stdout.write(`${lines.join('\n')}\n`);
}

void bootstrap();
