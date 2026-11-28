#!/bin/sh
set -e

node /app/scripts/init-db.mjs
exec node /app/server.js
