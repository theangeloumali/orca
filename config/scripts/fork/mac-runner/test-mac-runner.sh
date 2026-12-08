#!/bin/bash
# Sudo-free checks for the runner scripts. Run: bash test-mac-runner.sh
# shellcheck disable=SC2329 # the check functions run through "$@"
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRATCH="$(mktemp -d)"
trap 'chmod -R u+w "$SCRATCH" 2>/dev/null; rm -rf "$SCRATCH"' EXIT
failures=0

check() { # check "name" command...
  local name="$1"; shift
  if "$@"; then echo "ok   $name"; else echo "FAIL $name"; failures=$((failures + 1)); fi
}

dry_run_body_is_valid() {
  local out
  out="$(bash "$HERE/jit-minter.sh" --once --dry-run)"
  grep -q 'generate-jitconfig' <<<"$out" \
    && ! grep -qi 'encoded_jit_config\|token' <<<"$out" \
    && sed -n '/^{/,/^}/p' <<<"$out" | jq -e '.runner_group_id == 1 and (.labels | index("orca-fork-mac")) and (.name | test("^m5-orca-ci-[0-9]+$")) and .work_folder == "_work"' >/dev/null
}

load_loop() {
  # shellcheck source=/dev/null
  source "$HERE/ci-runner-loop.sh"
}

cleanup_wipes_job_state() {
  local runner="$SCRATCH/runner" tmp="$SCRATCH/tmp" logs="$SCRATCH/logs"
  mkdir -p "$runner/_work/repo/ro" "$runner/_diag" "$tmp/nested" "$logs"
  touch "$runner/_work/repo/ro/file" "$tmp/nested/file" "$tmp/top" "$runner/_diag/new.log"
  chmod 500 "$runner/_work/repo/ro"
  load_loop
  cleanup_after_job "$runner" "$tmp" "$logs"
  [ ! -e "$runner" ] && [ -f "$logs/diag/new.log" ] && [ -d "$tmp" ] && [ -z "$(ls -A "$tmp")" ]
}

reset_home_keeps_only_inbox_logs_tmp() {
  local home="$SCRATCH/home"
  mkdir -p "$home/inbox" "$home/logs" "$home/tmp" "$home/.ssh" "$home/.cache/x" "$home/Library/Caches/y" \
    "$home/Library/Application Support/z" "$home/actions-runner" "$home/work/ro"
  touch "$home/.zshrc" "$home/stray" "$home/inbox/keep" "$home/logs/keep" "$home/.hidden-file"
  chmod 500 "$home/work/ro"
  load_loop
  reset_home "$home"
  [ "$(find "$home" -mindepth 1 -maxdepth 1 -exec basename {} \; | sort | tr '\n' ' ')" = "inbox logs tmp " ] && [ -f "$home/inbox/keep" ] && [ -f "$home/logs/keep" ]
}

stray_pids_lists_other_processes_not_the_loop() {
  load_loop
  sleep 30 &
  local pid=$!
  local found
  found="$(stray_pids "$(id -u)")"
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  grep -qx "$pid" <<<"$found" && ! grep -qx "$$" <<<"$found"
}

config_owner_check() {
  load_loop
  local file="$SCRATCH/jitconfig" me
  me="$(id -u)"
  echo x >"$file"
  ln -sf "$file" "$SCRATCH/link"
  config_trusted "$file" "$me" && ! config_trusted "$file" "$((me + 1))" \
    && ! config_trusted "$SCRATCH/link" "$me" && ! config_trusted "$SCRATCH/missing" "$me"
}

run_one_job_refuses_foreign_config() {
  load_loop
  local home="$SCRATCH/refuse" lib="$SCRATCH/libexec"
  mkdir -p "$home/inbox" "$lib"
  echo "DROP_OWNER_UID=$(($(id -u) + 1))" >"$lib/ci.conf"
  echo secret >"$home/inbox/jitconfig"
  INBOX="$home/inbox" LIBEXEC="$lib" run_one_job >/dev/null
  [ ! -e "$home/inbox/jitconfig" ]
}

extract_runner_checks_sha() {
  load_loop
  local src="$SCRATCH/src" archive="$SCRATCH/runner.tar.gz" sha="$SCRATCH/runner.sha256"
  mkdir -p "$src" && echo run >"$src/run.sh" && tar -czf "$archive" -C "$src" .
  shasum -a 256 "$archive" | awk '{print $1}' >"$sha"
  extract_runner "$archive" "$sha" "$SCRATCH/out" && [ -f "$SCRATCH/out/run.sh" ] || return 1
  echo tampered >>"$archive"
  ! extract_runner "$archive" "$sha" "$SCRATCH/out2"
}

setup_check_lists_steps_without_root() {
  local out
  out="$(bash "$HERE/setup-ci-user.sh" --check)"
  grep -q 'orca-ci' <<<"$out" && grep -q 'LaunchDaemon' <<<"$out" && grep -q 'jit-minter' <<<"$out"
}

setup_refuses_without_root() { ! bash "$HERE/setup-ci-user.sh" 2>/dev/null; }

check "jit-minter --once --dry-run prints a valid request body, no token" dry_run_body_is_valid
check "cleanup removes the runner tree and TMPDIR, keeps diagnostics" cleanup_wipes_job_state
check "reset_home keeps only inbox, logs, tmp" reset_home_keeps_only_inbox_logs_tmp
check "stray_pids lists other processes but not the loop" stray_pids_lists_other_processes_not_the_loop
check "config_trusted requires the recorded owner, a regular file, no link" config_owner_check
check "a config from the wrong owner is refused and deleted" run_one_job_refuses_foreign_config
check "extract_runner refuses a tampered archive" extract_runner_checks_sha
check "setup-ci-user --check lists the steps without root" setup_check_lists_steps_without_root
check "setup-ci-user refuses to install without root" setup_refuses_without_root
exit $((failures > 0))
