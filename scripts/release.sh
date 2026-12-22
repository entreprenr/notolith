#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/.build-tools/bin:$HOME/.cargo/bin:$HOME/.local/share/pnpm:$PATH"
export GH_REPO=entreprenr/notolith
remote="https://github.com/$GH_REPO.git"
api="repos/$GH_REPO"
version=$(sed -n '/^\[package\]$/,/^\[/{s/^version = "\([^"]*\)"$/\1/p;}' src-tauri/Cargo.toml)
tag="v$version"
mode=${1-local}

fail() {
    echo "$*" >&2
    exit 1
}

check_main() {
    local main changes
    main=$(gh api "$api/commits/main" --jq .sha)
    changes=$(git status --porcelain)
    if [[ -n $changes || $commit != "$main" || $commit != "$(git rev-parse HEAD)" ]]; then
        fail "Commit and push your changes to main before releasing"
    fi
}

preflight() {
    local releases tags
    releases=$(gh api --paginate "$api/releases" --jq '.[].tag_name')
    if grep -Fxq "$tag" <<< "$releases"; then
        fail "Release $tag already exists"
    fi
    commit=$(git rev-parse HEAD)
    check_main
    [[ $(gh api "$api/actions/workflows/desktop.yml" --jq .state) == active ]] || fail "Enable Desktop first"
    tags=$(git ls-remote "$remote" "refs/tags/$tag")
    [[ -z $tags ]] || fail "Tag $tag already exists"
}

build_local() {
    bash scripts/verify.sh release
    bash scripts/installers.sh release
    packages=$(mktemp -d src-tauri/target/packages.XXXXXXXX)
    trap 'rm -rf -- "$packages"' EXIT
    digest=$(python3 scripts/release_assets.py stage "$packages")
    [[ $digest =~ ^[a-f0-9]{64}$ ]] || fail "Missing package digest"
}

start_release() {
    if [[ $mode == github ]]; then
        git push "$remote" "$commit:refs/tags/$tag"
    else
        check_main
        git tag -a "$tag" "$commit" -m "Notolith local packages sha256:$digest"
        git push "$remote" "refs/tags/$tag"
        gh release create "$tag" --verify-tag --draft --title "Notolith $version" \
            --notes-file docs/release-notes.md "$packages"/*
    fi
}

find_run() {
    local runs="$api/actions/workflows/desktop.yml/runs?event=push&head_sha=$commit"
    for _ in {1..30}; do
        run=$(gh api "$runs" --jq ".workflow_runs[] | select(.head_branch == \"$tag\") | .id")
        if [[ $run =~ ^[0-9]+$ ]]; then return; fi
        sleep 5
    done
    fail "Could not identify the Desktop run for $tag. Check GitHub Actions."
}

retry_capacity_failure() {
    local jobs annotations previous
    jobs=$(gh api "$api/actions/runs/$run/jobs" --jq '.jobs[] | select(.conclusion == "cancelled" or .conclusion == "failure") | .id')
    [[ -n $jobs ]] || fail "Desktop did not finish successfully"
    for job in $jobs; do
        annotations=$(gh api "$api/check-runs/$job/annotations" --jq '.[].message')
        [[ $annotations == *"job was not acquired by Runner of type hosted"* ]] || fail "Check Desktop job $job"
    done
    previous=$(gh api "$api/actions/runs/$run" --jq .run_attempt)
    echo "Retrying jobs that could not acquire a hosted runner"
    if [[ $jobs == *$'\n'* ]]; then
        gh run rerun "$run" --failed
    else
        gh run rerun --job "$jobs"
    fi
    for _ in {1..30}; do
        sleep 5
        if [[ $(gh api "$api/actions/runs/$run" --jq .run_attempt) -gt $previous ]]; then return; fi
    done
    fail "Retry did not start. Check GitHub Actions."
}

[[ $# -le 1 && $mode =~ ^(local|github|--dry-run)$ ]] || fail "Usage: $0 [local|github|--dry-run]"
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Expected a stable Cargo version"
digest=''
if [[ $mode != --dry-run ]]; then preflight; fi
if [[ $mode != github ]]; then build_local; fi
if [[ $mode == --dry-run ]]; then
    echo "Verified local packages for $tag ($digest). No release created."
    exit 0
fi

start_release
find_run
if ! gh run watch "$run" --exit-status --interval 15; then
    retry_capacity_failure
    gh run watch "$run" --exit-status --interval 15
fi
python3 scripts/release_assets.py check-draft "$digest"
gh release edit "$tag" --draft=false --latest
