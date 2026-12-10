#!/bin/bash
set -euo pipefail
STAMP=$(date -u +%Y%m%d-%H%M%S)
mkdir -p /var/backups/abyss

cd /opt/abyss
python scripts/backup.py
mv "backups/abyss-$STAMP.dump" "/var/backups/abyss/abyss-$STAMP.dump"
find /var/backups/abyss -name '*.dump' -mtime +14 -delete
if command -v rclone >/dev/null; then
  rclone copy "/var/backups/abyss/abyss-$STAMP.dump" remote:abyss-backups/
fi
echo "backup $STAMP ok"
