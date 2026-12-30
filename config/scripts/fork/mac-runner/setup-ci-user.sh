#!/bin/bash
# One-time setup of the isolated Mac CI runner. Run by the admin user:
#   sudo bash setup-ci-user.sh [--check | --uninstall]
# --check lists what would change (no root needed); --uninstall reverses everything, user included.
set -euo pipefail

CI_USER=orca-ci
CI_HOME="/Users/$CI_USER"
REPO="${ORCA_CI_REPO:-theangeloumali/orca}"
LEGACY_DROP_GROUP=orca-ci-drop
ACL_RIGHTS="list,search,readattr,readextattr,readsecurity"
# /var is a system symlink to /private/var, and refuse_symlink_path rejects any link, so root paths use /private.
CRON_DENY_FILES="/private/var/at/cron.deny /private/var/at/at.deny" # /usr/lib/cron links here
LEGACY_DIAG_DIR=/private/var/log/orca-ci-diag # earlier installs only
DAEMON_LABEL=com.orca.ci-runner
AGENT_LABEL=com.orca.jit-minter
DAEMON_PLIST="/Library/LaunchDaemons/$DAEMON_LABEL.plist"
LIBEXEC_DIR=/usr/local/libexec/orca-ci
DROP_ROOT=/usr/local/var/orca-ci
RUNNER_LOG=/private/var/log/orca-ci-runner.log
OLD_RUNNER_NAME=m5-orca-fork
NEW_RUNNER_PREFIX=m5-orca-ci-
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE=install

TARGET_USER="${SUDO_USER:-$(id -un)}"
TARGET_UID="$(id -u "$TARGET_USER")"
TARGET_HOME="$(dscl . -read "/Users/$TARGET_USER" NFSHomeDirectory | awk '{print $2}')"
AGENT_DIR="$TARGET_HOME/.local/share/orca-ci"
AGENT_PLIST="$TARGET_HOME/Library/LaunchAgents/$AGENT_LABEL.plist"
OLD_RUNNER_DIR="$TARGET_HOME/actions-runner-orca"
OLD_RUNNER_PLIST="$TARGET_HOME/Library/LaunchAgents/actions.runner.theangeloumali-orca.$OLD_RUNNER_NAME.plist"

say() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

# Root never follows a link: every component of a path it will touch must be a real directory or file.
refuse_symlink_path() {
  local part="" segment
  local -a segments
  IFS=/ read -ra segments <<<"$1"
  for segment in "${segments[@]}"; do
    [ -n "$segment" ] || continue
    part="$part/$segment"
    if [ -L "$part" ]; then die "refusing symlink $part"; fi
  done
}

# True when the step must run; in --check mode it only prints what would happen.
need() {
  if [ "$MODE" = check ]; then say "would: $1"; return 1; fi
  say "==> $1"
}

as_target_user() {
  if [ "$(id -u)" -eq 0 ]; then
    launchctl asuser "$TARGET_UID" sudo -u "$TARGET_USER" -H "$@"
  else
    "$@"
  fi
}

find_gh() {
  local candidate
  for candidate in /opt/homebrew/bin/gh /usr/local/bin/gh "$(command -v gh || true)"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then echo "$candidate"; return 0; fi
  done
  return 1
}
GH_BIN="$(find_gh || true)"
gh_as_user() { as_target_user "$GH_BIN" "$@"; }

user_exists() { id "$CI_USER" >/dev/null 2>&1; }

free_uid() {
  local used candidate
  used="$(dscl . -list /Users UniqueID | awk '{print $2}')"
  for ((candidate = 450; candidate < 500; candidate++)); do
    if ! grep -qx "$candidate" <<<"$used"; then echo "$candidate"; return 0; fi
  done
  die "no free uid in 450-499"
}

# staff can read the admin's home, so orca-ci gets a primary group of its own.
ci_gid() { dscl . -read "/Groups/$CI_USER" PrimaryGroupID | awk '{print $2}'; }

step_ci_group() {
  if ! dseditgroup -o read "$CI_USER" >/dev/null 2>&1; then
    if need "create group $CI_USER (primary group of $CI_USER)"; then dseditgroup -o create -r "Orca CI runner" "$CI_USER"; fi
  fi
}

