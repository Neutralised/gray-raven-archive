#!/usr/bin/env bash
# Activate an already prepared, trusted release with a backward-compatible database.
set -euo pipefail
base=/opt/gray-blog
[[ $# == 1 && $1 =~ ^[0-9a-f]{12}$ ]] || { echo 'Expected a 12-character release ID' >&2; exit 2; }
exec 9>/run/gray-blog-release.lock
flock -n 9 || { echo 'Another deployment is running' >&2; exit 1; }
next=$base/releases/$1
previous=$(readlink -e "$base/current")
[[ $previous =~ ^/opt/gray-blog/releases/[0-9a-f]{12}$ && $(realpath -e "$next") == "$next" ]]
[[ -f $next/tools/site-probe.cjs && -f $next/server/community-site.cjs ]]
probe() {
  node --env-file=/etc/gray-blog/site.env "$base/current/tools/site-probe.cjs" "$1"
}
ready() {
  for attempt in {1..10}; do
    sleep 1
    if systemctl is-active --quiet gray-blog.service && probe health; then return 0; fi
  done
  return 1
}
switch_to() {
  ln -s "$1" "$base/.next-$$" && mv -Tf "$base/.next-$$" "$base/current"
}
if [[ $previous == "$next" ]]; then probe release; exit 0; fi
# A missing database must never be replaced with an empty one by a release.
test -s /var/lib/gray-blog/community-site/community.sqlite
systemctl start gray-blog-backup.service
GRAY_BACKUPS=/var/backups/gray-blog node "$previous/tools/rotate-backups.cjs" status
node --env-file=/etc/gray-blog/site.env "$next/tools/deploy-community.cjs" check
printf 'Switching from %s to %s\n' "$previous" "$next"
switch_to "$next"
if systemctl restart gray-blog.service && ready && probe release; then
  echo 'Release verified'
else
  echo 'Release failed validation. Restoring the previous code.' >&2
  switch_to "$previous"
  systemctl restart gray-blog.service
  ready
  exit 1
fi
