#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob inherit_errexit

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
cache="$PWD/src-tauri/target/appimage-cache"

fingerprint() {
    find -L "$@" -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum | sha256sum
}

frontend_inputs() {
    fingerprint src public tests index.html *.ts tsconfig*.json package.json pnpm-lock.yaml .env* scripts/appimage.sh
    node --version
    env -0 | sed -zn '/^VITE_\|^NODE_ENV=/p' | LC_ALL=C sort -z
}

build_frontend() {
    local inputs assets
    inputs=$(frontend_inputs | sha256sum)
    if [[ -s dist/index.html && -f "$cache/frontend" && $(<"$cache/frontend") == "$inputs $(fingerprint dist)" ]]; then
        echo "Reusing frontend"
        return
    fi
    pnpm build
    assets=$(fingerprint dist)
    echo "$inputs $assets" > "$cache/frontend"
}

bundle_inputs() {
    local file
    local inputs=(src-tauri/target/sidecars/{ant,codex,codex-code-mode-host,vibe.zip} src-tauri/licenses src-tauri/tauri*.conf.json src-tauri/icons src-tauri/Cargo.toml package.json pnpm-lock.yaml scripts/appimage*)
    for file in /var/lib/dpkg/status /etc/ld.so.cache; do
        if [[ -f "$file" ]]; then inputs+=("$file"); fi
    done
    fingerprint "${inputs[@]}"
}

bundle_appimage() (
    if command -v dpkg-query >/dev/null && [[ -x scripts/appimage-tools/dpkg-query ]]; then
        local owners
        owners=$(mktemp)
        trap 'rm -f -- "$owners"' EXIT
        if dpkg-query -S '*.so*' > "$owners"; then
            NOTOLITH_DPKG_QUERY=$(command -v dpkg-query)
            export NOTOLITH_DPKG_QUERY
            export NOTOLITH_LIBRARY_OWNERS="$owners"
            export PATH="$PWD/scripts/appimage-tools:$PATH"
        fi
    fi
    pnpm tauri bundle --bundles appimage
)

build_appimage() {
    pnpm install --frozen-lockfile
    mkdir -p "$cache"
    CARGO_PROFILE_RELEASE_INCREMENTAL=true pnpm tauri build --no-bundle \
        --config '{"build":{"beforeBuildCommand":"bash scripts/appimage.sh frontend"}}'

    local inputs artifacts
    local binary=src-tauri/target/release/notolith
    inputs=$(bundle_inputs)
    if [[ -f "$cache/bundle" && -x "$output/$filename" && -f "$binary" ]]; then
        artifacts=$(fingerprint "$binary" "$output/$filename")
        if [[ $(<"$cache/bundle") == "$inputs $artifacts" ]]; then
            echo "Reusing $output/$filename"
            return
        fi
    fi
    bundle_appimage
    local runtime="$output/Notolith.AppDir/usr/share/notolith" executable
    for executable in ant codex codex-code-mode-host; do
        if [[ ! -x "$runtime/$executable" ]] || ! cmp -s "src-tauri/target/sidecars/$executable" "$runtime/$executable"; then
            echo "The packaged $executable is missing or modified" >&2
            exit 1
        fi
    done
    if ! cmp -s src-tauri/target/sidecars/vibe.zip "$output/Notolith.AppDir/usr/lib/Notolith/target/sidecars/vibe.zip"; then
        echo "The packaged Vibe archive is missing or modified" >&2
        exit 1
    fi
    local bundles=("$output/Notolith_${version}_"*.AppImage)
    if (( ${#bundles[@]} != 1 )); then
        echo "Expected one AppImage for $version in $output" >&2
        exit 1
    fi
    chmod +x "${bundles[0]}"
    mv -T -- "${bundles[0]}" "$output/$filename"
    # Tauri patches the executable with the bundle type during packaging.
    artifacts=$(fingerprint "$binary" "$output/$filename")
    echo "$inputs $artifacts" > "$cache/bundle"
    echo "Built $output/$filename"
}

copy_appimage() {
    if [[ ! -s "$output/$filename" ]]; then
        echo "Build $filename first." >&2
        exit 1
    fi
    local destination="$HOME/Applications/Notolith"
    if [[ -x "$destination/$filename" && ! -L "$destination/$filename" ]] && cmp -s "$output/$filename" "$destination/$filename"; then
        echo "Already installed $destination/$filename"
        return
    fi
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
    frontend) build_frontend ;;
    copy) copy_appimage ;;
    name) echo "$filename" ;;
    *) echo "Usage: $0 {install|build|copy|name}" >&2; exit 2 ;;
esac
