#!/bin/bash
# Runs as ROOT under the LaunchDaemon, from a root-owned copy. One JIT config -> one job as orca-ci -> purge -> wait again.
# RULE: once a purge proves no orca-ci process lives, root may only (a) rm -rf orca-ci paths, (b) create FRESH paths and hand them
# over, (c) extract the runner into a fresh dir. It never chowns, chmods, copies, moves or reads an entry orca-ci could have made.
#   ci-runner-loop.sh            run the loop
#   ci-runner-loop.sh --plan     print the purge steps, change nothing
#   ci-runner-loop.sh --cleanup  purge every orca-ci process and stray file once (used by setup --uninstall)
set -euo pipefail

CI_USER="${ORCA_CI_USER:-orca-ci}"
CI_HOME="${ORCA_CI_HOME:-/Users/$CI_USER}"
LIBEXEC="${ORCA_CI_LIBEXEC:-/usr/local/libexec/orca-ci}"
DROP_ROOT="${ORCA_CI_DROP_ROOT:-/usr/local/var/orca-ci}"
INBOX="$DROP_ROOT/inbox"        # Angelo-owned 0700; root reads it
CONSUMED="$DROP_ROOT/used-configs" # root's own record, so a config the minter has not deleted yet is never reused
CI_GROUP="${ORCA_CI_GROUP:-$CI_USER}"
JOB_PATH="${ORCA_CI_JOB_PATH:-/usr/bin:/bin:/usr/sbin:/sbin}"
RUNNER_DIR="$CI_HOME/runner"
HALT_FILE="$DROP_ROOT/halted"          # root-owned; only the admin clears it
POLL_SECONDS=5
PLAN_ONLY=0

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

# Fresh dir only: rm -rf unlinks without following, mkdir (no -p) fails if anything is in the way.
extract_runner() {
  local archive="$1" sha_file="$2" dest="$3"
  echo "$(cat "$sha_file")  $archive" | shasum -a 256 -c - >/dev/null 2>&1 || return 1
  rm -rf "$dest" || return 1
  mkdir "$dest" || return 1
  tar -xzf "$archive" -C "$dest" || return 1
}

# Pids owned by the user other than this loop.
stray_pids() { pgrep -u "$1" | grep -vx "$$" || true; }

# Non-root only (tests): root deletes without write bits, and chmod -R as root could follow a hard link to a root file.
make_writable() { if [ "$(id -u)" -ne 0 ]; then chmod -R u+w "$1" 2>/dev/null || true; fi; }

