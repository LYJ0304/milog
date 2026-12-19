#!/usr/bin/env bash
set -euC
umask 077
if [[ -e .env ]]; then echo "기존 .env를 확인하세요." >&2; exit 1; fi
password=$(openssl rand -hex 24)
secret=$(openssl rand -hex 32)
{
  echo "POSTGRES_PASSWORD=$password"
  echo "NEXTAUTH_SECRET=$secret"
  echo "NEXTAUTH_URL=http://localhost:3000"
  if [[ "${1:-}" = local ]]; then
    echo "DATABASE_URL=postgres://milog:$password@127.0.0.1:5432/milog"
  fi
} > .env
