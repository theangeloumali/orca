# Mac CI runner (isolated user)

Builds the fork's macOS release on this Mac without handing upstream code the admin account.

## Install and uninstall

```sh
sudo bash config/scripts/fork/mac-runner/setup-ci-user.sh --check      # what would change (no root needed)
sudo bash config/scripts/fork/mac-runner/setup-ci-user.sh              # install; safe to re-run
sudo bash config/scripts/fork/mac-runner/setup-ci-user.sh --uninstall  # remove everything, user included
bash config/scripts/fork/mac-runner/test-mac-runner.sh                 # sudo-free tests
```

Install also removes the old `m5-orca-fork` runner and ~/actions-runner-orca. Logs: /Users/orca-ci/logs/runner.log and ~/Library/Logs/orca-jit-minter.log.

## How it works

- `jit-minter.sh` (your LaunchAgent) mints a one-job JIT runner config with your gh login and drops it in /Users/orca-ci/inbox (mode 733: others can add files; only orca-ci can list or read them).
- `ci-runner-loop.sh` (LaunchDaemon as orca-ci, run from a root-owned copy) reads and deletes the config, runs one job, wipes _work, old _diag and TMPDIR, then waits for the next config.
- The workflow targets `[self-hosted, orca-fork-mac]`; Rust is installed per job under RUNNER_TEMP.

## Threat model

- Upstream code and install scripts run as orca-ci: a standard user with no password, no admin group, and no access to your home, gh token, ssh keys or keychain.
- orca-ci cannot edit its own entry point (root-owned) and holds no GitHub credential; its config registers one runner for one job.
- Every job starts from an empty _work, so one build cannot plant files for the next.
- Residual risk: a job can still use the machine CPU, network and the world-readable parts of the disk; fork PRs from outsiders need approval before they run.
- The JIT config file is mode 644 between the mv and the loop deleting it; the inbox hides its listing.
