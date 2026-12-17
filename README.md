# Notolith

Notolith is a Tauri desktop Markdown editor for local folders. Open a folder from **Settings → Libraries**. In landscape the facing page shows the note's details. In a square or portrait window the details follow the note on a single page. Press **F1** for shortcuts.

This is an initial development build. Start with a disposable copy of a library. Renames, moves, edits and confirmed deletions affect real files and can propagate through a sync client. Folder deletion includes ignored and hidden files. Keep backups.

[Specification](.agents/specs/initial-development/spec.md) · [Design study](.agents/specs/initial-development/mockup.html) · [Issues](https://github.com/entreprenr/notolith/issues) · [Releases](https://github.com/entreprenr/notolith/releases)

## Build and run

Install stable Rust with Cargo, Node.js 24, pnpm 10 and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). On Windows use MSVC and WebView2. On macOS install Xcode command line tools. For Ubuntu 24.04 install the following development packages.

```sh
sudo apt-get install build-essential pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libssl-dev
```

Run from the project root.

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

Use `pnpm tauri build --debug --no-bundle` for a local executable in `src-tauri/target/debug` or `pnpm tauri build` for a platform bundle under `src-tauri/target/release/bundle`. The Vite server on its own has no native library access.

## Checks

```sh
pnpm test
pnpm build
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm exec playwright install chromium
pnpm e2e
```

Set `CHROME_PATH` to an existing Chrome executable to use that instead of downloading Chromium. Playwright supplies a test IPC bridge and two in-memory libraries. Rust tests operate on temporary directories. Verify native file dialogs, permissions and window behavior on each shipping platform. See [the checklist](.agents/specs/initial-development/plan.md) for verification status.

## Local data

Notes are UTF-8 Markdown files. Keep attachments in the top-level `Attachments` folder. Folder chips come from paths. Adding a manual tag or property writes YAML front matter. The library contains no Notolith database.

The application identifier is `com.entreprenr.notolith`. The native app data directory contains the folder registry, per-library SQLite indexes and private recovery files. Webview storage holds preferences, history, reading positions and pending drafts keyed by the canonical library path. Removing a library leaves its folder intact. Private local data can remain after removal. A relocated library root is treated as a new location.

Notolith checks the last loaded content before saving. If the disk and draft diverge, cancel to pause autosave or choose the version to keep. A recovery copy is retained before either version is discarded. Multi-file changes can partially succeed. Review reported paths before retrying. The app does not provide distributed locks or merge concurrent offline edits.

## Optional assistant and team setup

Reading and writing work without an account. AI starts off in every new library. The experimental integration requires a compatible `codex` executable on the desktop application's PATH, Codex App Server and a working OS keyring. Notolith starts it with a dedicated Codex home, separate from IDE credentials.

1. Each teammate configures their cloud storage and opens the locally available team folder. Local paths may differ. Let sync complete before opening files.
2. Confirm that the provider and data handling terms permit sharing the intended content. Under **Settings → AI integration**, connect an individual Codex subscription through the browser. Enable AI only for the permitted library.
3. In **MCP servers**, choose the open team library. Enter the name and the HTTPS Streamable HTTP endpoint supplied by your administrator. For example, `https://knowledge.example.org/mcp` is a placeholder. Choose **Connect** and complete the server's own OAuth flow. Repeat for each approved server.
4. For a trusted local stdio service, place an executable launcher at `servers/<id>` in the native app data directory, with `.exe` on Windows. Register `stdio:<id>`. IDs accept letters, digits and hyphens. The launcher supplies any arguments. A local executable runs with the user's OS permissions.
5. In **Ask your library**, choose the current note or the library and narrow the enabled sources. A question can send matching text, note paths, recent exchanges and tool results to Codex. Use read-only endpoints that enforce employee permissions. Treat answers as suggestions and verify the linked sources. Disconnecting in Notolith disables use of that source. Revoke grants at the service when offboarding.

Test two users on disposable synced folders first. Check conflict copies, permissions, source isolation and access revocation. Previously synced files, cached indexes and history may remain on each device.

## Direct distribution

The [desktop workflow](.github/workflows/desktop.yml) tests Linux, Windows and macOS. A matching `vX.Y.Z` tag builds a **draft** GitHub release with [tauri-action](https://github.com/tauri-apps/tauri-action). Use a protected `release` environment. Keep the version in package.json, Cargo.toml, Cargo.lock and tauri.conf.json aligned.

- Configure `TAURI_UPDATER_PUBLIC_KEY` as a variable and `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as secrets. Only release builds inject the public key and enable updater artifacts. Keep the private key outside the repository.
- Windows signing uses `WINDOWS_PFX` (base64) and `WINDOWS_PFX_PASSWORD`. Apple signing and notarisation use `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` and `APPLE_TEAM_ID`.
- Check the NSIS installer, notarised DMGs, AppImage and updater signatures. Inspect `latest.json` for every target, a matching version and version-specific HTTPS URLs. Test an upgrade from the last stable build before publishing the draft. Release links assume the `vX.Y.Z` tag convention.

The source is distributed under [GPL v3](LICENSE). Bundled Cormorant Garamond and Lora font notices are in [FONT-LICENSES.txt](public/FONT-LICENSES.txt). The binding artwork, typography and base styles come from the supplied design study.
