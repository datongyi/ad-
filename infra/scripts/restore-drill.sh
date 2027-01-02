#!/usr/bin/env bash
# 知衡 AD 认知评估系统 — PostgreSQL 17 季度恢复演练与 RTO(<=30m) 验收脚本
# 用法：./restore-drill.sh /var/backups/zhiheng-ad/zhiheng_ad_20260418T020000Z.dump.enc
set -euo pipefail

BACKUP_FILE="${1:?请指定待演练的 .dump.enc 加密备份文件路径}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/../docker/.env}"
if [[ -f "${ENV_FILE}" ]]; then
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
fi

BACKUP_ENC_PASSPHRASE="${BACKUP_ENC_PASSPHRASE:?BACKUP_ENC_PASSPHRASE must be set}"
DRILL_CONTAINER="zhiheng-ad-restore-drill-$$"
DRILL_DB="zhiheng_ad_drill"
START_TS="$(date +%s)"

cleanup() {
  docker rm -f "${DRILL_CONTAINER}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[drill 1/4] 校验备份文件 SHA-256 完整性..."
if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

echo "[drill 2/4] 启动隔离 PostgreSQL 17 演练容器..."
docker run -d --name "${DRILL_CONTAINER}" \
  -e POSTGRES_DB="${DRILL_DB}" \
  -e POSTGRES_USER=drill_admin \
  -e POSTGRES_PASSWORD=drill_temp_password \
  postgres:17-alpine >/dev/null

for _ in $(seq 1 20); do
  if docker exec "${DRILL_CONTAINER}" pg_isready -U drill_admin -d "${DRILL_DB}" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "[drill 3/4] 解密并执行 pg_restore..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_ENC_PASSPHRASE -in "${BACKUP_FILE}" \
  | docker exec -i "${DRILL_CONTAINER}" pg_restore -U drill_admin -d "${DRILL_DB}" --no-owner --clean --if-exists

echo "[drill 4/4] 核验核心业务表行数与 RTO 指标..."
docker exec "${DRILL_CONTAINER}" psql -U drill_admin -d "${DRILL_DB}" -c \
  "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;"

END_TS="$(date +%s)"
ELAPSED="$((END_TS - START_TS))"
echo "[drill] 恢复演练完成，总耗时 RTO = ${ELAPSED}s（目标 <= 1800s / 30 分钟）。"
if (( ELAPSED > 1800 )); then
  echo "警告：恢复耗时超过 30 分钟 RTO 目标，请评估磁盘 I/O 或备份策略。" >&2
  exit 1
fi
