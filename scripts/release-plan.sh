#!/usr/bin/env bash
set -euo pipefail

version=$(python3 -c 'import tomllib; print(tomllib.load(open("src-tauri/Cargo.toml", "rb"))["package"]["version"])')
[[ $GITHUB_REF == "refs/tags/v$version" && $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
    echo "Expected tag v$version" >&2
    exit 1
}

# A shallow checkout can point the local tag directly at the commit, losing its annotation.
git fetch --no-tags --depth=1 origin "+$GITHUB_REF:$GITHUB_REF"
commit=$(git rev-parse HEAD)
test "$(git rev-parse "$GITHUB_REF^{commit}")" = "$commit"
annotation=$(git for-each-ref --format='%(objecttype) %(subject)' "$GITHUB_REF")
if [[ $annotation == 'tag Notolith local packages '* ]]; then
    [[ $annotation =~ ^tag\ Notolith\ local\ packages\ sha256:([a-f0-9]{64})$ ]] || exit 1
    digest=${BASH_REMATCH[1]}
    test "$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)" = "$commit"
    echo "digest=$digest" >> "$GITHUB_OUTPUT"
else
    runs="repos/$GITHUB_REPOSITORY/actions/workflows/desktop.yml/runs"
    gh api "$runs?event=workflow_dispatch&branch=main&head_sha=$commit&status=success" \
        --jq '"verified=" + ((.total_count > 0) | tostring)' >> "$GITHUB_OUTPUT"
fi
