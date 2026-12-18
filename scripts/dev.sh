#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$PWD/.build-tools/bin:$HOME/.cargo/bin:$HOME/.local/share/pnpm:$PATH"
pnpm install --frozen-lockfile
exec pnpm tauri dev
