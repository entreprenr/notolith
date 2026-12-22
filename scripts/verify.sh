#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/.build-tools/bin:$HOME/.cargo/bin:$HOME/.local/share/pnpm:$PATH"

case ${1:-} in
    ''|release) ;;
    *) echo "Usage: $0 [release]" >&2; exit 2 ;;
esac

pnpm install --frozen-lockfile
pnpm test
if [[ -z ${CHROME_PATH:-} ]]; then
    if command -v google-chrome >/dev/null; then
        CHROME_PATH=$(command -v google-chrome)
        export CHROME_PATH
    else
        pnpm exec playwright install chromium
    fi
fi
pnpm e2e
pnpm exec cargo test --locked --manifest-path src-tauri/Cargo.toml
if [[ ${1:-} == release ]]; then
    node scripts/client-assets.mjs src-tauri/target/client-assets native
    pnpm exec cargo test --locked --manifest-path src-tauri/Cargo.toml assistant:: -- --ignored --skip upstream_downloads
fi
pnpm tauri build --debug --no-bundle \
    --config '{"build":{"beforeBuildCommand":"bash scripts/appimage.sh frontend"}}' -- --locked
