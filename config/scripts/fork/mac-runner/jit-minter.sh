#!/bin/bash
# Runs as the admin user (LaunchAgent). Keeps one JIT runner config waiting in the root-made inbox.
# Flags: --once (single pass), --dry-run (print the request body, call nothing; implies --once).
set -euo pipefail

REPO="${ORCA_CI_REPO:-theangeloumali/orca}"
DROP_ROOT="${ORCA_CI_DROP_ROOT:-/usr/local/var/orca-ci}"
INBOX="${ORCA_CI_INBOX:-$DROP_ROOT/inbox}"
CONSUMED="${ORCA_CI_CONSUMED:-$DROP_ROOT/state/consumed}"
CONFIG_NAME_PATTERN='^jitconfig-[0-9]+$'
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

# The loop writes state/consumed as orca-ci, so it is only ever read, matched against a strict name pattern, never used as a path.
consumed_names() {
  if [ -f "$CONSUMED" ] && [ ! -L "$CONSUMED" ]; then cat "$CONSUMED"; fi
}

inbox_names() {
  local path name
  for path in "$INBOX"/jitconfig-*; do
    name="$(basename "$path")"
    if [[ "$name" =~ $CONFIG_NAME_PATTERN ]]; then echo "$name"; fi
  done
}

remove_consumed_configs() {
  local name
  while read -r name; do
    if [[ "$name" =~ $CONFIG_NAME_PATTERN ]]; then rm -f "$INBOX/$name"; fi
  done < <(consumed_names)
}

unconsumed_config_exists() {
  local name consumed
  consumed="$(consumed_names)"
  while read -r name; do
    if [ -n "$name" ] && ! grep -qxF "$name" <<<"$consumed"; then return 0; fi
  done < <(inbox_names)
  return 1
}

mint_due() {
  unconsumed_config_exists && return 1
  listener_running && return 1
  local last
  last="$(cat "$STATE_FILE" 2>/dev/null || echo 0)"
  [ $(($(date +%s) - last)) -ge "$MINT_GRACE_SECONDS" ]
}

# The config is a credential: it goes straight from gh into a private file, never into a variable, log or argv.
# Built in a 0700 dir in the admin home, then moved into the inbox, which orca-ci cannot write: no path it controls is touched.
mint_runner() {
  local now name stage file errfile
  now="$(date +%s)"
  name="$NAME_PREFIX$now"
  mkdir -p "$(dirname "$STATE_FILE")"
  stage="$(mktemp -d "$(dirname "$STATE_FILE")/stage.XXXXXX")"
  file="$stage/jitconfig-$now"
  errfile="$stage/err"
  if ! mint_request_body "$name" | gh api -X POST "repos/$REPO/actions/runners/generate-jitconfig" \
    --input - --jq .encoded_jit_config >"$file" 2>"$errfile" || [ ! -s "$file" ]; then
    log "generate-jitconfig failed: $(head -c 300 "$errfile")"
    rm -rf "$stage"
    return 1
  fi
  if ! chmod 640 "$file" || ! chgrp "$DROP_GROUP" "$file"; then
    log "could not set mode and group on the config"
    rm -rf "$stage"
    return 1
  fi
  # Copy to a hidden name first: the stage dir may be on another volume, and the final rename must be atomic.
  mv "$file" "$INBOX/.incoming-$now"
  mv "$INBOX/.incoming-$now" "$INBOX/jitconfig-$now"
  rm -rf "$stage"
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
  remove_consumed_configs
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
    echo "would write: $INBOX/jitconfig-<epoch> (staged in a private dir, then mv)"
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

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
