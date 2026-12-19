#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
# Keep the root .env, Compose project name and pgdata volume across file moves.
case ${1:-} in
  local) files=(-f infra/docker/compose.yaml) ;;
  dev) files=(-f infra/docker/compose.yaml -f infra/docker/compose.dev.yaml) ;;
  prod) files=(-f infra/docker/compose.prod.yaml) ;;
  *) echo "Usage: $0 {local|dev|prod} <compose arguments>" >&2; exit 2 ;;
esac
shift
exec docker compose --project-directory . "${files[@]}" "$@"