step_user() {
  if ! user_exists; then
    if need "create hidden standard user $CI_USER (disabled password, not admin)"; then
      local uid
      uid="$(free_uid)"
      dscl . -create "/Users/$CI_USER"
      dscl . -create "/Users/$CI_USER" UserShell /usr/bin/false
      dscl . -create "/Users/$CI_USER" RealName "Orca CI runner"
      dscl . -create "/Users/$CI_USER" UniqueID "$uid"
      dscl . -create "/Users/$CI_USER" PrimaryGroupID "$(ci_gid)"
      dscl . -create "/Users/$CI_USER" NFSHomeDirectory "$CI_HOME"
      dscl . -create "/Users/$CI_USER" Password '*' # no password exists, so nothing can log in as this user
      dscl . -create "/Users/$CI_USER" IsHidden 1
    fi
  else
    say "ok: user $CI_USER exists"
    if [ "$(dscl . -read "/Users/$CI_USER" PrimaryGroupID | awk '{print $2}')" = 20 ]; then
      if need "move $CI_USER out of staff into its own primary group"; then dscl . -create "/Users/$CI_USER" PrimaryGroupID "$(ci_gid)"; fi
    fi
    if dseditgroup -o checkmember -m "$CI_USER" admin 2>/dev/null | grep -q '^yes'; then
      die "$CI_USER is in the admin group; run --uninstall and set up again"
    fi
  fi
}

# The daemon runs as root and reads the inbox itself, so orca-ci needs no group access to it.
step_drop_group() {
  if dseditgroup -o read "$LEGACY_DROP_GROUP" >/dev/null 2>&1; then
    if need "remove the legacy group $LEGACY_DROP_GROUP"; then dseditgroup -o delete "$LEGACY_DROP_GROUP"; fi
  fi
}

# Root and the admin user only touch paths orca-ci cannot replace: $DROP_ROOT and its inbox are theirs, and nothing inside $CI_HOME is
# chowned or chmodded after the home is created (the loop recreates tmp fresh each job).
step_directories() {
  if need "create $DROP_ROOT (root 755), inbox ($TARGET_USER:wheel 700), $CI_HOME and $RUNNER_LOG"; then
    refuse_symlink_path "$DROP_ROOT/inbox"
    refuse_symlink_path "$CI_HOME"
    refuse_symlink_path "$RUNNER_LOG"
    install -d -o root -g wheel -m 755 "$DROP_ROOT"
    install -d -o "$TARGET_USER" -g wheel -m 700 "$DROP_ROOT/inbox"
    if [ ! -e "$CI_HOME" ]; then install -d -o "$CI_USER" -g "$CI_USER" -m 711 "$CI_HOME"; fi
    if [ ! -e "$RUNNER_LOG" ]; then install -o root -g wheel -m 644 /dev/null "$RUNNER_LOG"; fi
  fi
}

acl_entry() { printf 'user:%s deny %s' "$CI_USER" "$ACL_RIGHTS"; }
has_acl() { [[ "$(ls -lde "$1" 2>/dev/null)" == *"user:$CI_USER deny"* ]]; }

