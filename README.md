# Notolith

Notolith is a Tauri desktop Markdown editor for local folders. Open a folder from **Settings → Libraries**. In landscape, a thin line separates the title from the note body on the left page, and the facing page shows the note's details. In a square or portrait window the details follow the note on a single page. Press **F1** for shortcuts.

Click a note to edit it in place. Up and Down reach every Markdown line, including blank lines and horizontal rules. Headings keep their size when their syntax appears. A list stays in source form while the caret is anywhere inside it. Click outside the note to restore formatting. The preview preserves single line breaks.

PDFs open at **Fit width**. Choose **Fit page** to see the entire page. Both modes update the zoom percentage as you resize the viewer or turn pages. Click the percentage to reset to **100%**, or use **−** and **+** to adjust zoom in 25-point steps.

This is an initial development build. Start with a disposable copy of a library. Renames, moves, edits and confirmed deletions affect real files and can propagate through a sync client. Folder deletion includes ignored and hidden files. Keep backups.

[Issues](https://github.com/entreprenr/notolith/issues) · [Releases](https://github.com/entreprenr/notolith/releases)

## Build and run

Install stable Rust with Cargo, Node.js 24, pnpm 10 and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). On Windows use MSVC and WebView2. On macOS install Xcode command line tools. For Ubuntu 24.04 install the following development packages.

```sh
sudo apt-get install build-essential dpkg-dev pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libssl-dev
```

Run from the project root.

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

On Linux, select **Run Notolith** in IntelliJ IDEA with the Shell Script plugin to run these commands. Leave it running while you edit. Vite updates the frontend as you save, and Tauri rebuilds and restarts the app after Rust changes. This skips AppImage packaging and leaves the installed version alone.

Use `pnpm tauri build --debug --no-bundle` for a local executable in `src-tauri/target/debug` or `pnpm tauri build` for a platform bundle under `src-tauri/target/release/bundle`. The Vite server on its own has no native library access.

## Linux AppImage

Run **Install AppImage** in IntelliJ IDEA with the Shell Script plugin, or run `./scripts/appimage.sh install` from the project root. It builds a release AppImage and copies it to `~/Applications/Notolith/`. A failed build leaves the installed version untouched. Other versions stay in place.

To run the steps separately, use `./scripts/appimage.sh build` to create the image in `src-tauri/target/release/bundle/appimage/` and `./scripts/appimage.sh copy` to install an existing build.

Local AppImage builds use incremental Rust and TypeScript compilation. The script checks dependencies and runs Cargo each time. It reuses the frontend and AppImage when their inputs and outputs still match, and skips copying an identical installation. To force a fresh frontend build and packaging step, delete `src-tauri/target/appimage-cache/` before running the configuration again.

Launch the installed file once, for example `~/Applications/Notolith/Notolith-0.1.AppImage`. Notolith registers a launcher at `~/.local/share/applications/com.entreprenr.notolith.desktop` and an icon under `~/.local/share/icons/hicolor/`. A custom `XDG_DATA_HOME` takes precedence. Launching a newer version refreshes the entry. Launching the same version from a new location updates its path. Running an older version leaves the newer launcher intact. The GTK application ID matches the launcher filename so GNOME can group windows and display the icon. GTK registers that ID on the session bus, which can limit the app to one running instance per session.

## Version

Edit only `[package].version` in [src-tauri/Cargo.toml](src-tauri/Cargo.toml). Build once and commit the updated `src-tauri/Cargo.lock` alongside it. Tauri reads the Cargo version directly. Use three components for Cargo and release tags, for example `0.1.0` and `v0.1.0`. AppImage filenames omit a zero patch number, so `0.1.0` becomes `Notolith-0.1.AppImage` and `0.1.1` becomes `Notolith-0.1.1.AppImage`.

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

On Linux, Notolith uses the following files. Custom `XDG_CONFIG_HOME`, `XDG_DATA_HOME` and `XDG_CACHE_HOME` directories override `~/.config`, `~/.local/share` and `~/.cache` respectively.

| File | Contents |
| --- | --- |
| `~/.config/notolith/settings.json` | General settings, shortcuts, last library, update information and per-library preferences including reading positions, earmarks and assistant history |
| `~/.config/notolith/libraries.json` | Ordered list of library folders |
| `~/.local/share/notolith/drafts.json` | Pending Markdown edits and their original text, grouped by library and file |
| `~/.cache/notolith/*.sqlite` | Rebuildable SQLite full-text search indexes, one per library |
| `~/.cache/notolith/WebKitCache/` and `~/.cache/notolith/CacheStorage/` | WebKit caches |

Close Notolith before clearing `~/.cache/notolith/`. On restart, Notolith recreates the WebKit caches and rebuilds each library’s search index when it scans the library. Indexes contain searchable note text. WebKit shares a base directory for persistent data and cache files, so the two cache entries under `~/.local/share/notolith/` are symbolic links. Cookies, drafts, recovery copies, Codex state and server launchers remain in the data directory.

Close Notolith before editing JSON by hand. These files can contain private information. The app writes them atomically with owner-only permissions on creation. Credentials stay in the OS credential store. Recovery copies remain Markdown files in the app data directory.

Missing configuration files start with defaults. Notolith reads settings and drafts from JSON only. It ignores old browser settings and the former library registry backup.

Removing a library leaves its folder intact. Private local data can remain after removal. A relocated library root is treated as a new location.

Edits are available in memory immediately. Notolith batches recovery drafts after 120 ms of inactivity or every 500 ms during continuous typing. It autosaves the Markdown file after a 450 ms pause. Closing the app or switching libraries flushes pending changes.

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

The [desktop workflow](.github/workflows/desktop.yml) verifies Linux, Windows and macOS on pull requests, pushes to `main` or `master`, and pushes of `v*` tags. To run the checks manually, select **Actions → Desktop → Run workflow** and choose a branch.

This repository uses Git’s **SHA-256 object format**. Both the `verify` and `draft` jobs require `actions/checkout@v7` so runners detect SHA-256 and initialize Git correctly before fetching the 64-character commit ID.

After verification, a matching `vX.Y.Z` tag builds a **draft** GitHub release with [tauri-action](https://github.com/tauri-apps/tauri-action). Use a protected `release` environment.

- Configure `TAURI_UPDATER_PUBLIC_KEY` as a variable and `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as secrets. Only release builds inject the public key and enable updater artifacts. Keep the private key outside the repository.
- Windows signing uses `WINDOWS_PFX` (base64) and `WINDOWS_PFX_PASSWORD`. Apple signing and notarisation use `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` and `APPLE_TEAM_ID`.
- Check the NSIS installer, notarised DMGs, AppImage and updater signatures. Inspect `latest.json` for every target, a matching version and version-specific HTTPS URLs. Test an upgrade from the last stable build before publishing the draft. Release links assume the `vX.Y.Z` tag convention.

The source is distributed under [GPL v3](LICENSE). Bundled Cormorant Garamond and Lora font notices are in [FONT-LICENSES.txt](public/FONT-LICENSES.txt). The binding artwork, typography and base styles come from the supplied design study.
