#!/bin/bash
# Runs as the admin user (LaunchAgent). Keeps one JIT runner config waiting in orca-ci's write-only inbox.
# Flags: --once (single pass), --dry-run (print the request body, call nothing; implies --once).
set -euo pipefail

REPO="${ORCA_CI_REPO:-theangeloumali/orca}"
INBOX="${ORCA_CI_INBOX:-/Users/orca-ci/inbox}"
RUNNER_USER="${ORCA_CI_USER:-orca-ci}"
DROP_GROUP="${ORCA_CI_DROP_GROUP:-orca-ci-drop}"
STATE_FILE="${ORCA_JIT_STATE:-$HOME/.local/state/orca-ci/last-mint}"
NAME_PREFIX="m5-orca-ci-"
POLL_SECONDS=20
MINT_GRACE_SECONDS=90 # the listener needs a moment to start after the loop consumes a config
STALE_RUNNER_SECONDS=3600
MAX_BACKOFF_SECONDS=300

log() { printf '%s jit-minter: %s\n' "$(date -u +%FT%TZ)" "$*"; }

# Default labels are not documented as automatic for JIT runners, so they are listed explicitly.
mint_request_body() {
  jq -n --arg name "$1" \
    '{name: $name, runner_group_id: 1, labels: ["self-hosted", "macOS", "ARM64", "orca-fork-mac"], work_folder: "_work"}'
}

listener_running() { pgrep -u "$RUNNER_USER" -f Runner.Listener >/dev/null 2>&1; }

mint_due() {
  [ -e "$INBOX/jitconfig" ] && return 1
  listener_running && return 1
  local last
  last="$(cat "$STATE_FILE" 2>/dev/null || echo 0)"
  [ $(($(date +%s) - last)) -ge "$MINT_GRACE_SECONDS" ]
}

# The config is a credential: it goes straight from gh into a file, never into a variable, log or argv.
mint_runner() {
  local now name tmp errfile
  now="$(date +%s)"
  name="$NAME_PREFIX$now"
  tmp="$(mktemp "$INBOX/.jitconfig.XXXXXX")"
  errfile="$(mktemp)"
  if ! mint_request_body "$name" | gh api -X POST "repos/$REPO/actions/runners/generate-jitconfig" \
    --input - --jq .encoded_jit_config >"$tmp" 2>"$errfile" || [ ! -s "$tmp" ]; then
    log "generate-jitconfig failed: $(head -c 300 "$errfile")"
    rm -f "$tmp" "$errfile"
    return 1
  fi
  rm -f "$errfile"
  chmod 640 "$tmp" # the drop group (orca-ci) reads it; new files normally inherit the inbox group
  chgrp "$DROP_GROUP" "$tmp" 2>/dev/null || true
  mv "$tmp" "$INBOX/jitconfig"
  mkdir -p "$(dirname "$STATE_FILE")"
  echo "$now" >"$STATE_FILE"
  log "minted $name"
}

# JIT runners that never connected stay registered as offline; drop them after an hour.
prune_stale_runners() {
  local now id name epoch
  now="$(date +%s)"
  while read -r id name; do
    epoch="${name#"$NAME_PREFIX"}"
    [[ "$epoch" =~ ^[0-9]+$ ]] || continue
    if [ $((now - epoch)) -gt "$STALE_RUNNER_SECONDS" ]; then
      gh api -X DELETE "repos/$REPO/actions/runners/$id" >/dev/null
      log "removed stale runner $name"
    fi
  done < <(gh api --paginate "repos/$REPO/actions/runners" --jq \
    '.runners[] | select(.status == "offline") | select(.name | startswith("'"$NAME_PREFIX"'")) | "\(.id) \(.name)"')
}

tick() {
  prune_stale_runners
  if mint_due; then mint_runner; fi
}

main() {
  local once=false dry_run=false arg failures=0 delay
  for arg in "$@"; do
    case "$arg" in
      --once) once=true ;;
      --dry-run) dry_run=true ;;
      *) echo "usage: jit-minter.sh [--once] [--dry-run]" >&2; return 2 ;;
    esac
  done
  if [ "$dry_run" = true ]; then
    echo "POST repos/$REPO/actions/runners/generate-jitconfig"
    mint_request_body "$NAME_PREFIX$(date +%s)"
    echo "would write: $INBOX/jitconfig (via a temp file and mv)"
    return 0
  fi
  if ! command -v gh >/dev/null || ! command -v jq >/dev/null; then echo "gh and jq are required" >&2; return 1; fi
  while true; do
    if tick; then failures=0; else failures=$((failures + 1)); fi
    if [ "$once" = true ]; then return $((failures > 0)); fi
    delay=$((POLL_SECONDS * (1 << (failures > 4 ? 4 : failures))))
    [ "$delay" -le "$MAX_BACKOFF_SECONDS" ] || delay=$MAX_BACKOFF_SECONDS
    sleep "$delay"
  done
}

main "$@"
