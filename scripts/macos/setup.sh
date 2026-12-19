#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

tools="$PWD/.build-tools/macos"
mkdir -p "$tools/bin"
temporary=$(mktemp -d "$tools/setup.XXXXXXXX")
trap 'rm -rf -- "$temporary"' EXIT

download() {
    local url=$1 checksum=$2 file="$temporary/${1##*/}"
    curl --fail --location --retry 3 --output "$file" "$url"
    echo "$checksum  $file" | sha256sum --check
}

prepare_sdk() {
    local sdk="$temporary/MacOSX.sdk"
    mkdir -p "$sdk/usr/include"
    download https://github.com/apple-cross-toolchain/apple-sdk-gen/releases/download/0.0.5/stub-sdks-27.0.tar.zst \
        ab3cbd0d1c1f4435b3d69e1c70a2154ede8f1cc1c36a3570e8332a248c72c673
    local root=Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk
    tar xf "$temporary/stub-sdks-27.0.tar.zst" -C "$sdk" --strip-components=8 --wildcards \
        "$root/SDKSettings.json" "$root/usr/lib/*.tbd" "$root/System/Library/Frameworks/*.framework/*.tbd"
    SDKROOT="$sdk" bash scripts/macos/add-frameworks.sh

    # The generated C headers are incomplete. Use Zig's Darwin headers for the native dependencies.
    download https://ziglang.org/download/0.15.2/zig-x86_64-linux-0.15.2.tar.xz \
        02aa270f183da276e5b5920b1dac44a63f1a49e55050ebde3aecc9eb82f93239
    tar xf "$temporary/zig-x86_64-linux-0.15.2.tar.xz" -C "$sdk/usr/include" --strip-components=5 \
        zig-x86_64-linux-0.15.2/lib/libc/include/any-macos-any
    mv -T "$sdk" "$tools/MacOSX.sdk"
}

if [[ -z ${SDKROOT:-} && ! -d "$tools/MacOSX.sdk" ]]; then
    prepare_sdk
fi
if ! command -v rcodesign >/dev/null; then
    local_archive=apple-codesign-0.29.0-x86_64-unknown-linux-musl.tar.gz
    download "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/0.29.0/$local_archive" \
        dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002
    tar xf "$temporary/$local_archive" -C "$tools/bin" --strip-components=1 "${local_archive%.tar.gz}/rcodesign"
fi
if ! command -v dmg-packer >/dev/null; then
    GOBIN="$tools/bin" go install github.com/jetbrains/go-dmg-packer/cmd/dmg-packer@v0.1.0
fi
