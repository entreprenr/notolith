#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$PWD/.build-tools/bin:$HOME/.cargo/bin:$HOME/.local/share/pnpm:$PATH"

version=$(sed -n '/^\[package\]$/,/^\[/{s/^version = "\([^"]*\)"$/\1/p;}' src-tauri/Cargo.toml)
if [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.+-]+)?$ ]]; then
    echo "Invalid package version in src-tauri/Cargo.toml" >&2
    exit 1
fi

display_version=$version
if [[ $version =~ ^[0-9]+\.[0-9]+\.0$ ]]; then
    display_version=${version%.0}
fi
filename="Notolith-$display_version.AppImage"
output="$PWD/src-tauri/target/release/bundle/appimage"

build_appimage() {
    pnpm install --frozen-lockfile
    pnpm tauri build --bundles appimage
    shopt -s nullglob
    local bundles=("$output/Notolith_${version}_"*.AppImage)
    if (( ${#bundles[@]} != 1 )); then
        echo "Expected one AppImage for $version in $output" >&2
        exit 1
    fi
    chmod +x "${bundles[0]}"
    mv -T -- "${bundles[0]}" "$output/$filename"
    echo "Built $output/$filename"
}

copy_appimage() {
    if [[ ! -s "$output/$filename" ]]; then
        echo "Build $filename first." >&2
        exit 1
    fi
    local destination="$HOME/Applications/Notolith"
    mkdir -p "$destination"
    temporary=$(mktemp "$destination/.notolith.XXXXXXXX")
    trap 'rm -f -- "$temporary"' EXIT
    install -m 755 "$output/$filename" "$temporary"
    mv -T -- "$temporary" "$destination/$filename"
    trap - EXIT
    echo "Copied $destination/$filename"
}

case "${1:-}" in
    install)
        build_appimage
        copy_appimage
        ;;
    build) build_appimage ;;
    copy) copy_appimage ;;
    name) echo "$filename" ;;
    *) echo "Usage: $0 {install|build|copy|name}" >&2; exit 2 ;;
esac
