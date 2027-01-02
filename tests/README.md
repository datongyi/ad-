# 跨层测试、Playwright 桌面 E2E 与 k6 性能压测套件

本目录承载知衡 AD 认知评估系统的跨层质量门禁，严格对应 v2.0 总体设计文档第十章五层测试体系：

## 目录结构

- `tests/contract/`：共享契约真源校验（12 规范表名、10 态作答枚举、5 角色 RBAC、3 临床套餐、7 组 IPC 通道）与部署/CI/防火墙安全合规静态验收。
- `tests/integration/`：端云跨包联动测试（`@ad/scale-engine` 26 表端云一致回归、`@ad/crypto` 加解密与多院信封对抗、`@ad/db` SQLCipher+PGlite 双库映射、NestJS 11 `@ad/server` 真实 API/RBAC/同步/冲突/多院合并/审计链集成测试）。
- `tests/e2e/`：基于 Playwright（`_electron.launch()`）+ `@axe-core/playwright` 的 Windows 11 桌面端实机启动、双屏隔离、适老对比度/大字号与键盘/小键盘 E2E 测试。
- `tests/perf/`：基于 `k6` 的 10 万级评估真实查询（常用筛选 p95 < 150ms、复杂聚合 p95 < 300ms）与多诊室并发同步压测脚本。

## 常用运行命令

```bash
# 1. 运行全部跨层契约与集成测试
pnpm exec vitest run --config tests/vitest.config.ts

# 2. 运行 Windows 桌面端 Playwright E2E 与无障碍测试（需先构建 @ad/desktop）
pnpm --filter @ad/desktop build
pnpm exec playwright test --config tests/e2e/playwright.config.ts

# 3. 运行 10 万级查询与并发同步 k6 压测（需启动院内服务端并灌入压测数据）
k6 run -e BASE_URL=http://127.0.0.1:3000 -e USERNAME=rater1 -e PASSWORD=ChangeMe123! tests/perf/k6-100k-benchmark.js
```
