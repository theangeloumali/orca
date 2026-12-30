#!/usr/bin/env bash
# Run mid-merge from the repo root. Resolves every mechanical conflict of the fork's upstream sync
# and prints the paths still unmerged, one per line; those are the real code conflicts. Always exits 0.
set -euo pipefail

LOCALE_MERGE_CMD="${LOCALE_MERGE_CMD:-node config/scripts/locale-catalog/merge-locale-json.mjs}"
RATCHET_PRUNE_CMD="${RATCHET_PRUNE_CMD:-node config/scripts/static-analysis/ratchets/runtime-lifecycle/check-main-blocking-helper-ratchet.mjs --prune}"
RUNTIME_CATALOG_FIX_CMD="${RUNTIME_CATALOG_FIX_CMD:-node config/scripts/localization/catalog-validation/generate-runtime-required-english-catalog.mjs}"
PACKAGES_BUILD_CMD="${PACKAGES_BUILD_CMD:-node config/scripts/workspace-package-build/build-workspace-packages.mjs}"
BASELINE=config/main-blocking-helper-baseline.txt

read -r -a packages_cmd <<<"$PACKAGES_BUILD_CMD"
read -r -a locale_cmd <<<"$LOCALE_MERGE_CMD"
read -r -a prune_cmd <<<"$RATCHET_PRUNE_CMD"
read -r -a runtime_cmd <<<"$RUNTIME_CATALOG_FIX_CMD"

unmerged() { git diff --name-only --diff-filter=U; }

# The fork owns all of .github; upstream's CI is not ours to run. Also run last: the helpers below are upstream code.
restore_github() {
  git clean -fdxq -- .github
  git rm -rqf --ignore-unmatch .github
  if git cat-file -e HEAD:.github 2>/dev/null; then
    git checkout HEAD -- .github
  fi
}
restore_github

# Take whichever side exists (theirs first) and stage it; a deleted-on-both-ends path is removed.
take_either_side() {
  if git cat-file -e ":3:$1" 2>/dev/null; then
    git checkout --theirs -- "$1"
  elif git cat-file -e ":2:$1" 2>/dev/null; then
    git checkout --ours -- "$1"
  else
    git rm -qf -- "$1"
    return
  fi
  git add -- "$1"
}

desktop_catalog=src/renderer/src/i18n/en-runtime-required.json
mobile_catalog=mobile/src/i18n/en-runtime-required.json
# Generated, rewritten below; a conflict in one must not block its own regeneration.
for catalog in "$desktop_catalog" "$mobile_catalog"; do
  if unmerged | grep -qxF "$catalog"; then take_either_side "$catalog"; fi
done

# Locale catalogs conflict on most syncs; a failed merge leaves the file conflicted so it is listed.
# Deleted on the fork stays deleted; deleted upstream keeps the fork's file.
while IFS= read -r file; do
  if ! git cat-file -e ":2:$file" 2>/dev/null; then
    git rm -qf -- "$file"
  elif ! git cat-file -e ":3:$file" 2>/dev/null; then
    git checkout --ours -- "$file"
    git add -- "$file"
  elif "${locale_cmd[@]}" "$file" >&2; then
    git add -- "$file"
  fi
done < <(unmerged | grep -E '^(src/renderer|mobile)/src/i18n/locales/[^/]*\.json$' || true)

build_workspace_packages_for_repo_scripts() {
  pnpm_config_verify_deps_before_run=false "${packages_cmd[@]}" >&2 ||
    echo "workspace package build failed" >&2
}
if [ -z "$(unmerged | grep -vxF "$BASELINE" || true)" ]; then
  build_workspace_packages_for_repo_scripts
fi

# Baseline: one row per helper file at the higher count of the two sides, header from ours.
if unmerged | grep -qxF "$BASELINE"; then
  {
    { git show ":2:$BASELINE" 2>/dev/null || true; } | { grep '^#' || true; }
    { git show ":2:$BASELINE" 2>/dev/null || true; git show ":3:$BASELINE" 2>/dev/null || true; } |
      awk '!/^#/ && NF { if (!($2 in best) || $1 + 0 > best[$2]) { best[$2] = $1 + 0; row[$2] = $0 } }
           END { for (file in row) print row[file] }' | LC_ALL=C sort -k2,2
  } >"$BASELINE.union"
  mv "$BASELINE.union" "$BASELINE"
  # --prune crashes while a code file still holds conflict markers; the run is red then anyway.
  if [ -n "$(unmerged | grep -vxF "$BASELINE" || true)" ]; then
    git add -- "$BASELINE"
  elif "${prune_cmd[@]}" >&2; then
    git add -- "$BASELINE"
  fi
fi

# The generated runtime catalogs are regenerated, not merged, and need a conflict-free tree.
# A failed regeneration restores the committed catalog (never a stale one) and lists it as unresolved.
failed_catalogs=""
if [ -z "$(unmerged)" ]; then
  for surface in desktop mobile; do
    catalog="$desktop_catalog"
    if [ "$surface" = mobile ]; then catalog="$mobile_catalog"; fi
    if "${runtime_cmd[@]}" --fix --surface "$surface" >&2; then
      if [ -f "$catalog" ]; then git add -- "$catalog"; fi
    else
      echo "runtime catalog regeneration failed: $surface" >&2
      git checkout HEAD -- "$catalog" 2>/dev/null || git rm -qf --ignore-unmatch -- "$catalog"
      failed_catalogs="$failed_catalogs$catalog"$'\n'
    fi
  done
fi

restore_github

unmerged
printf '%s' "$failed_catalogs"
