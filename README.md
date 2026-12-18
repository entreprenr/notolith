# Notolith

Notolith is a desktop Markdown editor for local folders, built with Tauri.

## Feature highlights

- Offline editing across multiple libraries of plain Markdown files
- Live Markdown preview with a single-page or two-page reading layout
- Folders, tags, properties, note links and backlinks
- Library-wide search and replace
- Image and PDF viewing, plus PDF export for notes
- Optional Codex assistant with per-library access controls
- Optional read-only access to MCP servers for the Codex assistant

This is an initial development build. Start with a disposable copy of a library. Renames, moves, edits and confirmed deletions affect real files and can propagate through a sync client. Keep backups.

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

The locked `@openai/codex` package supplies the native runtime at build time. Keep optional dependencies enabled. Cargo stages both `codex` and its `codex-code-mode-host` helper. Tauri bundles them with the [Codex license and notice](src-tauri/licenses/codex). Unbundled development builds expect both executables beside Notolith. The Linux AppImage keeps them together in `usr/share/notolith` so that linuxdeploy preserves the original binaries. The macOS release runners install both Apple Silicon and Intel runtimes to support both build targets.

Only `esbuild` needs to run an install script. The project skips the `core-js` funding message. If pnpm still warns about `core-js` after an update, move `node_modules` aside and rerun `pnpm install --frozen-lockfile` to clear the cached warning.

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

Set `CHROME_PATH` to an existing Chrome executable to use that instead of downloading Chromium. Playwright supplies a test IPC bridge and two in-memory libraries. Rust tests operate on temporary directories. On Linux and macOS, the MCP test uses Python 3 to run [a local test server](tests/mcp-example.py). It checks the random code against the server log and verifies that writable and unmarked tools are blocked. Verify native file dialogs, permissions and window behavior on each shipping platform.

## Local data

Libraries contain UTF-8 Markdown files with optional YAML front matter and a top-level `Attachments` folder.

Notolith skips folders whose names start with a dot, such as `.obsidian` or `Projects/.cache`, at any depth. Their contents stay out of **All notes**, search and Attachments. A file like `.draft.md` in a visible folder still counts as a note. Deleting a parent folder also deletes its hidden contents, which are included in the confirmation counts.

In the sidebar, **All notes** lists only notes in the library root. Each folder or tag lists notes directly in that folder or explicitly tagged with its full path. For example, a note tagged only `Projects/Alpha` appears under **Alpha** and contributes to the counts for **Alpha**, **Projects** and **All notes**. Each count includes a note only once.

Right-click a note and choose **Add tag**, or use the tag button on the note. Enter the full path, such as `KB/Guides`, to show **Guides** under **KB**. Notolith stores tags in each note’s YAML front matter. Removing the last use of a tag removes it from the sidebar and tag suggestions. Existing folders and parents of other tags remain visible.

Right-click **All notes** or an existing folder and choose **Add folder** to create a directory on disk. Virtual tags cannot contain folders.

Page through the entire library in **All notes**. In a folder or tag, page turns stay within its direct matches. If there are none, Notolith opens the first child in sidebar order and repeats until it finds direct notes or reaches an empty leaf.

On Linux, Notolith uses the following files. Custom `XDG_CONFIG_HOME`, `XDG_DATA_HOME` and `XDG_CACHE_HOME` directories override `~/.config`, `~/.local/share` and `~/.cache` respectively.

| File | Contents |
| --- | --- |
| `~/.config/notolith/settings.json` | General settings, shortcuts, last library, update information and per-library preferences including reading positions, earmarks and assistant history |
| `~/.config/notolith/libraries.json` | Ordered list of library folders |
| `~/.local/share/notolith/drafts.json` | Pending Markdown edits and their original text, grouped by library and file |
| `~/.local/share/notolith/codex/` | Private Codex profile, separate from any existing CLI installation |
| `~/.cache/notolith/*.sqlite` | Rebuildable SQLite full-text search indexes, one per library |
| `~/.cache/notolith/WebKitCache/` and `~/.cache/notolith/CacheStorage/` | WebKit caches |

Close Notolith before clearing the cache or editing JSON files. Search indexes contain note text. Notolith rebuilds missing indexes on the next scan. Settings, drafts and recovery copies can contain private information and may remain on disk after removing a library.

## Optional assistant setup

Desktop builds include Codex. No separate client, server, API key or Node.js installation is needed to use it. You need internet access, a ChatGPT account with Codex access, a browser and an unlocked OS credential store.

By default, Notolith uses the model Codex recommends for your account and requests low reasoning effort. After signing in, choose **Model** and **Reasoning effort** under **Settings → AI integration**. These settings apply to all libraries, including chats with MCP servers. Codex supplies the available models and effort levels. If a choice becomes unavailable, Notolith falls back to the account’s recommended model or a supported effort. Choose **Default** to follow future changes.

