#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
repository=entreprenr/notolith
version=$(sed -n '/^\[package\]$/,/^\[/{s/^version = "\([^"]*\)"$/\1/p;}' src-tauri/Cargo.toml)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Expected a stable Cargo version" >&2; exit 1; }
tag="v$version"
export GH_REPO="$repository"
releases=$(gh api --paginate "repos/$repository/releases" --jq '.[].tag_name')
if grep -Fxq "$tag" <<< "$releases"; then
    echo "Release $tag already exists" >&2
    exit 1
fi
commit=$(git rev-parse HEAD)
if [[ -n $(git status --porcelain) || $commit != "$(gh api "repos/$repository/commits/main" --jq .sha)" ]]; then
    echo "Commit and push your changes to main before releasing" >&2
    exit 1
fi
test "$(gh api "repos/$repository/actions/workflows/desktop.yml" --jq .state)" = active || { echo "Enable Desktop first" >&2; exit 1; }
remote="https://github.com/$repository.git"
tags=$(git ls-remote "$remote" "refs/tags/$tag")
[[ -z $tags ]] || { echo "Tag $tag already exists" >&2; exit 1; }
git push "$remote" "$commit:refs/tags/$tag"
for attempt in {1..30}; do
    run=$(gh api "repos/$repository/actions/workflows/desktop.yml/runs?event=push&head_sha=$commit" --jq ".workflow_runs[] | select(.head_branch == \"$tag\") | .id" | head -n 1)
    if [[ -n $run ]]; then
        gh run watch "$run" --exit-status --interval 30
        test "$(gh release view "$tag" --json isDraft --jq .isDraft)" = true
        gh release edit "$tag" --draft=false --latest
        exit 0
    fi
    sleep 5
done
echo "No Desktop run found for $tag. Check GitHub Actions." >&2
exit 1
