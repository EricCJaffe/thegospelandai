#!/usr/bin/env bash
# Vercel ignored-build step (vercel.json "ignoreCommand").
#
# Vercel's contract: exit 0 = SKIP this build, any other exit = BUILD.
# This script fails open: every error, missing variable or missing commit
# ends in "build". It only skips when it is sure.
#
# Why: about 19,000 Vercel deploys in 2026, mostly previews nobody opened.
# Preview builds are skipped when a push cannot change the app:
#
#   1. Production (VERCEL_ENV=production) always builds.
#   2. dependabot/* branches never get a preview (the old inline command).
#   3. A push that only merges the base branch into the PR branch is skipped
#      when the PR's own diff (against its merge-base) is identical to the last
#      deployed commit's. The base branch's changes are deployed on their own.
#   4. Otherwise, a push touching src/, app/ or public/ always builds.
#   5. A push whose every changed file is docs/**, *.md, tests/**,
#      supabase/tests/**, .github/** or changes/** is skipped.
#   6. Everything else builds.
#
# "Changed" means VERCEL_GIT_PREVIOUS_SHA (the last deployed commit on this
# branch) to VERCEL_GIT_COMMIT_SHA. With no previous deploy: build.
#
# Ports keep this file byte-identical; a repo whose default branch is not
# main sets VERCEL_IGNORE_BASE_BRANCH in Vercel.

BASE_BRANCH="${VERCEL_IGNORE_BASE_BRANCH:-main}"

build() { echo "vercel-ignore-build: BUILD ($1)"; exit 1; }
skip() { echo "vercel-ignore-build: SKIP ($1)"; exit 0; }

# Any unexpected failure builds. No `set -e`: each failure is handled.
trap 'build "unexpected error"' ERR

env_name="${VERCEL_ENV:-}"
ref="${VERCEL_GIT_COMMIT_REF:-}"
cur="${VERCEL_GIT_COMMIT_SHA:-}"
prev="${VERCEL_GIT_PREVIOUS_SHA:-}"

[ "$env_name" = "production" ] && build "production"
[ -n "$env_name" ] || build "VERCEL_ENV unset"

case "$ref" in
  dependabot/*) skip "dependabot branch: no preview build" ;;
esac

[ -n "$cur" ] || build "no VERCEL_GIT_COMMIT_SHA"
[ -n "$prev" ] || build "no previous deployment to compare"
[ "$prev" != "$cur" ] || build "same commit as the last deploy (redeploy)"

command -v git >/dev/null 2>&1 || build "git not available"
git rev-parse --verify --quiet "${cur}^{commit}" >/dev/null || build "current commit not in clone"

# Vercel's clone is shallow: try to deepen enough to see the previous deploy.
if ! git rev-parse --verify --quiet "${prev}^{commit}" >/dev/null; then
  timeout 30 git fetch --quiet --deepen=50 origin "$ref" >/dev/null 2>&1 || true
fi
git rev-parse --verify --quiet "${prev}^{commit}" >/dev/null || build "previous deploy commit not in clone"

# Fingerprint of a branch's own diff against its merge-base with $2.
own_diff_id() {
  local mb out
  mb=$(git merge-base "$2" "$1" 2>/dev/null) || return 1
  [ -n "$mb" ] || return 1
  out=$(git diff "$mb" "$1" 2>/dev/null | git patch-id --stable 2>/dev/null) || return 1
  printf '%s\n' "${out%% *}"
}

# 3. The current commit is a merge whose first parent IS the previous deploy;
#    the PR's own diff measured against the merged-in commit must not change.
is_base_merge_only() {
  local parents p1 p2 before after
  parents=$(git rev-list --parents -n 1 "$cur" 2>/dev/null) || return 1
  set -- $parents
  [ $# -eq 3 ] || return 1
  p1=$2; p2=$3
  [ "$p1" = "$(git rev-parse "${prev}^{commit}" 2>/dev/null)" ] || return 1
  # The merged-in commit must be on the base branch. Vercel's clone often lacks it:
  # fetch it best effort, and when it still cannot be seen, build (unsure = build).
  if ! git rev-parse --verify --quiet "origin/${BASE_BRANCH}^{commit}" >/dev/null; then
    timeout 30 git fetch --quiet --depth=100 origin \
      "+refs/heads/${BASE_BRANCH}:refs/remotes/origin/${BASE_BRANCH}" >/dev/null 2>&1 || true
  fi
  git rev-parse --verify --quiet "origin/${BASE_BRANCH}^{commit}" >/dev/null || return 1
  git merge-base --is-ancestor "$p2" "origin/$BASE_BRANCH" 2>/dev/null || return 1
  before=$(own_diff_id "$prev" "$p2") || return 1
  after=$(own_diff_id "$cur" "$p2") || return 1
  [ -n "$before" ] && [ "$before" = "$after" ]
}

if is_base_merge_only; then
  skip "push only merges $BASE_BRANCH; the PR's own diff is unchanged"
fi

changed=$(git diff --name-only "$prev" "$cur" 2>/dev/null) || build "cannot diff the push"
[ -n "$changed" ] || build "no changed files found"

all_skippable=1
while IFS= read -r f; do
  [ -n "$f" ] || continue
  case "$f" in
    src/*|app/*|public/*) build "touches app code: $f" ;;
  esac
  case "$f" in
    docs/*|tests/*|supabase/tests/*|.github/*|changes/*|*.md) ;;
    *) all_skippable=0 ;;
  esac
done <<EOF
$changed
EOF

[ "$all_skippable" -eq 1 ] && skip "only docs, tests, CI or changes files"
build "changes outside the skip list"
