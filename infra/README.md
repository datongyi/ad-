# 医院私有化部署与运维手册（15 分钟物理断网上线）

本目录包含知衡 AD 认知评估系统的生产容器编排、Nginx TLS 1.3 反向代理、Prometheus 告警规则、PostgreSQL 17 加密备份与季度恢复演练脚本，以及 Windows 11/10 客户端安装期防火墙安全配置脚本。

## 一、物理断网 15 分钟上线流程

1. **生成离线部署包**（在有网构建机执行）：
   ```bash
   ./infra/scripts/build-offline-bundle.sh 2.0.0
   ```
   产出单一归档 `dist/offline-bundle/ad-server-offline-v2.0.0.tar.gz` 及 `.sha256` 校验文件（含 `ad-server`、`postgres:17-alpine`、`redis:7-alpine`、`minio`、`nginx:1.27-alpine` 5 个离线镜像）。
2. **拷贝并解压至院内服务器**：
   ```bash
   sha256sum -c ad-server-offline-v2.0.0.tar.gz.sha256
   tar -xzf ad-server-offline-v2.0.0.tar.gz
   cd ad-server-offline-v2.0.0
   ```
3. **准备环境变量与院内 CA 证书**：
   - 复制 `infra/docker/.env.example` 为 `infra/docker/.env`，替换全部 `CHANGE_ME` 密钥（建议 `openssl rand -hex 32`），按节点角色设置 `DEPLOY_MODE=hospital`（单院）或 `DEPLOY_MODE=center`（多中心汇总）。
   - 将医院内网 CA 签发的 `hospital.crt` 与 `hospital.key` 放入 `infra/docker/certs/`；将本院 Ed25519 私钥与中心 RSA 公钥放入 `infra/docker/secrets/`（权限 `0600`）。
4. **一键导入镜像并启动**：
   - Linux：`./infra/scripts/deploy.sh`（如需同时启用 Prometheus + Grafana，执行 `ENABLE_MONITORING=true ./infra/scripts/deploy.sh`）
   - Windows Server：`.\infra\scripts\deploy.ps1`
5. **核验上线状态**：访问 `https://<院内域名>/api/v1/health`，确认 `database`、`cache`、`storage` 均为 `up`。

## 二、Windows 11/10 客户端静默分发、内网升级与回滚

- **静默批量装机（信息科 AD 域控/组策略）**：
  ```powershell
  msiexec /i ZhiHeng-AD-Assess-Setup-2.0.0.msi /qn INSTALLDIR="C:\Program Files\ZhiHeng AD Assess"
  ```
- **终端兼容性与防误报基线**：
  - 全桌面端仅保留 `better-sqlite3-multiple-ciphers` 唯一 N-API 原生插件（`asarUnpack` 解包）；离线中文语音拆为 `extraResources/asr-bin/` 下的 `sherpa-onnx` 独立本地子进程（`127.0.0.1` 随机端口 + 一次性令牌）。
  - 安装包内嵌离线 `vc_redist.x64.exe`（静默参数 `/install /quiet /norestart`）防止医院干净系统缺 `VCRUNTIME140.dll`。
  - 管理员安装期按需调用 `infra/windows/configure-firewall.ps1`，仅对 `Domain/Private` 网段放行本地双屏兜底端口（**严禁放行 Public**）。
  - 建议信息科将 `%ProgramFiles%\ZhiHeng AD Assess\` 与 `%ProgramFiles%\ZhiHeng AD Assess\resources\asr-bin\` 加入院内杀软白名单。
- **内网差量升级与一键回滚**：
  - 将 `latest.yml`、`*.exe`、`*.blockmap` 上传至 `infra/docker/client-updates/`，客户端 `electron-updater` 自动校验 SHA-512 静默差量下载，下次重启生效。
  - 若需回滚，将 `latest.yml` 恢复指向上一稳定版本安装包即可安全降级（Drizzle 迁移遵守“先扩后缩”原则）。

## 三、PostgreSQL 17 定时加密备份与季度恢复演练

- **每日自动加密全备**：`./infra/scripts/backup-pg.sh`（AES-256-CBC + PBKDF2 200,000 次迭代 + SHA-256 校验，自动清理 30 天前备份并支持异机 NAS 同步；配合容器内置 WAL 归档支持 PITR，目标 **RPO ≤ 15 分钟**）。
- **季度恢复演练**：`./infra/scripts/restore-drill.sh <备份路径>.dump.enc`，自动启动隔离 PG 17 容器验证解密、还原、表清单与恢复耗时（目标 **RTO ≤ 30 分钟**）。
