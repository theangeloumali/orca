#!/bin/bash
# Runs as orca-ci under the LaunchDaemon, from a root-owned copy. One JIT config -> one job -> wipe -> wait again.
# Nothing a job writes survives it: the runner tree is re-extracted from a root-owned, checksummed archive each time.
set -euo pipefail

CI_HOME="${ORCA_CI_HOME:-/Users/orca-ci}"
LIBEXEC="${ORCA_CI_LIBEXEC:-/usr/local/libexec/orca-ci}"
DROP_ROOT="${ORCA_CI_DROP_ROOT:-/usr/local/var/orca-ci}"
INBOX="$DROP_ROOT/inbox"           # written by the admin user only; this loop just reads it
CONSUMED="$CI_HOME/logs/used-configs" # the loop's own record, so it never reuses a config the minter has not yet deleted
RUNNER_DIR="$CI_HOME/actions-runner"
POLL_SECONDS=5

log() { printf '%s ci-runner-loop: %s\n' "$(date -u +%FT%TZ)" "$*"; }

conf_value() { sed -n "s/^$2=//p" "$1" | head -1; }

path_has_symlink() {
  local part="" segment
  local -a segments
  IFS=/ read -ra segments <<<"$1"
  for segment in "${segments[@]}"; do
    [ -n "$segment" ] || continue
    part="$part/$segment"
    if [ -L "$part" ]; then return 0; fi
  done
  return 1
}

# A config is trusted only when the admin user created it: a regular file, not a link, with the recorded owner.
config_trusted() {
  local file="$1" owner_uid="$2"
  [ -f "$file" ] && [ ! -L "$file" ] && [ "$(stat -f %u "$file")" = "$owner_uid" ]
}

config_names() {
  local path name
  for path in "$INBOX"/jitconfig-*; do
    name="$(basename "$path")"
    if [[ "$name" =~ ^jitconfig-[0-9]+$ ]]; then echo "$name"; fi
  done | sort -t- -k2 -n
}

is_consumed() { [ -f "$CONSUMED" ] && grep -qxF "$1" "$CONSUMED"; }

mark_consumed() { printf '%s\n' "$1" >>"$CONSUMED"; }

pending_configs() {
  local name
  while read -r name; do
    if ! is_consumed "$name"; then echo "$name"; fi
  done < <(config_names)
}

# The minter deletes used files; forget names whose file is gone so the list stays short.
prune_consumed() {
  [ -f "$CONSUMED" ] || return 0
  local name kept="$CONSUMED.new"
  : >"$kept"
  while read -r name; do
    if [ -e "$INBOX/$name" ]; then printf '%s\n' "$name" >>"$kept"; fi
  done <"$CONSUMED"
  mv -f "$kept" "$CONSUMED"
}

extract_runner() {
  local archive="$1" sha_file="$2" dest="$3"
  echo "$(cat "$sha_file")  $archive" | shasum -a 256 -c - >/dev/null 2>&1 || return 1
  rm -rf "$dest"
  mkdir -p "$dest"
  tar -xzf "$archive" -C "$dest"
}

# Pids owned by the user other than this loop.
stray_pids() { pgrep -u "$1" | grep -vx "$$" || true; }

kill_strays() {
  local pid
  for pid in $(stray_pids "$1"); do kill -9 "$pid" 2>/dev/null || true; done
}

wipe_dir_contents() {
  [ -n "$1" ] && [ "$1" != "/" ] && [ -d "$1" ] || return 0
  chmod -R u+w "$1" 2>/dev/null || true # read-only module caches resist rm
  find "$1" -mindepth 1 -delete
}

# Keeps the diagnostics of the last week, then removes the whole runner tree and scratch space.
cleanup_after_job() {
  local runner_dir="$1" tmp_dir="$2" logs_dir="$3"
  if [ -d "$runner_dir/_diag" ]; then
    mkdir -p "$logs_dir/diag"
    cp -R "$runner_dir/_diag/." "$logs_dir/diag/" 2>/dev/null || true
    find "$logs_dir/diag" -type f -mtime +7 -delete
  fi
  if [ -d "$runner_dir" ]; then
    chmod -R u+w "$runner_dir" 2>/dev/null || true
    rm -rf "$runner_dir"
  fi
  wipe_dir_contents "$tmp_dir"
}

# Home keeps only logs and TMPDIR; dotfiles, Library and caches go.
reset_home() {
  local home="$1" entry
  [ -n "$home" ] && [ "$home" != "/" ] || return 0
  for entry in "$home"/* "$home"/.[!.]* "$home"/..?*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    case "$(basename "$entry")" in logs | tmp) continue ;; esac
    chmod -R u+w "$entry" 2>/dev/null || true
    rm -rf "$entry"
  done
}

run_job() {
  local config="$1" job_pid
  if extract_runner "$LIBEXEC/runner.tar.gz" "$LIBEXEC/runner.sha256" "$RUNNER_DIR"; then
    # The config goes in the environment, not argv, so other users' ps cannot see it. Own process group: killed whole afterwards.
    set -m
    ACTIONS_RUNNER_INPUT_JITCONFIG="$config" bash -c 'cd "$1" && exec ./run.sh' _ "$RUNNER_DIR" &
    job_pid=$!
    set +m
    wait "$job_pid" || log "runner exited with status $?"
    kill -9 -- "-$job_pid" 2>/dev/null || true
  else
    log "runner archive failed its SHA-256 check; not running a job"
  fi
}

# Takes the newest pending config; older pending ones are marked consumed unused.
run_one_job() {
  local owner_uid pending older newest config
  owner_uid="$(conf_value "$LIBEXEC/ci.conf" DROP_OWNER_UID)"
  pending="$(pending_configs)"
  [ -n "$pending" ] || return 0
  newest="$(tail -n 1 <<<"$pending")"
  while read -r older; do mark_consumed "$older"; done < <(sed '$d' <<<"$pending")
  if path_has_symlink "$INBOX" || [ "$(stat -f %u "$INBOX")" != "$owner_uid" ] || ! config_trusted "$INBOX/$newest" "$owner_uid"; then
    log "refusing $newest: the inbox or the file is a link or not owned by uid $owner_uid"
    mark_consumed "$newest"
    return 0
  fi
  config="$(cat "$INBOX/$newest")"
  mark_consumed "$newest"
  run_job "$config"
  config=""
  kill_strays "$(id -u)"
  cleanup_after_job "$RUNNER_DIR" "${TMPDIR:-}" "$CI_HOME/logs"
  reset_home "$CI_HOME"
}

main() {
  log "waiting for a runner config in $INBOX"
  while true; do
    mkdir -p "$CI_HOME/logs" "$CI_HOME/tmp"
    prune_consumed
    if [ -n "$(pending_configs)" ]; then run_one_job; else sleep "$POLL_SECONDS"; fi
  done
}

# Sourced by the tests; only a direct run starts the loop.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then main; fi
