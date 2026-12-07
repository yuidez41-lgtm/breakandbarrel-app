#!/bin/sh
# Daily copy of the shop's data, kept 30 days. Add to the droplet's crontab:
#   15 4 * * * sh /opt/breakandbarrel/scripts/backup.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p backups && chmod 700 backups
docker compose exec -T app tar -C /data -cz . > "backups/data-$(date +%F).tar.gz"
find backups -name 'data-*.tar.gz' -mtime +30 -delete
