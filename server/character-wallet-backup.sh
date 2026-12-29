#!/bin/bash
set -euo pipefail
DB="/var/lib/character-wallet/wallet.db"
DIR="/root/backups/character-wallet"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$DIR"
if [ -f "$DB" ]; then
  sqlite3 "$DB" ".backup '$DIR/wallet-$STAMP.db'"
  chmod 600 "$DIR/wallet-$STAMP.db"
  find "$DIR" -type f -name 'wallet-*.db' -mtime +14 -delete
  echo "backup: $DIR/wallet-$STAMP.db"
fi
