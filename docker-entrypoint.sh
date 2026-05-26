#!/bin/sh
set -e

# Seed demo data on first run (when no db.json yet in the mounted volume).
if [ ! -f /app/server/data/db.json ]; then
  echo "[entrypoint] no db.json found — seeding demo data..."
  node /app/server/dist/seed.js
fi

exec node /app/server/dist/index.js
