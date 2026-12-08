#!/bin/bash
# Runs as the admin user (LaunchAgent). Keeps one JIT runner config waiting in the root-made inbox.
# Flags: --once (single pass), --dry-run (print the request body, call nothing; implies --once).
set -euo pipefail

REPO="${ORCA_CI_REPO:-theangeloumali/orca}"
DROP_ROOT="${ORCA_CI_DROP_ROOT:-/usr/local/var/orca-ci}"
INBOX="${ORCA_CI_INBOX:-$DROP_ROOT/inbox}"
CONFIG_STALE_SECONDS=120
CONFIG_NAME_PATTERN='^jitconfig-[0-9]+$'
RUNNER_USER="${ORCA_CI_USER:-orca-ci}"
STATE_FILE="${ORCA_JIT_STATE:-$HOME/.local/state/orca-ci/last-mint}"
NAME_PREFIX="m5-orca-ci-"
POLL_SECONDS=20
MINT_GRACE_SECONDS=90 # the listener needs a moment to start after the loop consumes a config
STALE_RUNNER_SECONDS=3600
MAX_BACKOFF_SECONDS=300

log() { printf '%s jit-minter: %s\n' "$(date -u +%FT%TZ)" "$*"; }

# Only the custom label is requested first; the API's default labels (self-hosted, OS, arch) are checked in the response.
LABELS_MINIMAL='["orca-fork-mac"]'
LABELS_FULL='["self-hosted", "macOS", "ARM64", "orca-fork-mac"]'

mint_request_body() {
  jq -n --arg name "$1" --argjson labels "${2:-$LABELS_MINIMAL}" \
    '{name: $name, runner_group_id: 1, labels: $labels, work_folder: "_work"}'
}

request_jitconfig() { # request_jitconfig <name> <labels json> <response file>
  mint_request_body "$1" "$2" | gh api -X POST "repos/$REPO/actions/runners/generate-jitconfig" --input - >"$3" 2>"$3.err" \
    && [ -s "$3" ]
}

listener_running() { pgrep -u "$RUNNER_USER" -f Runner.Listener >/dev/null 2>&1; }

inbox_names() {
  local path name
  for path in "$INBOX"/jitconfig-*; do
    name="$(basename "$path")"
    if [[ "$name" =~ $CONFIG_NAME_PATTERN ]]; then echo "$name"; fi
  done
}

# Nothing orca-ci can write is read here: a running listener means the config was used; an old config means the loop never took it.
expire_inbox_configs() {
  local name now mtime
  now="$(date +%s)"
  while read -r name; do
    if listener_running; then
      rm -f "$INBOX/$name"
    else
      mtime="$(stat -f %m "$INBOX/$name" 2>/dev/null || echo "$now")"
      if [ $((now - mtime)) -gt "$CONFIG_STALE_SECONDS" ]; then rm -f "$INBOX/$name"; fi
    fi
  done < <(inbox_names)
}

mint_due() {
  listener_running && return 1
  [ -z "$(inbox_names)" ] || return 1
  local last
  last="$(cat "$STATE_FILE" 2>/dev/null || echo 0)"
  [ $(($(date +%s) - last)) -ge "$MINT_GRACE_SECONDS" ]
}

# The config is a credential: it stays in a private file, never in a variable, log or argv.
# Built in a 0700 dir in the admin home, then moved into the inbox, which orca-ci cannot reach at all.
mint_runner() {
  local now name stage file response
  now="$(date +%s)"
  name="$NAME_PREFIX$now"
  mkdir -p "$(dirname "$STATE_FILE")"
  stage="$(mktemp -d "$(dirname "$STATE_FILE")/stage.XXXXXX")"
  file="$stage/jitconfig-$now"
  response="$stage/response.json"
  if ! request_jitconfig "$name" "$LABELS_MINIMAL" "$response"; then
    log "generate-jitconfig failed: $(head -c 300 "$response.err")"
    rm -rf "$stage"
    return 1
  fi
  if ! jq -e '.runner.labels | map(.name) | index("self-hosted")' "$response" >/dev/null 2>&1; then
    gh api -X DELETE "repos/$REPO/actions/runners/$(jq -r .runner.id "$response")" >/dev/null 2>&1 || true
    if ! request_jitconfig "$name" "$LABELS_FULL" "$response"; then
      log "generate-jitconfig failed: $(head -c 300 "$response.err")"
      rm -rf "$stage"
      return 1
    fi
  fi
  if ! jq -r .encoded_jit_config "$response" >"$file" || [ ! -s "$file" ] || ! chmod 600 "$file"; then
    log "the response held no usable config"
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
  expire_inbox_configs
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
