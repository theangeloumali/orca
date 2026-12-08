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

cleanup_wipes_job_state() {
  local runner="$SCRATCH/runner" tmp="$SCRATCH/tmp"
  mkdir -p "$runner/_work/repo/ro" "$runner/_diag" "$tmp/nested"
  touch "$runner/_work/repo/ro/file" "$tmp/nested/file" "$tmp/top" "$runner/_diag/new.log" "$runner/_diag/old.log"
  chmod 500 "$runner/_work/repo/ro"
  touch -t 202001010000 "$runner/_diag/old.log"
  # shellcheck source=/dev/null
  source "$HERE/ci-runner-loop.sh"
  cleanup_after_job "$runner" "$tmp"
  [ ! -e "$runner/_work" ] && [ -f "$runner/_diag/new.log" ] && [ ! -e "$runner/_diag/old.log" ] \
    && [ -d "$tmp" ] && [ -z "$(ls -A "$tmp")" ]
}

setup_check_lists_steps_without_root() {
  local out
  out="$(bash "$HERE/setup-ci-user.sh" --check)"
  grep -q 'orca-ci' <<<"$out" && grep -q 'LaunchDaemon' <<<"$out" && grep -q 'jit-minter' <<<"$out"
}

setup_refuses_without_root() { ! bash "$HERE/setup-ci-user.sh" 2>/dev/null; }

check "jit-minter --once --dry-run prints a valid request body, no token" dry_run_body_is_valid
check "ci-runner-loop cleanup wipes _work, old _diag and TMPDIR" cleanup_wipes_job_state
check "setup-ci-user --check lists the steps without root" setup_check_lists_steps_without_root
check "setup-ci-user refuses to install without root" setup_refuses_without_root
exit $((failures > 0))