# The home and every mounted volume get a deny entry for orca-ci; every other permission stays as it is.
acl_paths() {
  local volume
  echo "$TARGET_HOME"
  for volume in /Volumes/*; do
    if [ -d "$volume" ] && [ ! -L "$volume" ]; then echo "$volume"; fi
  done
}

step_acl() {
  local path
  while read -r path; do
    if has_acl "$path"; then
      say "ok: ACL on $path"
    elif need "deny $CI_USER ($ACL_RIGHTS) on $path with an ACL"; then
      if ! chmod +a# 0 "$(acl_entry)" "$path"; then
        if [ "$path" = "$TARGET_HOME" ]; then die "could not set the ACL on $path"; fi
        say "warning: $path takes no ACL; check what orca-ci can read there"
      fi
    fi
  done < <(acl_paths)
}

# Setup aborts unless orca-ci really cannot see the admin home.
prove_home_unreadable() {
  if sudo -u "$CI_USER" test -r "$TARGET_HOME/.zshrc"; then die "$CI_USER can read $TARGET_HOME/.zshrc"; fi
  if sudo -u "$CI_USER" ls "$TARGET_HOME" >/dev/null 2>&1; then die "$CI_USER can list $TARGET_HOME"; fi
  say "ok: $CI_USER cannot read or list $TARGET_HOME"
}

step_cron_deny() {
  local file
  for file in $CRON_DENY_FILES; do
    if ! grep -qx "$CI_USER" "$file" 2>/dev/null; then
      if need "add $CI_USER to $file (no cron or at jobs)"; then
        install -d -m 755 "$(dirname "$file")"
        echo "$CI_USER" >>"$file"
      fi
    fi
  done
}

latest_runner_release() { gh_as_user api repos/actions/runner/releases/latest; }

step_runner() {
  local marker="$LIBEXEC_DIR/runner.version"
  if [ "$MODE" = check ]; then
    if [ -f "$marker" ]; then say "ok: actions/runner $(cat "$marker") installed"; else say "would: store the latest actions/runner osx-arm64 archive (SHA-256 checked) in $LIBEXEC_DIR"; fi
    return 0
  fi
  [ "$(uname -m)" = arm64 ] || die "this setup is for Apple Silicon"
  [ -n "$GH_BIN" ] || die "gh is required"
  local release tag version expected workdir archive
  release="$(latest_runner_release)"
  tag="$(jq -r .tag_name <<<"$release")"
  version="${tag#v}"
  if [ "$(cat "$marker" 2>/dev/null || true)" = "$version" ]; then say "ok: actions/runner $version is current"; return 0; fi
  expected="$(jq -r .body <<<"$release" | sed -n 's/.*BEGIN SHA osx-arm64 -->\([0-9a-f]\{64\}\).*/\1/p')"
  [ -n "$expected" ] || die "no osx-arm64 SHA-256 in the $tag release notes"
  say "==> store actions/runner $version (the loop extracts a fresh copy for every job)"
  launchctl bootout "system/$DAEMON_LABEL" 2>/dev/null || true
  install -d -o root -g wheel -m 755 "$LIBEXEC_DIR"
  workdir="$(mktemp -d)"
  archive="$workdir/runner.tar.gz"
  curl --proto '=https' --tlsv1.2 -fsSL -o "$archive" \
    "https://github.com/actions/runner/releases/download/$tag/actions-runner-osx-arm64-$version.tar.gz"
  echo "$expected  $archive" | shasum -a 256 -c - >/dev/null || die "runner archive SHA-256 mismatch"
  install -o root -g wheel -m 644 "$archive" "$LIBEXEC_DIR/runner.tar.gz"
  echo "$expected" >"$workdir/runner.sha256"
  install -o root -g wheel -m 644 "$workdir/runner.sha256" "$LIBEXEC_DIR/runner.sha256"
  echo "$version" >"$workdir/runner.version"
  install -o root -g wheel -m 644 "$workdir/runner.version" "$marker"
  rm -rf "$workdir"
}

step_loop_script() {
  local installed="$LIBEXEC_DIR/ci-runner-loop.sh"
  if ! cmp -s "$SCRIPT_DIR/ci-runner-loop.sh" "$installed" 2>/dev/null; then
    if need "install the root-owned loop script into $LIBEXEC_DIR"; then
      launchctl bootout "system/$DAEMON_LABEL" 2>/dev/null || true # reloaded below with the new script
      install -d -o root -g wheel -m 755 "$LIBEXEC_DIR"
      install -o root -g wheel -m 755 "$SCRIPT_DIR/ci-runner-loop.sh" "$installed"
    fi
  else
    say "ok: loop script installed"
  fi
}

# Root-owned, so orca-ci cannot change which uid the loop trusts.
step_conf() {
  local wanted
  wanted="$(mktemp)"
  echo "DROP_OWNER_UID=$TARGET_UID" >"$wanted"
  if ! cmp -s "$wanted" "$LIBEXEC_DIR/ci.conf" 2>/dev/null; then
    if need "record the trusted drop owner uid ($TARGET_UID) in $LIBEXEC_DIR/ci.conf"; then
      install -d -o root -g wheel -m 755 "$LIBEXEC_DIR"
      install -o root -g wheel -m 644 "$wanted" "$LIBEXEC_DIR/ci.conf"
    fi
  else
    say "ok: ci.conf current"
  fi
  rm -f "$wanted"
}

