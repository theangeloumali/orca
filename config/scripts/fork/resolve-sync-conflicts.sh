#!/usr/bin/env bash
# Run mid-merge from the repo root. Resolves every mechanical conflict of the fork's upstream sync
# and prints the paths still unmerged, one per line; those are the real code conflicts. Always exits 0.
set -euo pipefail

LOCALE_MERGE_CMD="${LOCALE_MERGE_CMD:-node config/scripts/locale-catalog/merge-locale-json.mjs}"
RATCHET_PRUNE_CMD="${RATCHET_PRUNE_CMD:-node config/scripts/static-analysis/ratchets/runtime-lifecycle/check-main-blocking-helper-ratchet.mjs --prune}"
RUNTIME_CATALOG_FIX_CMD="${RUNTIME_CATALOG_FIX_CMD:-node config/scripts/localization/catalog-validation/generate-runtime-required-english-catalog.mjs}"
BASELINE=config/main-blocking-helper-baseline.txt

read -r -a locale_cmd <<<"$LOCALE_MERGE_CMD"
read -r -a prune_cmd <<<"$RATCHET_PRUNE_CMD"
read -r -a runtime_cmd <<<"$RUNTIME_CATALOG_FIX_CMD"

unmerged() { git diff --name-only --diff-filter=U; }

# The fork owns all of .github; upstream's CI is not ours to run.
git rm -rqf --ignore-unmatch .github
if git cat-file -e HEAD:.github 2>/dev/null; then
  git checkout HEAD -- .github
fi

# Locale catalogs conflict on most syncs; a failed merge leaves the file conflicted so it is listed.
while IFS= read -r file; do
  if "${locale_cmd[@]}" "$file"; then
    git add -- "$file"
  fi
done < <(unmerged | grep -E '^src/renderer/src/i18n/locales/[^/]*\.json$' || true)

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
  elif "${prune_cmd[@]}"; then
    git add -- "$BASELINE"
  fi
fi

# The generated runtime catalogs are regenerated, not merged, and need a conflict-free tree.
if [ -z "$(unmerged)" ]; then
  for surface in desktop mobile; do
    "${runtime_cmd[@]}" --fix --surface "$surface" || echo "runtime catalog regeneration failed: $surface" >&2
  done
  for catalog in src/renderer/src/i18n/en-runtime-required.json mobile/src/i18n/en-runtime-required.json; do
    if [ -f "$catalog" ]; then git add -- "$catalog"; fi
  done
fi

unmerged
