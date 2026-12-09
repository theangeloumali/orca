# Mac CI runner (isolated user)

Builds the fork's macOS release on this Mac without handing upstream code the admin account.

## Install and uninstall

```sh
sudo bash config/scripts/fork/mac-runner/setup-ci-user.sh --check      # what would change (no root needed)
sudo bash config/scripts/fork/mac-runner/setup-ci-user.sh              # install; safe to re-run
sudo bash config/scripts/fork/mac-runner/setup-ci-user.sh --uninstall  # remove everything, user included
bash config/scripts/fork/mac-runner/test-mac-runner.sh                 # sudo-free tests
```

Install also removes the old `m5-orca-fork` runner and ~/actions-runner-orca. Logs: /var/log/orca-ci-runner.log and ~/Library/Logs/orca-jit-minter.log.

## How it works

- `jit-minter.sh` (your LaunchAgent) mints a one-job JIT runner config with your gh login, builds it in a private 0700 dir, and moves it to /usr/local/var/orca-ci/inbox/jitconfig-<epoch> (you own the inbox, mode 0700; orca-ci has no access to it). The minter deletes the config once an orca-ci listener is running, drops one older than 2 minutes, and mints only when the inbox is empty and no listener runs. The loop keeps its own record of used configs.
- `ci-runner-loop.sh` (LaunchDaemon, runs as root from a root-owned copy) reads the config, extracts a fresh runner into /Users/orca-ci/runner, starts the job as orca-ci with `sudo -u orca-ci env -i`, then purges everything orca-ci owns and waits for the next config.
- The workflow targets `[self-hosted, orca-fork-mac]`; Rust is installed per job under RUNNER_TEMP.

## Threat model

- Upstream code and install scripts run as orca-ci: a standard user with no password, no admin group, and its own primary group (not staff). Setup adds an ACL deny for orca-ci (list, search, readattr, readextattr, readsecurity) to your home and to every mounted volume, leaving all other permissions alone, then proves `sudo -u orca-ci test -r ~/.zshrc` and `ls ~` fail or aborts. Uninstall removes the entries. Cron and at are denied through cron.deny and at.deny.
- One job cannot affect the next: after it, root boots out the user and gui sessions, runs `pkill -9 -u orca-ci` until nothing is left, removes its crontab, at jobs, /private/tmp, /private/var/tmp, /Users/Shared and /var/folders files, wipes the home, then extracts a fresh runner from a root-owned archive after re-checking its SHA-256. After a successful purge, root only deletes orca-ci paths (rm -rf, which follows no link), creates fresh ones with install -d, or extracts the runner into a fresh dir; it never chowns, chmods, copies or reads an entry orca-ci could have made. Job logs live in GitHub, so no diagnostics are kept.
- No privileged user touches a path orca-ci controls. /usr/local/var/orca-ci is root-owned; the inbox is yours (group wheel, mode 0700); orca-ci owns nothing in it. Setup refuses symlinks on every path it uses and never chowns or chmods inside /Users/orca-ci. The minter never reads a file orca-ci can write.
- The JIT config reaches the runner on stdin and is exported only inside the orca-ci shell, never in argv; it registers one runner for one job.
- Residual risk: a job can still use CPU and network and read world-readable files, and a kernel or sandbox escape defeats all of this. Fork PRs from outsiders need approval first.

## Optional: a scoped token for the minter

A fine-grained PAT limited to this repo with Administration: write can replace your gh login. Store it with `security add-generic-password -a "$USER" -s orca-jit-minter -w`, and add `GH_TOKEN` to the agent plist's EnvironmentVariables, filled from `security find-generic-password -s orca-jit-minter -w` by a small wrapper before it runs the minter.

## If the loop halts

When orca-ci processes survive the post-job purge, the loop skips cleanup (root must not delete under a live process), writes /usr/local/var/orca-ci/halted and exits. launchd restarts it, but it idles and runs no jobs while that file exists. Check `pgrep -u orca-ci` and /var/log/orca-ci-runner.log, kill what is left, then `sudo rm /usr/local/var/orca-ci/halted`; the loop resumes within a minute.
