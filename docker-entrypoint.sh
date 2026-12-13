#!/bin/sh
set -e

if [ "$(id -u)" = "0" ]; then
  mkdir -p /app/data
  chown -R node:node /app/data 2>/dev/null || true
  if gosu node test -w /app/data && { [ ! -f /app/data/training.db ] || gosu node test -w /app/data/training.db; }; then
    gosu node node /app/scripts/init-db.mjs
    exec gosu node node /app/server.js
  fi
  echo "[PlanSport] Avertissement: /app/data non inscriptible par l'utilisateur node (ACL hôte), démarrage avec l'UID du conteneur." >&2
fi

node /app/scripts/init-db.mjs
exec node /app/server.js
