#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C
die(){ echo "$1" >&2; exit 1; }
db=${PG_BACKUP_DB:?Set PG_BACKUP_DB}
[[ $db =~ ^[A-Za-z0-9_-]{1,40}$ ]] || die "Invalid database name"
case "${1:-}" in
backup)
  cfg=${PG_DUMP_CONFIG:?Set PG_DUMP_CONFIG}
  dir=${PG_BACKUP_DIR:?Set PG_BACKUP_DIR}
  fpr=${PG_RECIPIENT:?Set PG_RECIPIENT}
  [[ $dir == /* && $cfg == /* && -f $cfg && -O $cfg && $(stat -c %a "$cfg") == 600 ]] || die "Use an absolute private config owned by the backup user with mode 600"
  [[ $fpr =~ ^[a-fA-F0-9]{40}$ ]] || die "Use a verified public key fingerprint"
  mkdir -p -- "$dir"
  [[ -O $dir && $(stat -c %a "$dir") == 700 ]] || die "Private directory with mode 700 required"
  exec 9>"$dir/.lock"
  flock -n 9 || die "Backup already running"
  dest="$dir/pg-$db-$(date -u +%Y%m%dT%H%M%SZ).archive.gz.gpg"
  tmp=$(mktemp "$dir/.partial.XXXXXXXX")
  trap 'rm -f -- "$tmp"' EXIT
  mongodump --config="$cfg" --db="$db" --gzip --archive | gpg --batch --trust-model always --encrypt --recipient "$fpr" > "$tmp"
  [[ -s $tmp ]] || die "Empty backup"
  ln "$tmp" "$dest"
  echo "Encrypted archive saved at $dest"
  if [[ -n ${PG_REMOTE:-} ]]; then
    [[ $PG_REMOTE =~ ^[a-zA-Z0-9_-]+:[a-zA-Z0-9/_-]+$ ]] || die "Invalid rclone destination"
    rclone copyto --immutable "$dest" "${PG_REMOTE%/}/${dest##*/}"
    echo "Remote copy complete"
  fi
  ;;
restore-test)
  [[ -f ${2:-} ]] || die "Supply the encrypted archive"
  target="pg_drill_$(date -u +%Y%m%d%H%M%S)_$RANDOM"
  echo "Restore drill on isolated localhost port 27018 in $target"
  gpg --decrypt -- "$2" | mongorestore --host=127.0.0.1 --port=27018 --gzip --archive --stopOnError --nsInclude="$db.*" --nsFrom="$db.*" --nsTo="$target.*"
  mongosh --quiet "mongodb://127.0.0.1:27018/$target?directConnection=true" --eval 'if (!db.getCollectionNames().length) quit(1); print("Collections restored",db.getCollectionNames().length)'
  ;;
*) die "Choose backup or restore-test" ;;
esac
