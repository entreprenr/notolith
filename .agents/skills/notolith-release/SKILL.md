---
name: notolith-release
description: Maintain the Notolith GitHub Actions workflow, build and verify desktop releases, troubleshoot Linux AppImage launchers and GNOME icons, and check updater artifacts and upgrades.
---

Check the release tag against the package version in `src-tauri/Cargo.toml` and verify that `src-tauri/Cargo.lock` is current. Keep Tauri and package.json free of duplicate version fields. Use `scripts/appimage.sh name` to check the Linux artifact name. Match the GitHub repository used by the updater endpoint, version links and release workflow.

## Hybrid releases and GitHub Actions

- Use **Verify** for local checks. For a non-publishing rehearsal on x64 Linux run `scripts/release.sh --dry-run`. Include rootless Podman, 7-Zip and the [cross-build prerequisites](../../../docs/development.md#cross-build-from-linux). Never run either publishing command as a test.
- For authorized publication on clean, pushed main, use **Release all** or `scripts/release.sh`. The script runs verification including the native Linux client tests, builds and checks all six packages and pushes an annotated tag binding their checksums. It uploads only those files to a draft. Ubuntu verifies the tagged digest, signs the updater files in the protected environment and validates all 11 uploads. The script publishes the verified draft. Keep private signing material in release secrets.
- For the native fallback use **Release via GitHub** or `scripts/release.sh github`. Ordinary version tags trigger parallel native packaging and verification. Reuse a successful manual Desktop run on main only for its exact commit. A direct tag push leaves a draft. Check the tag, Actions run and draft before resuming interrupted releases. Never change a published tag or package.
- Desktop verifies main and master pushes on Ubuntu. PRs and manual branch runs cover Ubuntu, Windows and macOS. Dispatch on a branch for native checks without packaging. Keep `actions/checkout@v7` for SHA-256 repositories. Preserve tag-only signing, digest verification and version checks when adjusting job conditions. Cancel superseded branch and PR runs only.

## Local installer builds on Linux

- From x64 Linux use **Build Windows Installer**, **Build macOS Installer** or **Build all**. The corresponding commands are `scripts/installers.sh windows`, `macos` and `all`. Check prerequisites in [development.md](../../../docs/development.md#cross-build-from-linux). Outputs are in `src-tauri/target/release/bundle/{nsis,dmg,appimage}`. Keep the combined build on `scripts/appimage.sh build` to avoid installing anything.
- Inspect each installer. The installers keep license notices and omit Codex, the Code Mode host, ant and the Vibe archive.
- Local Windows builds use MinGW. Check `WebView2Loader.dll` beside `notolith.exe`. Preserve the NSIS product, publisher and current-user scope across the local and native MSVC builds. Test upgrading from an earlier version in a custom install folder and verify the library and settings survive.
- Local DMGs use generated framework declarations, Zig Darwin headers, ad-hoc signing and dmg-packer. Keep the SDK inputs and supplemental imports in `scripts/macos/` in sync with Rust dependencies. Recheck the data fork checksum correction when updating the packer. Create each updater archive from the same signed app as its DMG. Check both with 7-Zip and verify the Applications link, executable modes, architecture and Info.plist. On each Mac, mount with hdiutil and test the installed app. Windows releases are unsigned and macOS releases are ad-hoc signed without notarization. Keep installation warnings current. All updates require version-bound signatures verified against the public key in tauri.conf.json.

## On-demand cloud clients

- Maintain the versioned platform URLs and digests in `src-tauri/clients.json`. Verify Codex npm SHA-512 values and GitHub release SHA-256 values for Vibe and ant. Keep licenses current. Run the optional client checks in [development.md](../../../docs/development.md#automated-checks) with disposable profiles.
- Test a fresh download, cancellation, a broken upstream URL, a bad checksum and a retry. Verify each valid client under `cache()/clients/<digest>` survives a Notolith upgrade without a download. Changing one client pin must leave the others alone.
- Local releases, manual verification and fresh native tag verification use `scripts/client-assets.mjs`. Recheck the pin before reusing a cached download. Use only the official URLs and verify that failures surface without trying another source. Keep all client archives out of Notolith releases.
- Verify sign-in without Codex on PATH. Keep `codex-code-mode-host` beside `codex` on every platform. Exercise library search and read through Code Mode with a disposable note. Direct tool calls alone can miss a broken helper.
- Check startup without system Vibe or Python on PATH. Test extraction with a clean cache and browser sign-in, cancellation, account restoration and sign-out with an isolated OS credential store. Vibe may share credentials with another installation. Verify the OAuth protocol and a disposable library read when upgrading the client.

- Test Claude sign-in with a temporary profile and no system `ant` on PATH. Check that the packaged app opens the Claude Console authorization page and cancels cleanly. A mock browser can check the URL prefix without recording OAuth parameters. Use a disposable local issuer for callback, renewal and sign-out checks. Keep the user's other CLI profiles untouched.

## Linux AppImage and GNOME

- Use **Run Notolith** for live development and **Install AppImage** to test the local release build. The latter runs `scripts/appimage.sh install`. It enables incremental Rust compilation and checks frontend and AppImage fingerprints under `src-tauri/target/appimage-cache/`. Include new build inputs in those checks. Release all and its dry run use `scripts/installers.sh release` to build the AppImage in a local Ubuntu 24.04 Podman container. Keep the isolated cache and check the glibc baseline before changing the base. Native GitHub builds use the normal Tauri workflow.
- When changing the Debian library lookup in `scripts/appimage-tools/`, compare the files and hashes under `Notolith.AppDir/usr/share/doc/` with a regular Tauri AppImage build. Keep the system query available for other requests.
- Keep `app.enableGTKAppId` enabled in `src-tauri/tauri.conf.json`. Match the identifier `com.entreprenr.notolith` to the desktop filename stem in `src-tauri/src/desktop.rs`. Set the window icon from `icons/128x128.png` and use `StartupWMClass=Notolith`.
- Run the packaged image with a disposable home and isolated XDG directories. Under `XDG_DATA_HOME` (default `~/.local/share`), validate `applications/com.entreprenr.notolith.desktop` with `desktop-file-validate`. Check that `Exec` launches the image and `Icon` points to the absolute path of `icons/hicolor/128x128/apps/com.entreprenr.notolith.png`. Test same-version repairs, moves and upgrades. On the first launch after an in-place update, verify that the standard AppImage filename, desktop Exec path and Tauri restart path all use the embedded version. Preserve custom names and occupied destinations. Check rollback if the desktop entry cannot be written. An older version must leave a newer launcher intact.
- Launch the packaged Linux build with isolated XDG config, data and cache directories. Check that the hashed SQLite indexes and both WebKit cache directories resolve under `$XDG_CACHE_HOME/notolith/`. Close the app, move the disposable cache aside and relaunch. Verify search, the restored library, preferences and drafts. Confirm the GNOME application ID is unchanged.
- On X11, run `xprop WM_CLASS _GTK_APPLICATION_ID _NET_WM_ICON` and select the visible window. Verify the class, GTK ID and 128×128 icon. Check the launcher and running window together in GNOME Shell when available. Distinguish Xvfb checks from visual verification on Wayland.

## Release checks

1. Run the checks in `docs/development.md`. Verify the Linux AppImage, Windows installer and macOS DMG on their target systems.
2. For a draft release, inspect latest.json. Check each platform and architecture, version-specific HTTPS URL and signature against the corresponding uploaded package. Keep private signing material in release secrets.
3. Test an upgrade from the preceding stable release when available with a disposable library. Cover offline checks, a bad signature, disabled updates, deferral, pending edits and relaunch. Confirm the installed version and restored library state.
4. Report which checks ran and what remains. Treat publication as a separate external action requiring authorization.