# Removes every entry of the home by name; rm -rf never follows a link and a hard link only loses its name here.
reset_home() {
  local home="$1" entry
  [ -n "$home" ] && [ "$home" != "/" ] || return 1
  for entry in "$home"/* "$home"/.[!.]* "$home"/..?*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    make_writable "$entry"
    rm -rf "$entry" || return 1
    if [ -e "$entry" ] || [ -L "$entry" ]; then return 1; fi
  done
}

# The path was just emptied by reset_home, so install -d only ever creates it.
fresh_tmp() { install -d -o "$CI_USER" -g "$CI_GROUP" -m 700 "$CI_HOME/tmp"; }

# Runs one purge command; in --plan mode it only prints it.
step() {
  if [ "$PLAN_ONLY" = 1 ]; then echo "plan: $*"; else "$@" 2>/dev/null || true; fi
}

user_scratch_dirs() {
  local key dir
  for key in DARWIN_USER_DIR DARWIN_USER_TEMP_DIR DARWIN_USER_CACHE_DIR; do
    dir="$(sudo -u "$CI_USER" getconf "$key" 2>/dev/null || true)"
    case "$dir" in /var/folders/* | /private/var/folders/*) echo "$dir" ;; esac
  done
}

# Everything orca-ci can still run or has left outside its home; fails if a process refuses to die.
purge_ci_user() {
  local uid attempt dir
  if [ "$PLAN_ONLY" = 1 ]; then
    uid="<uid>"
    echo "plan: sudo -u $CI_USER getconf DARWIN_USER_DIR / DARWIN_USER_TEMP_DIR / DARWIN_USER_CACHE_DIR"
  else
    uid="$(id -u "$CI_USER")"
  fi
  step launchctl bootout "user/$uid"
  step launchctl bootout "gui/$uid"
  if [ "$PLAN_ONLY" = 1 ]; then
    echo "plan: pkill -9 -u $CI_USER until pgrep finds nothing (10 tries)"
  else
    for attempt in 1 2 3 4 5 6 7 8 9 10; do
      pkill -9 -u "$CI_USER" 2>/dev/null || true
      if [ -z "$(stray_pids "$CI_USER")" ]; then break; fi
      sleep 1
      if [ "$attempt" -eq 10 ]; then log "orca-ci processes survived pkill -9"; return 1; fi
    done
  fi
  step crontab -r -u "$CI_USER"
  step find -P /private/var/at/jobs -maxdepth 1 -user "$CI_USER" -type f -delete
  step find -P /private/tmp /private/var/tmp /Users/Shared -xdev -user "$CI_USER" -delete
  if [ "$PLAN_ONLY" = 1 ]; then
    echo "plan: find -P <each per-user dir under /var/folders> -xdev -mindepth 1 -delete"
  else
    while read -r dir; do
      if [ -n "$dir" ]; then step find -P "$dir" -xdev -mindepth 1 -delete; fi
    done < <(user_scratch_dirs)
  fi
}

# The config reaches the runner on stdin and is exported only inside the orca-ci shell, so no argv or other user's ps shows it.
run_job() {
  local config="$1" job_pid
  set -m
  /usr/bin/sudo -u "$CI_USER" -H /usr/bin/env -i HOME="$CI_HOME" PATH="$JOB_PATH" TMPDIR="$CI_HOME/tmp" \
    /bin/bash -c 'IFS= read -r ACTIONS_RUNNER_INPUT_JITCONFIG; export ACTIONS_RUNNER_INPUT_JITCONFIG; cd "$1" && exec ./run.sh </dev/null' \
    _ "$RUNNER_DIR" <<<"$config" &
  job_pid=$!
  set +m
  wait "$job_pid" || log "runner exited with status $?"
  kill -9 -- "-$job_pid" 2>/dev/null || true
}

# With no orca-ci process alive: empty its home, make a fresh tmp, extract a fresh runner and hand it over.
prepare_job_tree() {
  purge_ci_user || return 1
  reset_home "$CI_HOME" || halt_loop "could not empty $CI_HOME"
  fresh_tmp || halt_loop "could not create $CI_HOME/tmp"
  extract_runner "$LIBEXEC/runner.tar.gz" "$LIBEXEC/runner.sha256" "$RUNNER_DIR" || { log "runner archive failed its SHA-256 check or could not be extracted"; return 1; }
  chown -R -P "$CI_USER:$CI_GROUP" "$RUNNER_DIR" || halt_loop "could not hand $RUNNER_DIR to $CI_USER"
}

# Fail closed: acting on orca-ci paths while a process of its lives, or after a failed step, is unsafe.
halt_loop() {
  log "HALT: $1; remove $HALT_FILE after checking orca-ci processes and $CI_HOME"
  date -u +%FT%TZ >"$HALT_FILE"
  exit 1
}

# KeepAlive restarts the loop after a halt; it idles here instead of running jobs until the marker is removed.
wait_while_halted() {
  while [ -e "$HALT_FILE" ]; do
    log "halted: $HALT_FILE exists; no jobs run until the admin removes it"
    sleep 60
  done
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
  if prepare_job_tree; then run_job "$config"; fi
  config=""
  if ! purge_ci_user; then halt_loop "orca-ci processes outlived the purge"; fi
  reset_home "$CI_HOME" || halt_loop "could not empty $CI_HOME"
}

main() {
  log "waiting for a runner config in $INBOX"
  while true; do
    wait_while_halted
    prune_consumed
    if [ -n "$(pending_configs)" ]; then run_one_job || log "job cycle failed"; else sleep "$POLL_SECONDS"; fi
  done
}

# Sourced by the tests; only a direct run does anything.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  case "${1:-}" in
    --plan) PLAN_ONLY=1; purge_ci_user ;;
    --cleanup) purge_ci_user ;;
    "") main ;;
    *) echo "usage: ci-runner-loop.sh [--plan | --cleanup]" >&2; exit 2 ;;
  esac
fi