1. Open **Settings → AI integration** and select **Sign in to ChatGPT**. Finish signing in with your browser and return to Notolith.
2. Check **Enable AI** for each library you want to share. Libraries start with AI disabled.
3. Open a library and choose **Ask your library** or press **Ctrl+K** (**Cmd+K** on macOS). Press **Enter** to send or **Shift+Enter** for a new line. Select a source below an answer to open it.

**Entire library** lets Codex list folders, search note text and paths, and read files on demand. This includes nested Markdown notes with front matter and current edits, plus files under the root `Attachments` folder. Codex can read UTF-8 text, common images and PDF pages. Other binary formats are listed by path. The usual library exclusions for dot folders and symlinks apply. Access is read-only.

Questions, the active note path, up to four recent exchanges from the same library and requested search results or file contents go to OpenAI. Switch **Entire library** to **Current note** before sending to restrict reads to that note and omit prior chat. Switching libraries or disabling AI stops a pending question. **Sign out** disconnects all libraries. Chat history stays in local settings.

Each library has one chat. Closing it keeps the conversation. New and saved answers display Markdown headings, lists, tables, quotes, code and web links. Questions and MCP result previews stay in plain text. Choose **Clear chat** (the trash icon beside the close button) and confirm to delete that library’s local history and stop any pending reply. Unsent text and other libraries’ chats stay intact. The next question starts without prior chat context.

### MCP servers

1. With the library open and AI enabled, go to **Settings → MCP servers**. Choose **Add Frankfurter** to try [public exchange rates](https://frankfurter.dev/mcp/) without an API key, or enter a name and an HTTPS MCP endpoint.
2. Select **Connect**. Complete browser sign-in if prompted. Codex handles OAuth for Notolith, so the consent screen may name Codex. Notolith checks which tools the server marks [read-only](https://modelcontextprotocol.io/specification/2025-11-25/schema#toolannotations). It excludes writable and unmarked tools and checks the list again for each question. Before each call, Notolith verifies that the tool is still marked read-only.
3. Open **Ask your library**. Leave Frankfurter checked and ask “Use Frankfurter to convert 100 EUR to CHF on 4 February 2025. Include the rate and date.” Codex can call the selected servers automatically while answering.
4. Expand the **MCP** line under the answer to inspect the result. For multiple calls, the summary shows a count and any failures. Expand it to see the individual calls, then expand a call to inspect its result. These entries come from Codex’s tool completion events. An answer alone does not confirm a lookup.

Connect only servers you trust. The server supplies the read-only label. Codex sends tool arguments automatically, which may share details from your question or library with that server. Tool results go to OpenAI. Notolith saves server URLs in settings and keeps result previews in local chat history. Keep secrets out of URLs. Codex uses the OS credential store for OAuth.

Uncheck a server in chat to leave it out of a question. **Disconnect** disables it for this library and **Remove** also deletes the saved entry. Revoke OAuth grants with the provider if needed. For local testing, use an HTTP endpoint on `localhost` or `stdio:NAME` for a trusted executable in the app data folder’s `servers` directory. A local executable runs with your user permissions.

## Direct distribution

The [desktop workflow](.github/workflows/desktop.yml) is paused on GitHub. To resume automatic checks and release builds, select **Actions → Desktop → Enable workflow**. Once enabled, it verifies Linux, Windows and macOS on pull requests, pushes to `main` or `master`, and pushes of `v*` tags. For a manual check, select **Run workflow** and choose a branch.

This repository uses Git’s **SHA-256 object format**. Both the `verify` and `draft` jobs require `actions/checkout@v7` so runners detect SHA-256 and initialize Git correctly before fetching the 64-character commit ID.

After verification, a matching `vX.Y.Z` tag builds a **draft** GitHub release with [tauri-action](https://github.com/tauri-apps/tauri-action). Use a protected `release` environment.

- Configure `TAURI_UPDATER_PUBLIC_KEY` as a variable and `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as secrets. Only release builds inject the public key and enable updater artifacts. Keep the private key outside the repository.
- Windows signing uses `WINDOWS_PFX` (base64) and `WINDOWS_PFX_PASSWORD`. Apple signing and notarisation use `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` and `APPLE_TEAM_ID`.
- Check the NSIS installer, notarised DMGs, AppImage and updater signatures. Inspect `latest.json` for every target, a matching version and version-specific HTTPS URLs. Test an upgrade from the last stable build before publishing the draft. Release links assume the `vX.Y.Z` tag convention.

The source is distributed under [GPL v3](LICENSE). Bundled Cormorant Garamond and Lora font notices are in [FONT-LICENSES.txt](public/FONT-LICENSES.txt). The binding artwork, typography and base styles come from the supplied design study.
