#!/usr/bin/env bash
# 知衡 AD 认知评估系统 — 医院内网 15 分钟物理断网一键部署脚本（Linux Server）
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOCKER_DIR="$(cd "${SCRIPT_DIR}/../docker" && pwd)"
ENV_FILE="${DOCKER_DIR}/.env"
IMAGES_TAR="${DOCKER_DIR}/images.tar"
ENABLE_MONITORING="${ENABLE_MONITORING:-false}"

echo "[1/5] 检查 Docker 与配置基线..."
command -v docker >/dev/null 2>&1 || { echo "错误：未检测到 docker，请先离线安装 Docker Engine。" >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "错误：未检测到 docker compose v2 插件。" >&2; exit 1; }

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "错误：未找到 ${ENV_FILE}。请先复制 .env.example 为 .env 并替换全部密钥。" >&2
  exit 1
fi

if grep -q "CHANGE_ME" "${ENV_FILE}"; then
  echo "错误：${ENV_FILE} 仍包含 CHANGE_ME 占位密钥，禁止启动生产服务！" >&2
  exit 1
fi

mkdir -p "${DOCKER_DIR}/certs" "${DOCKER_DIR}/secrets" "${DOCKER_DIR}/client-updates"

if [[ ! -f "${DOCKER_DIR}/certs/hospital.crt" || ! -f "${DOCKER_DIR}/certs/hospital.key" ]]; then
  echo "错误：缺少院内 HTTPS 证书 ${DOCKER_DIR}/certs/hospital.crt 与 hospital.key。" >&2
  echo "请向医院信息科申请内网受信任 CA 签发证书并放置于该目录。" >&2
  exit 1
fi

echo "[2/5] 检查并导入离线容器镜像..."
if [[ -f "${IMAGES_TAR}" ]]; then
  docker load -i "${IMAGES_TAR}"
else
  echo "提示：未发现 ${IMAGES_TAR}，将使用本机已有镜像或当前仓库构建。"
fi

echo "[3/5] 校验 Compose 编排配置..."
cd "${DOCKER_DIR}"
docker compose --env-file "${ENV_FILE}" config -q

echo "[4/5] 启动医院服务端容器栈..."
if [[ "${ENABLE_MONITORING}" == "true" ]]; then
  docker compose --env-file "${ENV_FILE}" --profile monitoring up -d
else
  docker compose --env-file "${ENV_FILE}" up -d
fi

echo "[5/5] 轮询 /api/v1/health 等待 5 大组件全部就绪..."
for i in $(seq 1 30); do
  if docker exec zhiheng-ad-api node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    echo "部署成功！所有核心组件（PostgreSQL 17 / Redis 7 / MinIO / NestJS 11 / Nginx 1.27）健康状态为 UP。"
    docker compose --env-file "${ENV_FILE}" ps
    exit 0
  fi
  sleep 3
done

echo "错误：等待服务健康检查超时，最近日志如下：" >&2
docker compose --env-file "${ENV_FILE}" logs --tail=60 api >&2
exit 1
