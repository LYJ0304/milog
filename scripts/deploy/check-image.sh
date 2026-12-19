#!/usr/bin/env bash
set -euo pipefail

[[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "${APP_IMAGE:?}") == linux/arm64 ]]
smoke_project="milog-smoke-$(openssl rand -hex 8)"
export APP_PORT=38173 NEXTAUTH_URL=http://localhost:38173
export DATABASE_URL=""

smoke_compose() {
  docker compose -p "$smoke_project" --env-file /dev/null -f infra/docker/compose.prod.yaml "$@"
}

export POSTGRES_PASSWORD NEXTAUTH_SECRET
POSTGRES_PASSWORD=$(openssl rand -hex 24)
NEXTAUTH_SECRET=$(openssl rand -hex 32)
trap 'smoke_compose down -v' EXIT
smoke_compose up -d --no-build
curl -fsSL --retry 15 --retry-all-errors --retry-delay 2 --max-time 5 \
  -o /dev/null "$NEXTAUTH_URL/"
