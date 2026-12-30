# 知衡 · AD 认知评估离线工作台

> 可追溯的 AD 认知评估离线工作台，同时为全班多组协作提供开放数据标准。课程版本使用模拟数据，目标是把原始作答、规则版本、分值依据、修订和跨组交换放在同一条可审查链路中。

## 老师 3 分钟快速验收

在仓库根目录运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

浏览器打开工作台首页，点击 **“3 分钟快速验收”**，依次体验医患双屏、分值溯源、断网容灾、冲突裁决、共享数据导入导出和打印临床报告。路线使用模拟患者与模拟证据；断网场景需按页面提示在浏览器开发者工具中切换 Offline。也可跳过浏览器自动打开：`.\scripts\start.ps1 -NoBrowser`。

**分角色验收**可在仓库根目录运行 `python -B apps/ad-assessment-workbench/server.py --port 8766`。从本机终端获取本次启动的临时登录码，用 `clinician-A` 提交、退出后换 `reviewer-A` 签核，再换 `researcher` 查看统计。快速启动脚本显式启用 `--demo`，自动登录仅限该演示服务。两种模式默认分库。详见[会话、权限与审计](docs/database/03_接口契约清单.md)和[统一结果、重建及验收](docs/database/01-数据库与架构总览.md)。

## 工程证据

- 六份原件共 90 个 PDF 物理页，页码、题号、素材摘要和计分规则可回溯到审计稿及逐页来源材料。
- 课程性能实测：10 万份模拟检索投影、10 个并发客户；七类院内查询 p95 为 **11.848–27.158 ms**，零请求错误。整体报告还列有首次并发请求、混合读取、即时跨院统计和写入，详见[实测报告](apps/ad-assessment-workbench/基准结果/实测.md)。机器为本机 Windows/SQLite/回环网络，不能外推到正式院区网络或 PostgreSQL。架构门槛为 p95 ≤200 ms。
- 功能与风险记录见[验收记录](apps/ad-assessment-workbench/验收记录.md)；本地全量校验入口为 `powershell -ExecutionPolicy Bypass -File .\scripts\verify_all.ps1`，可选加 `-IncludeBrowser` 执行浏览器验收。

## 共享数据集接入

`datasets/golden/` 已包含 G01–G10 共 10 个合成黄金病例，提供 JSON、NDJSON、CSV、预期临床结果及 SHA-256 清单。`scripts/validate_datasets.py` 校验 Schema、外键、状态枚举、病例覆盖、CSV 一致性和文件摘要；`apps/ad-assessment-workbench/shared_dataset_tests.py` 验证工作台导入/导出、隐私字段拦截透明化、跨组质量体检、黄金集在线载入、幂等和接口互通。两者均已纳入强制 CI 和一键验收。工作台前端除内置 4 类核心定制量表（SCD、MoCA-B、CDR、ADAS）外，还通过离线缓存的 `assets/v1_catalog.json` 支持统一结果库 v1.0.0 全部 **26 份表、943 个字段**的动态施测、CDR/ADAS 完整原表扩展题项与浏览器原生语音辅助转写（人工核对）。共享与审计 API 包括 `/api/shared-dataset/import`、`/api/shared-dataset/export`、`/api/shared-dataset/imports`、`/api/shared-dataset/summary`、`/api/shared-dataset/golden`、`/api/unified-results/export`、`/api/unified-results/verify`、`/api/return-for-correction`、`/api/access-audit`、`/api/audit`、`/api/reports/assessment` 与 `/api/sandbox/seed`。数据格式及导入边界见[共享数据集与跨组协作指南](docs/collaboration/共享数据集与跨组协作指南.md)。

## 导航

| 入口 | 内容 |
|---|---|
| [工作台](apps/ad-assessment-workbench/README.md) | 启动、操作路线、存储说明 |
| [数据库与架构总览](docs/database/01-数据库与架构总览.md) | 17 张表结构、Mermaid ER 图、状态机、可执行 SQL（`docs/database/sql/`）与接口契约 |
| [量表字段总表](scales/field-dictionary.csv) | 四类量表全部 225 个已实现字段、原卷页码、条件门控、计分角色与疑点映射 |
| [需求与架构审计](docs/requirements/00_量表审计与产品架构.md) | 来源范围、系统边界和逐页证据入口 |
| [数据字典](docs/requirements/数据字典.md) | 核心实体、状态和字段语义 |
| [歧义签核表](docs/requirements/歧义签核表.csv) | 原件页码、保守策略与签核状态 |
| [需求变更记录](docs/requirements/需求变更记录.md) | 变更背景、影响和回归证据 |
| [验收基准](docs/requirements/验收基准.md) | 功能、离线、交换与性能验收 |
| [共享协作指南](docs/collaboration/共享数据集与跨组协作指南.md) | Golden 数据、互操作和 PR 规则 |
| [贡献指南](CONTRIBUTING.md) | 开发、验收及隐私要求 |

## 课程模拟边界与临床签核

当前工作台是本机课程模拟，不用于诊断、治疗决策或真实患者服务。自动化测试不能替代目标设备验收。真实 USB 键盘、触屏、麦克风、生产身份认证、院方密钥保护和正式部署尚未全部验收。CDR Global、ADAS 未明确计分边界、部分阈值/题键/教育层别和原件文本等仍需指定临床负责人签核；状态见[歧义签核表](docs/requirements/歧义签核表.csv)。未签核规则不得描述为已获临床认可。
