#!/bin/bash
# NewsWork Manager Automated MongoDB Backup Script
set -e

BACKUP_DIR="/var/backups/newswork"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_PATH="${BACKUP_DIR}/mongodb_backup_${TIMESTAMP}"
CONTAINER_NAME="newswork-mongodb"
DATABASE_NAME="newswork"
RETENTION_DAYS=14

mkdir -p "${BACKUP_DIR}"

echo "[NewsWork Backup] Starting MongoDB dump for ${DATABASE_NAME} at ${TIMESTAMP}..."
docker exec -t "${CONTAINER_NAME}" mongodump --db "${DATABASE_NAME}" --out "/tmp/backup_${TIMESTAMP}"

docker cp "${CONTAINER_NAME}:/tmp/backup_${TIMESTAMP}/${DATABASE_NAME}" "${BACKUP_PATH}"
docker exec -t "${CONTAINER_NAME}" rm -rf "/tmp/backup_${TIMESTAMP}"

tar -czf "${BACKUP_PATH}.tar.gz" -C "${BACKUP_DIR}" "mongodb_backup_${TIMESTAMP}"
rm -rf "${BACKUP_PATH}"

echo "[NewsWork Backup] Backup archived at ${BACKUP_PATH}.tar.gz"

# Cleanup archives older than retention days
find "${BACKUP_DIR}" -name "*.tar.gz" -mtime +${RETENTION_DAYS} -exec rm -f {} \;
echo "[NewsWork Backup] Rotated archives older than ${RETENTION_DAYS} days."
