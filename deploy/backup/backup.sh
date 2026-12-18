#!/bin/sh
# Daily compressed pg_dump into /backups, keeping BACKUP_KEEP_DAYS days.
set -eu
while true; do
  file="/backups/papertrack-$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
  if pg_dump --no-owner | gzip > "$file.tmp"; then
    mv "$file.tmp" "$file"
    echo "backup written: $file"
  else
    rm -f "$file.tmp"
    echo "backup FAILED" >&2
  fi
  find /backups -name 'papertrack-*.sql.gz' -mtime "+${BACKUP_KEEP_DAYS:-14}" -delete
  sleep 86400
done
