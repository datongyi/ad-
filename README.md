# 知衡 AD 认知评估量表输入系统

面向医院神经内科、记忆门诊和多中心科研协作的 **Windows 11/10 桌面 + 服务端软件**，用全栈 TypeScript 开发，离线也能完整完成建档、答题、手写画板和录音，联网后自动同步合并。

## 一共分几层，代码在哪里

| 层级                          | 包名                                                 | 所在目录                                             | 负责什么                                                                                         |
| ----------------------------- | ---------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **第 1 层：界面层**           | `@ad/desktop`（渲染进程）                            | `apps/desktop/src/renderer/`                         | 医护工作台、26 份量表录入、老人大字独立屏、家属填写页、打印报告                                  |
| **第 2 层：桌面应用层**       | `@ad/desktop`（主进程/预加载）                       | `apps/desktop/src/main/`、`preload/`                 | Windows 窗口与外接副屏控制、安全 IPC 桥、断网局域网网关、离线语音子进程                          |
| **第 3 层：共享规则与加密层** | `@ad/shared-types`、`@ad/scale-engine`、`@ad/crypto` | `packages/shared-types/`、`scale-engine/`、`crypto/` | 统一数据结构、26 份量表（943 字段）计分与跳题引擎、标准加解密和审计哈希链                        |
| **第 4 层：本地与云端数据层** | `@ad/db`                                             | `packages/db/`                                       | 本地加密 SQLite（SQLCipher 4）与服务端 PostgreSQL 17 表结构、迁移和同步映射                      |
| **第 5 层：院内与多中心后端** | `@ad/server`                                         | `apps/server/`                                       | 账号权限、患者隐私加密存储、离线增量同步、查询统计、多医院脱敏合并（支持零 Docker 本机开发模式） |

## 快速运行

环境要求：Node.js 22+（本机已验证 Node 24 与 Electron 35）、pnpm 10+。

```powershell
# 安装依赖
pnpm install

# 编译、类型检查、代码规范检查、单元测试
pnpm build
pnpm typecheck
pnpm lint
pnpm test

# 生成 1,000 例模拟演示数据（加密 SQLite）
pnpm seed:demo

# 启动本机后端（无需 Docker）和 Windows 桌面客户端
pnpm dev:server
pnpm dev:desktop
```

## 开发守则

- 禁止使用 `innerHTML`、`dangerouslySetInnerHTML` 和 `any`，ESLint 会自动拦截。
- 客户端 SQLite 与服务端 PostgreSQL 各自维护独立建表脚本，不混用方言代码。
- 真实患者数据、受控科研数据集（ADNI/NACC 等）、录音和私钥严禁提交到 Git 仓库。
