#!/usr/bin/env bash
# 知衡 AD 认知评估系统 — PostgreSQL 17 每日定时 AES-256 加密全量备份脚本
# 建议通过 cron 每日凌晨 02:00 执行：0 2 * * * /opt/zhiheng-ad/infra/scripts/backup-pg.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/../docker/.env}"
if [[ -f "${ENV_FILE}" ]]; then
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
fi

PG_CONTAINER="${PG_CONTAINER:-zhiheng-ad-postgres}"
POSTGRES_DB="${POSTGRES_DB:-zhiheng_ad}"
POSTGRES_USER="${POSTGRES_USER:-ad_admin}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/zhiheng-ad}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
BACKUP_ENC_PASSPHRASE="${BACKUP_ENC_PASSPHRASE:?BACKUP_ENC_PASSPHRASE must be set}"

mkdir -p "${BACKUP_DIR}"
umask 077

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/${POSTGRES_DB}_${STAMP}.dump.enc"
SHA_FILE="${OUT_FILE}.sha256"

echo "[backup] 开始导出并 AES-256-CBC(PBKDF2-200k) 加密备份 -> ${OUT_FILE}"
docker exec "${PG_CONTAINER}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --format=custom --compress=6 \
  | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass env:BACKUP_ENC_PASSPHRASE -out "${OUT_FILE}"

sha256sum "${OUT_FILE}" > "${SHA_FILE}"
echo "[backup] 校验清单已生成：${SHA_FILE}"

if [[ -n "${BACKUP_NAS_DIR:-}" && -d "${BACKUP_NAS_DIR}" ]]; then
  echo "[backup] 同步加密备份至院内异机/NAS：${BACKUP_NAS_DIR}"
  cp -p "${OUT_FILE}" "${SHA_FILE}" "${BACKUP_NAS_DIR}/"
fi

echo "[backup] 清理超过 ${BACKUP_RETENTION_DAYS} 天的过期备份..."
find "${BACKUP_DIR}" -type f \( -name "*.dump.enc" -o -name "*.dump.enc.sha256" \) -mtime "+${BACKUP_RETENTION_DAYS}" -delete
echo "[backup] 备份任务完成。"
