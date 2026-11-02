#!/usr/bin/env bash
# Sourced by disposable DB runners. The image's initialization server accepts Unix
# sockets before shutting down; only the final server listens on TCP.
wait_for_test_postgres() {
  local test_container="$1"
  local docker_command="${2:-docker}"
  for attempt in {1..30}; do
    if "$docker_command" exec "$test_container" pg_isready -h 127.0.0.1 -p 5432 -U postgres >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "PostgreSQL did not become ready over TCP in disposable container $test_container" >&2
  "$docker_command" logs "$test_container" >&2 || true
  return 1
}
