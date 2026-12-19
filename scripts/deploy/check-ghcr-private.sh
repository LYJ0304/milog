#!/usr/bin/env bash
set -euo pipefail

# GHCR denies anonymous pull tokens for both private and unpublished images.
status=$(curl -sS -o /dev/null -w '%{http_code}' --get https://ghcr.io/token \
  --data-urlencode service=ghcr.io \
  --data-urlencode "scope=repository:${IMAGE#ghcr.io/}:pull")
case "$status" in
  401|403) ;;
  *) echo "Expected anonymous pull to be denied (HTTP $status)" >&2; exit 1 ;;
esac
