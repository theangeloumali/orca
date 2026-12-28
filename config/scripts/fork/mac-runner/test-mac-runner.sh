#!/bin/bash
# Sudo-free checks for the runner scripts. Run: bash test-mac-runner.sh
# shellcheck disable=SC2329 # the check functions run through "$@"
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRATCH="$(cd -P "$(mktemp -d)" && pwd -P)" # resolved: /var is a symlink on macOS
trap 'chmod -R u+w "$SCRATCH" 2>/dev/null; rm -rf "$SCRATCH"' EXIT
failures=0

check() { # check "name" command...
  local name="$1"; shift
  if ("$@"); then echo "ok   $name"; else echo "FAIL $name"; failures=$((failures + 1)); fi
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

root_rule_hard_linked_tmp_is_only_unlinked() {
  load_loop
  local home="$SCRATCH/hl/home" victim="$SCRATCH/hl/root-file"
  mkdir -p "$home"
  echo precious >"$victim"; chmod 600 "$victim"
  ln "$victim" "$home/tmp" # orca-ci left tmp as a hard link to a file it does not own
  # shellcheck disable=SC2034 # read by the sourced loop functions
  CI_HOME="$home" CI_USER="$(id -un)" CI_GROUP="$(id -gn)"
  reset_home "$home" && fresh_tmp || return 1
  [ -d "$home/tmp" ] && [ ! -L "$home/tmp" ] && [ "$(cat "$victim")" = precious ] && [ "$(stat -f %Lp "$victim")" = 600 ]
}

root_rule_symlinked_diag_is_never_read_or_written() {
  load_loop
  local home="$SCRATCH/sd/home" target="$SCRATCH/sd/target"
  mkdir -p "$home/runner" "$target"
  echo keep >"$target/existing"
  ln -s "$target" "$home/runner/_diag"
  ln -s "$target" "$home/logs"
  reset_home "$home" || return 1
  [ "$(ls "$target")" = existing ] && [ "$(cat "$target/existing")" = keep ] && [ -z "$(ls -A "$home")" ] \
    && ! grep -nE '_diag|(^|[^a-z_])cp |DIAG' "$HERE/ci-runner-loop.sh"
}

reset_home_empties_the_home() {
  local home="$SCRATCH/home"
  mkdir -p "$home/tmp" "$home/.ssh" "$home/.cache/x" "$home/Library/Caches/y" "$home/Library/Application Support/z" "$home/runner" "$home/work/ro"
  touch "$home/.zshrc" "$home/stray" "$home/tmp/keep" "$home/.hidden-file"
  chmod 500 "$home/work/ro"
  load_loop
  reset_home "$home"
  [ -z "$(ls -A "$home")" ]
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

new_drop() { # new_drop <name>: a fake drop root with inbox and libexec; owner conf = $2
  # shellcheck disable=SC2034 # read by the sourced loop functions
  DROP_ROOT="$SCRATCH/$1" INBOX="$SCRATCH/$1/inbox" CONSUMED="$SCRATCH/$1/used-configs" CI_HOME="$SCRATCH/$1" LIBEXEC="$SCRATCH/$1/libexec"
  mkdir -p "$INBOX" "$LIBEXEC"
  echo "DROP_OWNER_UID=$2" >"$LIBEXEC/ci.conf"
}

foreign_owner_config_is_refused() {
  load_loop
  new_drop foreign "$(($(id -u) + 1))"
  echo secret >"$INBOX/jitconfig-100"
  run_one_job | grep -q refusing && is_consumed jitconfig-100
}

symlinked_inbox_is_refused() {
  load_loop
  new_drop real "$(id -u)"
  echo secret >"$INBOX/jitconfig-100"
  ln -s "$INBOX" "$SCRATCH/linked-inbox"
  INBOX="$SCRATCH/linked-inbox"
  run_one_job | grep -q refusing && is_consumed jitconfig-100
}

symlinked_config_is_refused() {
  load_loop
  new_drop linkcfg "$(id -u)"
  echo secret >"$SCRATCH/elsewhere"
  ln -s "$SCRATCH/elsewhere" "$INBOX/jitconfig-100"
  run_one_job | grep -q refusing
}

consumed_handshake() {
  load_loop
  new_drop hs "$(id -u)"
  touch "$INBOX/jitconfig-100" "$INBOX/jitconfig-200" "$INBOX/.incoming-300" "$INBOX/jitconfig-bad"
  [ "$(pending_configs | tr '\n' ' ')" = "jitconfig-100 jitconfig-200 " ] || return 1
  mark_consumed jitconfig-100
  [ "$(pending_configs)" = "jitconfig-200" ] || return 1
  rm "$INBOX/jitconfig-100"
  prune_consumed
  ! grep -q jitconfig-100 "$CONSUMED"
}

minter_expires_configs() {
  # shellcheck source=/dev/null
  source "$HERE/jit-minter.sh"
  # shellcheck disable=SC2034 # read by the sourced minter functions
  INBOX="$SCRATCH/mint/inbox" STATE_FILE="$SCRATCH/mint/last" MINT_GRACE_SECONDS=0
  mkdir -p "$INBOX"
  touch "$INBOX/jitconfig-1" "$INBOX/jitconfig-2" "$INBOX/jitconfig-bad" "$INBOX/.incoming-3"
  touch -t 200001010000 "$INBOX/jitconfig-1"
  listener_running() { return 1; }
  expire_inbox_configs
  [ ! -e "$INBOX/jitconfig-1" ] && [ -e "$INBOX/jitconfig-2" ] && [ -e "$INBOX/jitconfig-bad" ] || return 1 # only old, well-named ones go
  ! mint_due || return 1 # a fresh config is still waiting
  rm "$INBOX/jitconfig-2"
  mint_due || return 1
  listener_running() { return 0; }
  touch "$INBOX/jitconfig-4"
  expire_inbox_configs
  [ ! -e "$INBOX/jitconfig-4" ] && ! mint_due # a running listener means used; no mint during a job
}

minter_reads_nothing_orca_ci_writes() {
  ! grep -nE 'orca-ci/state|DROP_ROOT/state|CONSUMED|consumed_names' "$HERE/jit-minter.sh"
}

loop_never_reuses_a_config() {
  load_loop
  new_drop reuse "$(id -u)"
  touch "$INBOX/jitconfig-100"
  [ -n "$(pending_configs)" ] || return 1
  mark_consumed jitconfig-100
  [ -z "$(pending_configs)" ] # the minter has not deleted it yet, the loop still skips it
}

setup_refuses_symlinked_paths() {
  mkdir -p "$SCRATCH/sl/real"
  ln -s "$SCRATCH/sl/real" "$SCRATCH/sl/link"
  # shellcheck source=/dev/null
  sed -n '/^refuse_symlink_path()/,/^}/p;/^die()/p' "$HERE/setup-ci-user.sh" >"$SCRATCH/sl/fn.sh"
  # shellcheck source=/dev/null
  source "$SCRATCH/sl/fn.sh"
  local real_root
  real_root="$(cd -P "$SCRATCH" && pwd -P)"
  refuse_symlink_path "$real_root/sl/real/x" && ! (refuse_symlink_path "$real_root/sl/link/x") 2>/dev/null
}

# #112: /var is a system symlink on macOS, so every root path must be the canonical /private one.
setup_paths_pass_the_symlink_guard() {
  sed -n '/^refuse_symlink_path()/,/^}/p;/^die()/p;/^CRON_DENY_FILES=/p;/^LEGACY_DIAG_DIR=/p;/^DROP_ROOT=/p;/^RUNNER_LOG=/p' \
    "$HERE/setup-ci-user.sh" >"$SCRATCH/guard.sh"
  (
    # shellcheck source=/dev/null
    source "$SCRATCH/guard.sh"
    for path in $CRON_DENY_FILES "$LEGACY_DIAG_DIR" "$DROP_ROOT/inbox" "$RUNNER_LOG"; do refuse_symlink_path "$path"; done
  ) 2>/dev/null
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
  # Holds before and after an install: each step is either still to do or already done.
  out="$(bash "$HERE/setup-ci-user.sh" --check)" || return 1
  grep -q -E '^(would: create group orca-ci|ok: user orca-ci exists)' <<<"$out" \
    && ! grep -v -q -E '^(would|ok|warning): ' <<<"$out"
}

loop_plan_lists_the_purge() {
  local out
  out="$(bash "$HERE/ci-runner-loop.sh" --plan)"
  grep -q 'launchctl bootout user/' <<<"$out" && grep -q 'pkill -9 -u orca-ci' <<<"$out" \
    && grep -q 'crontab -r -u orca-ci' <<<"$out" && grep -q 'find -P /private/tmp /private/var/tmp /Users/Shared -xdev -user orca-ci -delete' <<<"$out" \
    && grep -q 'getconf DARWIN_USER_DIR' <<<"$out"
}

loop_halts_when_purge_fails() {
  load_loop
  new_drop halt "$(id -u)"
  # shellcheck disable=SC2034 # read by the sourced loop functions
  RUNNER_DIR="$SCRATCH/halt/runner" HALT_FILE="$SCRATCH/halt/halted"
  mkdir -p "$RUNNER_DIR"
  echo secret >"$INBOX/jitconfig-100"
  prepare_job_tree() { return 0; }
  run_job() { return 0; }
  purge_ci_user() { return 1; }
  if (run_one_job) >/dev/null 2>&1; then return 1; fi
  [ -e "$HALT_FILE" ] && [ -d "$RUNNER_DIR" ]
}

# shellcheck disable=SC2016 # the patterns are literal source text
setup_acl_and_proof_are_wired() {
  grep -q 'chmod +a# 0 "$(acl_entry)"' "$HERE/setup-ci-user.sh" \
    && grep -q 'chmod -a "$(acl_entry)"' "$HERE/setup-ci-user.sh" \
    && grep -q 'test -r "$TARGET_HOME/.zshrc"' "$HERE/setup-ci-user.sh" \
    && ! grep -q 'UserName' "$HERE/setup-ci-user.sh"
}

setup_refuses_without_root() { ! bash "$HERE/setup-ci-user.sh" 2>/dev/null; }

check "jit-minter --once --dry-run prints a valid request body, no token" dry_run_body_is_valid
check "root rule: a hard-linked tmp is only unlinked, never chowned or chmodded" root_rule_hard_linked_tmp_is_only_unlinked
check "root rule: a symlinked _diag or logs is never read or written" root_rule_symlinked_diag_is_never_read_or_written
check "reset_home removes every entry of the home" reset_home_empties_the_home
check "stray_pids lists other processes but not the loop" stray_pids_lists_other_processes_not_the_loop
check "config_trusted requires the recorded owner, a regular file, no link" config_owner_check
check "a config from the wrong owner is refused and marked consumed" foreign_owner_config_is_refused
check "a symlinked inbox is refused" symlinked_inbox_is_refused
check "a symlinked config file is refused" symlinked_config_is_refused
check "consumed handshake: pending, mark, prune" consumed_handshake
check "minter expires stale configs, deletes used ones, mints only when empty" minter_expires_configs
check "minter reads nothing under the CI user's state" minter_reads_nothing_orca_ci_writes
check "loop never reuses a config the minter has not deleted" loop_never_reuses_a_config
check "setup refuses a symlinked path component" setup_refuses_symlinked_paths
check "every root path setup uses passes the symlink guard" setup_paths_pass_the_symlink_guard
check "extract_runner refuses a tampered archive" extract_runner_checks_sha
check "setup-ci-user --check lists the steps without root" setup_check_lists_steps_without_root
check "setup-ci-user refuses to install without root" setup_refuses_without_root
check "the loop halts, skips cleanup and leaves a marker when the purge fails" loop_halts_when_purge_fails
check "loop --plan lists bootout, pkill, crontab, find and getconf" loop_plan_lists_the_purge
check "setup wires the ACL, its removal and the home proof; no UserName" setup_acl_and_proof_are_wired
exit $((failures > 0))
