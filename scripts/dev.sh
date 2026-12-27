#!/usr/bin/env bash
set -euo pipefail

docker compose up --detach --wait postgres
address=$(docker compose port postgres 5432)
export DATABASE_URL="postgresql://postgres:localpassword@$address/myapp"
bun run db:migrate
exec bun --env-file=packages/backend/.env scripts/dev.ts
