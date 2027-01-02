# 知衡 AD 认知评估量表输入系统（`zhiheng-ad-platform`）

面向医院神经内科、记忆门诊及多中心科研协作的 **Windows 11/10 企业级桌面 + 服务端软件系统**（全栈 TypeScript 5.8 Monorepo）。

## 五层企业级架构与目录边界

| 架构层级 | 工作区包名 | 目录路径 | 核心职责 |
|---|---|---|---|
| **第 1 层：表现层（UI）** | `@ad/desktop` (renderer) | `apps/desktop/src/renderer/` | Apple 极简风格 Windows 11/10 UI、26 表动态渲染、患者高对比防误触屏、家属并行页 |
| **第 2 层：客户端应用与本地服务** | `@ad/desktop` (main/preload) | `apps/desktop/src/main/` & `preload/` | Electron 35+ 窗口与有线副屏调度、7 组白名单 IPC、断网局域网网关、离线语音独立子进程 |
| **第 3 层：领域业务与共享引擎** | `@ad/shared-types` / `@ad/scale-engine` / `@ad/crypto` | `packages/shared-types/`、`packages/scale-engine/`、`packages/crypto/` | 唯一 10 态作答枚举、5 角色 RBAC 契约、26 表（943 字段）纯 TS 计分引擎、标准工业加密原语 |
| **第 4 层：本地持久与离线同步** | `@ad/db` | `packages/db/` | SQLCipher 4 加密本地 SQLite 与服务端 PostgreSQL 17 独立方言 Schema/迁移 + `SyncMapper` |
| **第 5 层：院内与多中心后端** | `@ad/server` | `apps/server/` | NestJS 11 模块化后端（支持零 Docker 本机 PGlite 开发模式与医院 PG 17 + Redis 7 + MinIO 生产部署） |

## 常用研发命令

```powershell
# 1. 安装依赖（pnpm 10+）
pnpm install

# 2. 全局编译、类型检查、静态安全门禁与单元测试
pnpm build
pnpm typecheck
pnpm lint
pnpm test

# 3. 启动零 Docker 本机开发后端 & Windows Electron 桌面端
pnpm dev:server
pnpm dev:desktop
```

## 合规与工程红线

- 严禁在代码中出现 `innerHTML` / `dangerouslySetInnerHTML` / `any`（已由 `eslint.config.mjs` 强制拦截）。
- 严禁混用 Drizzle `sqlite-core` 与 `pg-core`（已由 `eslint.config.mjs` 目录规则强制隔离）。
- 严禁将受 DUA/伦理管控的真实患者数据、音频文件或明文私钥提交至 Git 仓库。