daemon_plist_content() {
  local xcode_bin path_value
  xcode_bin="$(xcode-select -p 2>/dev/null || true)"
  path_value=/usr/bin:/bin:/usr/sbin:/sbin
  if [ -n "$xcode_bin" ]; then path_value="$xcode_bin/usr/bin:$path_value"; fi
  cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$DAEMON_LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$LIBEXEC_DIR/ci-runner-loop.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$path_value</string>
    <key>ORCA_CI_JOB_PATH</key><string>$path_value</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$RUNNER_LOG</string>
  <key>StandardErrorPath</key><string>$RUNNER_LOG</string>
</dict>
</plist>
PLIST
}

step_daemon() {
  local wanted
  wanted="$(mktemp)"
  daemon_plist_content >"$wanted"
  if ! cmp -s "$wanted" "$DAEMON_PLIST" 2>/dev/null || ! launchctl print "system/$DAEMON_LABEL" >/dev/null 2>&1; then
    if need "install and start the LaunchDaemon $DAEMON_LABEL (the loop runs as root and starts each job as $CI_USER, then purges it)"; then
      launchctl bootout "system/$DAEMON_LABEL" 2>/dev/null || true
      install -o root -g wheel -m 644 "$wanted" "$DAEMON_PLIST"
      launchctl bootstrap system "$DAEMON_PLIST"
    fi
  else
    say "ok: LaunchDaemon loaded"
  fi
  rm -f "$wanted"
}

agent_plist_content() {
  local gh_dir
  gh_dir="$(dirname "$GH_BIN")"
  cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$AGENT_LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$AGENT_DIR/jit-minter.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$gh_dir:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$TARGET_HOME/Library/Logs/orca-jit-minter.log</string>
  <key>StandardErrorPath</key><string>$TARGET_HOME/Library/Logs/orca-jit-minter.log</string>
</dict>
</plist>
PLIST
}

step_agent() {
  [ -n "$GH_BIN" ] || { [ "$MODE" = check ] && { say "would: need gh installed for the jit-minter agent"; return 0; }; die "gh is required"; }
  local wanted
  wanted="$(mktemp)"
  agent_plist_content >"$wanted"
  if ! cmp -s "$SCRIPT_DIR/jit-minter.sh" "$AGENT_DIR/jit-minter.sh" 2>/dev/null \
    || ! cmp -s "$wanted" "$AGENT_PLIST" 2>/dev/null \
    || ! launchctl print "gui/$TARGET_UID/$AGENT_LABEL" >/dev/null 2>&1; then
    if need "install and start the jit-minter LaunchAgent for $TARGET_USER"; then
      install -d -o "$TARGET_USER" -m 755 "$AGENT_DIR" "$TARGET_HOME/Library/LaunchAgents"
      install -o "$TARGET_USER" -m 755 "$SCRIPT_DIR/jit-minter.sh" "$AGENT_DIR/jit-minter.sh"
      install -o "$TARGET_USER" -m 644 "$wanted" "$AGENT_PLIST"
      launchctl bootout "gui/$TARGET_UID/$AGENT_LABEL" 2>/dev/null || true
      launchctl bootstrap "gui/$TARGET_UID" "$AGENT_PLIST" || say "warning: no GUI session for $TARGET_USER; the agent loads at next login"
    fi
  else
    say "ok: jit-minter agent loaded"
  fi
  rm -f "$wanted"
}

runner_ids_named() { # $1 = jq select predicate on .name
  gh_as_user api --paginate "repos/$REPO/actions/runners" --jq ".runners[] | select($1) | .id" 2>/dev/null || true
}

