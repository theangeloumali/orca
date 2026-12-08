#!/bin/bash
# Runs as orca-ci under the LaunchDaemon, from a root-owned copy. One JIT config -> one job -> wipe -> wait again.
set -euo pipefail

CI_HOME="${ORCA_CI_HOME:-/Users/orca-ci}"
INBOX="$CI_HOME/inbox"
RUNNER_DIR="$CI_HOME/actions-runner"
POLL_SECONDS=5

log() { printf '%s ci-runner-loop: %s\n' "$(date -u +%FT%TZ)" "$*"; }

# Leaves nothing from the job behind: work folder, old diagnostics, scratch space.
cleanup_after_job() {
  local runner_dir="$1" tmp_dir="$2"
  if [ -d "$runner_dir/_work" ]; then
    chmod -R u+w "$runner_dir/_work" 2>/dev/null || true # read-only module caches resist rm
    rm -rf "$runner_dir/_work"
  fi
  if [ -d "$runner_dir/_diag" ]; then
    find "$runner_dir/_diag" -type f -mtime +7 -delete
  fi
  if [ -n "$tmp_dir" ] && [ "$tmp_dir" != "/" ] && [ -d "$tmp_dir" ]; then
    chmod -R u+w "$tmp_dir" 2>/dev/null || true
    find "$tmp_dir" -mindepth 1 -delete
  fi
}

run_one_job() {
  local config
  config="$(cat "$INBOX/jitconfig")"
  rm -f "$INBOX/jitconfig"
  (cd "$RUNNER_DIR" && ./run.sh --jitconfig "$config") || log "runner exited with status $?"
  cleanup_after_job "$RUNNER_DIR" "${TMPDIR:-}"
}

main() {
  log "waiting for a runner config in $INBOX"
  while true; do
    if [ -f "$INBOX/jitconfig" ]; then
      run_one_job
    else
      sleep "$POLL_SECONDS"
    fi
  done
}

# Sourced by the tests; only a direct run starts the loop.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then main; fi
