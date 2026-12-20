#!/usr/bin/env bash
set -euo pipefail

target=$1
bundle="src-tauri/target/$target/release/bundle"
name="Notolith-${GITHUB_REF_NAME#v}"
mkdir -p packages
case "$target" in
    x86_64-unknown-linux-gnu)
        cp "$bundle"/appimage/*.AppImage "packages/$name-x64.AppImage"
        ;;
    x86_64-pc-windows-msvc)
        cp "$bundle"/nsis/*-setup.exe "packages/$name-x64-setup.exe"
        ;;
    *-apple-darwin)
        architecture=aarch64
        if [[ $target == x86_64-* ]]; then architecture=x64; fi
        codesign --verify --deep --strict "$bundle/macos/Notolith.app"
        hdiutil verify "$bundle"/dmg/*.dmg
        cp "$bundle"/dmg/*.dmg "packages/$name-$architecture.dmg"
        tar -czf "packages/$name-$architecture.app.tar.gz" -C "$bundle/macos" Notolith.app
        ;;
    *) exit 1 ;;
esac
