#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
scratch=$(mktemp -d)
project="megaphone-smoke-${scratch##*.}"
project=${project,,}
override="$scratch/compose.yml"

# Use ephemeral loopback ports and project-specific build tags.
cat > "$override" <<'YAML'
services:
  megaphone:
    ports: !override []
  chat:
    image: ${COMPOSE_PROJECT_NAME}-chat
    ports: !override []
  frontend:
    image: ${COMPOSE_PROJECT_NAME}-frontend
    ports: !override ["127.0.0.1::80"]
YAML

compose=(docker compose --project-name "$project" -f "$root/docker/docker-compose.yml" -f "$override")

cleanup() {
  local result=$?
  trap - EXIT
  if (( result != 0 )); then
    "${compose[@]}" logs --tail 50 >&2 || true
  fi
  "${compose[@]}" down --volumes --rmi local || true
  # Compose keeps explicitly tagged images even with --rmi local.
  docker image rm "$project-chat" "$project-frontend" >/dev/null 2>&1 || true
  rm -r -- "$scratch"
  exit "$result"
}
trap cleanup EXIT

"${compose[@]}" up --build --wait --wait-timeout 60
endpoint=$("${compose[@]}" port frontend 80)
MEGAPHONE_DEMO_URL="http://$endpoint" node --test "$root/react-vite-demo/scripts/streaming-smoke.mjs"