step_remove_old_runner() {
  local registered
  registered=""
  [ -z "$GH_BIN" ] || registered="$(runner_ids_named ".name == \"$OLD_RUNNER_NAME\"")"
  if [ ! -d "$OLD_RUNNER_DIR" ] && [ ! -f "$OLD_RUNNER_PLIST" ] && [ -z "$registered" ]; then
    say "ok: old $OLD_RUNNER_NAME runner is gone"
    return 0
  fi
  need "remove the old $OLD_RUNNER_NAME runner (registration, LaunchAgent, $OLD_RUNNER_DIR)" || return 0
  local token id
  launchctl bootout "gui/$TARGET_UID/$(basename "$OLD_RUNNER_PLIST" .plist)" 2>/dev/null || true
  rm -f "$OLD_RUNNER_PLIST"
  if [ -x "$OLD_RUNNER_DIR/config.sh" ]; then
    token="$(gh_as_user api -X POST "repos/$REPO/actions/runners/remove-token" --jq .token)"
    (cd "$OLD_RUNNER_DIR" && as_target_user ./config.sh remove --token "$token" >/dev/null) || say "warning: config.sh remove failed; deleting through the API"
  fi
  for id in $(runner_ids_named ".name == \"$OLD_RUNNER_NAME\""); do
    gh_as_user api -X DELETE "repos/$REPO/actions/runners/$id" >/dev/null
  done
  if [ "$OLD_RUNNER_DIR" = "$TARGET_HOME/actions-runner-orca" ]; then rm -rf "$OLD_RUNNER_DIR"; fi
}

verify_install() {
  user_exists || die "$CI_USER was not created"
  if dseditgroup -o checkmember -m "$CI_USER" admin 2>/dev/null | grep -q '^yes'; then die "$CI_USER is an admin"; fi
  say "done: $CI_USER is a standard hidden user in its own group; logs: $RUNNER_LOG, ~/Library/Logs/orca-jit-minter.log"
}

uninstall() {
  local id path
  say "==> uninstall"
  launchctl bootout "system/$DAEMON_LABEL" 2>/dev/null || true
  launchctl bootout "gui/$TARGET_UID/$AGENT_LABEL" 2>/dev/null || true
  rm -f "$DAEMON_PLIST" "$AGENT_PLIST"
  # Fail closed: nothing below deletes orca-ci paths unless the purge proved no orca-ci process is left.
  if user_exists; then bash "$SCRIPT_DIR/ci-runner-loop.sh" --cleanup || die "orca-ci processes survived the purge; nothing was deleted"; fi
  while read -r path; do chmod -a "$(acl_entry)" "$path" 2>/dev/null || true; done < <(acl_paths)
  for path in $CRON_DENY_FILES; do
    if [ -f "$path" ]; then sed -i '' "/^$CI_USER$/d" "$path"; fi
  done
  rm -rf "$LIBEXEC_DIR" "$AGENT_DIR"
  for id in $LEGACY_DROP_GROUP $CI_USER; do
    if dseditgroup -o read "$id" >/dev/null 2>&1; then dseditgroup -o delete "$id"; fi
  done
  if [ -n "$GH_BIN" ]; then
    for id in $(runner_ids_named ".name | startswith(\"$NEW_RUNNER_PREFIX\")"); do
      gh_as_user api -X DELETE "repos/$REPO/actions/runners/$id" >/dev/null || true
    done
  fi
  if user_exists; then dscl . -delete "/Users/$CI_USER"; fi
  refuse_symlink_path "$CI_HOME"
  refuse_symlink_path "$DROP_ROOT"
  rm -rf "$CI_HOME" "$DROP_ROOT" "$RUNNER_LOG" "$LEGACY_DIAG_DIR"
  say "done: the daemon, agent, runner registrations, ACL entries and $CI_USER are removed"
}

for arg in "$@"; do
  case "$arg" in
    --check) MODE=check ;;
    --uninstall) MODE=uninstall ;;
    *) die "usage: setup-ci-user.sh [--check | --uninstall]" ;;
  esac
done

if [ "$MODE" != check ]; then
  [ "$(id -u)" -eq 0 ] || die "run with sudo"
  [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ] || die "run with sudo from the admin user, not as root"
fi

if [ "$MODE" = uninstall ]; then
  uninstall
  exit 0
fi

step_ci_group
step_user
step_drop_group
step_acl
if [ "$MODE" = install ]; then prove_home_unreadable; fi
step_cron_deny
step_directories
step_loop_script
step_runner
step_conf
step_daemon
step_agent
step_remove_old_runner
if [ "$MODE" = install ]; then verify_install; fi
