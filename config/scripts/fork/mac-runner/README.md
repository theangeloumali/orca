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

- `jit-minter.sh` (your LaunchAgent) mints a one-job JIT runner config with your gh login, builds it in a private 0700 dir, and moves it to /usr/local/var/orca-ci/inbox/jitconfig-<epoch> (you own the inbox; orca-ci can only read it). The loop records what it took in state/consumed; the minter deletes those files and mints again only when none is waiting.
- `ci-runner-loop.sh` (LaunchDaemon as orca-ci, run from a root-owned copy) reads and deletes the config, runs one job, wipes _work, old _diag and TMPDIR, then waits for the next config.
- The workflow targets `[self-hosted, orca-fork-mac]`; Rust is installed per job under RUNNER_TEMP.

## Threat model

- Upstream code and install scripts run as orca-ci: a standard user with no password, no admin group, and no access to your home, gh token, ssh keys or keychain.
- One job cannot affect the next: the loop kills every orca-ci process, deletes the runner tree, TMPDIR, dotfiles, Library and caches, then extracts a fresh runner from a root-owned archive after re-checking its SHA-256.
- No privileged user touches a path orca-ci controls. /usr/local/var/orca-ci is root-owned; the inbox is yours (group orca-ci-drop, mode 750); only state/ belongs to orca-ci. Setup refuses symlinks on every path it uses and never chowns or chmods inside /Users/orca-ci. The minter reads state/consumed only as a list of names matching jitconfig-<digits>, never as a path.
- The JIT config reaches the runner through ACTIONS_RUNNER_INPUT_JITCONFIG, not argv; it registers one runner for one job.
- Residual risk: a job can still use CPU and network and read world-readable files, and a kernel or sandbox escape defeats all of this. Fork PRs from outsiders need approval first.
