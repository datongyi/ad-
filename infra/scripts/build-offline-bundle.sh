#!/usr/bin/env bash
# 打包物理断网医院离线部署包（ad-server-offline-vX.Y.Z.tar.gz）
set -euo pipefail

APP_VERSION="${1:-2.0.0}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DIST_DIR="${ROOT_DIR}/dist/offline-bundle"
STAGE_DIR="${DIST_DIR}/ad-server-offline-v${APP_VERSION}"
ARCHIVE_PATH="${DIST_DIR}/ad-server-offline-v${APP_VERSION}.tar.gz"

rm -rf "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/infra/docker" "${STAGE_DIR}/infra/nginx" "${STAGE_DIR}/infra/monitoring" "${STAGE_DIR}/infra/scripts"

echo "[1/4] 构建后端生产镜像 ad-server:${APP_VERSION}..."
docker build -f "${ROOT_DIR}/infra/docker/Dockerfile.server" -t "ad-server:${APP_VERSION}" "${ROOT_DIR}"

echo "[2/4] 拉取固定基线镜像..."
IMAGES=(
  "ad-server:${APP_VERSION}"
  "postgres:17-alpine"
  "redis:7-alpine"
  "minio/minio:RELEASE.2025-02-28T09-55-16Z"
  "nginx:1.27-alpine"
)
for img in "${IMAGES[@]:1}"; do
  docker pull "${img}"
done

echo "[3/4] 导出离线镜像包 images.tar..."
docker save -o "${STAGE_DIR}/infra/docker/images.tar" "${IMAGES[@]}"

echo "[4/4] 打包编排文件、部署脚本与 SHA-256 校验清单..."
cp "${ROOT_DIR}/infra/docker/docker-compose.yml" "${STAGE_DIR}/infra/docker/"
cp "${ROOT_DIR}/infra/docker/.env.example" "${STAGE_DIR}/infra/docker/"
cp "${ROOT_DIR}/infra/nginx/nginx.conf" "${STAGE_DIR}/infra/nginx/"
cp "${ROOT_DIR}/infra/monitoring/"*.yml "${STAGE_DIR}/infra/monitoring/"
cp "${ROOT_DIR}/infra/scripts/deploy.sh" "${ROOT_DIR}/infra/scripts/deploy.ps1" \
   "${ROOT_DIR}/infra/scripts/backup-pg.sh" "${ROOT_DIR}/infra/scripts/restore-drill.sh" \
   "${STAGE_DIR}/infra/scripts/"
cp "${ROOT_DIR}/infra/README.md" "${STAGE_DIR}/infra/"

tar -C "${DIST_DIR}" -czf "${ARCHIVE_PATH}" "ad-server-offline-v${APP_VERSION}"
sha256sum "${ARCHIVE_PATH}" > "${ARCHIVE_PATH}.sha256"
echo "离线部署包已生成：${ARCHIVE_PATH}"
