---
name: notolith-release
description: Maintain the Notolith GitHub Actions workflow, build and verify desktop releases, troubleshoot Linux AppImage launchers and GNOME icons, and check updater artifacts and upgrades.
---

Check the release tag against the package version in `src-tauri/Cargo.toml` and verify that `src-tauri/Cargo.lock` is current. Keep Tauri and package.json free of duplicate version fields. Use `scripts/appimage.sh name` to check the Linux artifact name. Match the GitHub repository used by the updater endpoint, version links and release workflow.

## GitHub Actions

- The Desktop workflow is paused on GitHub. Leave it disabled until the user requests reactivation. When enabled, it verifies pull requests, pushes to `main` or `master`, and pushes of `v*` tags. Keep manual runs available through `workflow_dispatch`.
- Notolith uses Git’s SHA-256 object format. Use `actions/checkout@v7` in both `verify` and `draft` so runners detect the format and initialize Git correctly. With v4, fetching a 64-character commit ID failed with `couldn’t find remote ref`.
- For verification alone, select **Actions → Desktop → Run workflow** and choose a branch. This runs `verify` on Ubuntu, Windows and macOS and skips `draft`.
- A `v*` tag triggers verification. The `draft` job requires successful verification and a tag matching the Cargo version exactly, such as `v0.1.0` for `0.1.0`. A manual run targeting a version tag can also start the release job.

## Local installer builds on Linux

- From x64 Linux use **Build Windows Installer**, **Build macOS Installer** or **Build all**. The corresponding commands are `scripts/installers.sh windows`, `macos` and `all`. Check prerequisites in [development.md](../../../docs/development.md#cross-build-from-linux). Outputs are in `src-tauri/target/release/bundle/{nsis,dmg,appimage}`. Keep the combined build on `scripts/appimage.sh build` to avoid installing anything.
- Use the locked cross-platform pnpm install and separate `target/sidecars/<target>/` caches for Vibe and ant. Check the actual Vibe ZIP digest inside each installer. Its destination stays `target/sidecars/vibe.zip`. Compare each packaged helper with the matching staged executable.
- Local Windows builds use MinGW and the x64 MSVC Codex distribution. Check `WebView2Loader.dll` beside `notolith.exe`. Preserve the NSIS product, publisher and current-user scope across the local and native MSVC builds. Test upgrading from an earlier version in a custom install folder and verify the library and settings survive.
- Local DMGs use generated framework declarations, Zig Darwin headers, ad-hoc signing and dmg-packer. Keep the SDK inputs and supplemental imports in `scripts/macos/` in sync with Rust dependencies. Recheck the data fork checksum correction when updating the packer. Test both images with 7-Zip and verify the Applications link, executable modes, architecture, Info.plist and original helper signatures. On each Mac, mount with hdiutil and test the installed app. Use native signing and notarization for release.

## Bundled Codex

- Install the locked pnpm dependencies including optional platform packages before Cargo tests. Keep Intel macOS support on Apple Silicon build hosts. When upgrading Codex, verify the bundled notices and test the App Server login and dynamic tool protocol.
- Verify sign-in on a machine without Codex on PATH. Keep `codex-code-mode-host` beside `codex` on every platform. Exercise library search and read through Code Mode with a disposable note. Direct tool calls alone can miss a broken helper. On Linux, keep both binaries under `usr/share/notolith` using `tauri.linux.conf.json`. linuxdeploy rewrites ELF files under `usr/bin` and `usr/lib` and can break these binaries. Compare both AppDir copies against `src-tauri/target/sidecars/` and check executable permissions.

## Bundled Mistral Vibe

- Pin the official Vibe App Server release and target archive digests in `scripts/stage-vibe.mjs`. Keep the ZIP intact with its licenses and Python runtime. Check `target/sidecars/vibe.zip` under the Tauri resource directory against the staged archive. In the Linux AppDir it lives under `usr/lib/Notolith/`.
- Check startup without system Vibe or Python on PATH. Test extraction with a clean cache and browser sign-in, cancellation, account restoration and sign-out with an isolated OS credential store. Vibe may share credentials with another installation. Verify the OAuth protocol and a disposable library read when upgrading the client.

## Bundled Anthropic CLI

- Keep the official release and platform digests in `scripts/stage-ant.mjs` in sync with the notices in `src-tauri/licenses/ant/`. Verify archive layout for each target. On Linux, check that the executable `usr/share/notolith/ant` in the AppDir matches the staged binary byte for byte.
- Test Claude sign-in with a temporary profile and no system `ant` on PATH. Check that the packaged app opens the Claude Console authorization page and cancels cleanly. A mock browser can check the URL prefix without recording OAuth parameters. Use a disposable local issuer for callback, renewal and sign-out checks. Keep the user's other CLI profiles untouched.

## Linux AppImage and GNOME

- Use **Run Notolith** for live development and **Install AppImage** to test the local release build. The latter runs `scripts/appimage.sh install`. It enables incremental Rust compilation and checks frontend and AppImage fingerprints under `src-tauri/target/appimage-cache/`. Include new build inputs in those checks. GitHub release builds use the normal Tauri workflow.
- When changing the Debian library lookup in `scripts/appimage-tools/`, compare the files and hashes under `Notolith.AppDir/usr/share/doc/` with a regular Tauri AppImage build. Keep the system query available for other requests.
- Keep `app.enableGTKAppId` enabled in `src-tauri/tauri.conf.json`. Match the identifier `com.entreprenr.notolith` to the desktop filename stem in `src-tauri/src/desktop.rs`. Set the window icon from `icons/128x128.png` and use `StartupWMClass=Notolith`.
- Run the packaged image with a disposable home and isolated XDG directories. Under `XDG_DATA_HOME` (default `~/.local/share`), validate `applications/com.entreprenr.notolith.desktop` with `desktop-file-validate`. Check that `Exec` launches the image and `Icon` points to the absolute path of `icons/hicolor/128x128/apps/com.entreprenr.notolith.png`. Test same-version repairs, moves and upgrades. An older version must leave a newer launcher intact.
- Launch the packaged Linux build with isolated XDG config, data and cache directories. Check that the hashed SQLite indexes and both WebKit cache directories resolve under `$XDG_CACHE_HOME/notolith/`. Close the app, move the disposable cache aside and relaunch. Verify search, the restored library, preferences and drafts. Confirm the GNOME application ID is unchanged.
- On X11, run `xprop WM_CLASS _GTK_APPLICATION_ID _NET_WM_ICON` and select the visible window. Verify the class, GTK ID and 128×128 icon. Check the launcher and running window together in GNOME Shell when available. Distinguish Xvfb checks from visual verification on Wayland.

## Release checks

1. Run the checks in `docs/development.md`. Verify the Linux AppImage, Windows installer and macOS DMG on their target systems.
2. For a draft release, inspect latest.json. Check each platform and architecture, version-specific HTTPS URL and signature against the corresponding uploaded package. Keep private signing material in release secrets.
3. Test an upgrade from the preceding stable release with a disposable library. Cover offline checks, a bad signature, disabled updates, deferral, pending edits and relaunch. Confirm the installed version and restored library state.
4. Report which checks ran and what remains. Treat publication as a separate external action requiring authorization.
