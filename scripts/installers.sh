#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$PWD/.build-tools/bin:$HOME/.cargo/bin:$HOME/.local/share/pnpm:$PATH"
output="$PWD/src-tauri/target/release/bundle"
windows_target=x86_64-pc-windows-gnu
macos_targets=(aarch64-apple-darwin x86_64-apple-darwin)
macos_minimum=12.0

prepare_build() {
    local mode=$1
    local platforms=(--os=linux --cpu=x64) targets=()
    if [[ $mode != macos ]]; then
        platforms+=(--os=win32)
        targets+=("$windows_target")
    fi
    if [[ $mode != windows ]]; then
        platforms+=(--os=darwin --cpu=arm64)
        targets+=("${macos_targets[@]}")
        export PATH="$PWD/.build-tools/macos/bin:$PATH"
        bash scripts/macos/setup.sh
    fi
    pnpm exec rustup target add "${targets[@]}"
    if [[ $mode == all ]]; then
        bash scripts/appimage.sh build
    fi
    pnpm install --frozen-lockfile "${platforms[@]}"
    if [[ $mode != all ]]; then
        pnpm build
    fi
}

build_target() {
    local target=$1 format=$2
    shift 2
    local archive="target/sidecars/$target"
    local config
    config=$(cat <<JSON
{
    "build": { "beforeBuildCommand": "" },
    "bundle": {
        "targets": ["$format"],
        "macOS": { "minimumSystemVersion": "$macos_minimum" },
        "resources": { "licenses": "licenses", "$archive/vibe.zip": "target/sidecars/vibe.zip" }
    }
}
JSON
)
    NOTOLITH_ARCHIVE_DIR="$archive" pnpm tauri build --target "$target" "$@" --config "$config" -- --locked
}

build_windows() {
    build_target "$windows_target" nsis
    local filename="Notolith_${version}_x64-setup.exe"
    local installer="src-tauri/target/$windows_target/release/bundle/nsis/$filename"
    test -s "$installer"
    mkdir -p "$output/nsis"
    mv -T -- "$installer" "$output/nsis/$filename"
    echo "Built $output/nsis/$filename"
}

build_macos() (
    local target=$1
    local variable=${target^^}
    variable=${variable//-/_}
    export SDKROOT="${SDKROOT:-$PWD/.build-tools/macos/MacOSX.sdk}"
    export TARGET_CC=clang TARGET_CXX=clang++ TARGET_AR=llvm-ar TARGET_RANLIB=llvm-ranlib
    export "CARGO_TARGET_${variable}_LINKER=clang"
    export "CARGO_TARGET_${variable}_RUSTFLAGS=-C link-arg=--target=$target -C link-arg=-fuse-ld=lld"
    build_target "$target" dmg --no-bundle
    python3 scripts/macos/package.py "$target" "$output/dmg" "$version" "$macos_minimum"
)

case "${1:-}" in
    windows|macos|all) ;;
    *) echo "Usage: $0 {windows|macos|all}" >&2; exit 2 ;;
esac

mkdir -p src-tauri/target
exec 9>src-tauri/target/installers.lock
flock 9
version=$(python3 -c 'import tomllib; print(tomllib.load(open("src-tauri/Cargo.toml", "rb"))["package"]["version"])')
prepare_build "$1"
if [[ $1 != macos ]]; then
    build_windows
fi
if [[ $1 != windows ]]; then
    for target in "${macos_targets[@]}"; do
        build_macos "$target"
    done
fi
