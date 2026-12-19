# Notolith

Notolith is a desktop Markdown editor for local folders, built with Tauri.

## Feature highlights

- Offline editing across multiple libraries of plain Markdown files
- Live Markdown preview with a single-page or two-page reading layout
- Folders, tags, properties, note links and backlinks
- Library-wide search and replace
- Image and PDF viewing, plus PDF export for notes
- Optional Codex assistant with per-library access controls
- Built-in MCP client with browser sign-in and read-only tools for chat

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

Set `CHROME_PATH` to an existing Chrome executable to use that instead of downloading Chromium. Playwright supplies a test IPC bridge and two in-memory libraries. Rust tests operate on temporary directories. On Linux and macOS the MCP tests use Python 3 to run [a local random-code server](tests/mcp-example.py) and [a loopback OAuth server](tests/mcp-oauth.py). They verify tool filtering, callback state, token refresh, remote token revocation and permission changes without an account. To separately check a live Frankfurter conversion and Notion’s public sign-in metadata, run `cargo test --locked --manifest-path src-tauri/Cargo.toml public_servers -- --ignored`. Verify native file dialogs, permissions and window behavior on each shipping platform.

## Local data

Libraries contain UTF-8 Markdown files with optional YAML front matter and a top-level `Attachments` folder.

Type `[[` to see Wikilink suggestions with each title followed by a dot and its file path. Click a link to a missing note to open **Add note** with the linked title and the source note’s folder. You can change both before choosing **Create note**. Notolith updates the clicked link as needed, preserving its alias and any heading or block reference. Cancelling leaves the link unchanged.

Notolith skips folders whose names start with a dot, such as `.obsidian` or `Projects/.cache`, at any depth. Their contents stay out of **All notes**, search and Attachments. A file like `.draft.md` in a visible folder still counts as a note. Deleting a parent folder also deletes its hidden contents, which are included in the confirmation counts.

In the sidebar, **All notes** lists only notes in the library root. Each folder or tag lists notes directly in that folder or explicitly tagged with its full path. For example, a note tagged only `Projects/Alpha` appears under **Alpha** and contributes to the counts for **Alpha**, **Projects** and **All notes**. Each count includes a note only once.

Right-click a note and choose **Add tag**, or use the tag button on the note. Enter the full path, such as `KB/Guides`, to show **Guides** under **KB**. Notolith stores tags in each note’s YAML front matter. Removing the last use of a tag removes it from the sidebar and tag suggestions. Existing folders and parents of other tags remain visible.

Right-click **All notes** or an existing folder and choose **Add folder** to create a directory on disk. Virtual tags cannot contain folders.

Folders and tags preserve spaces within each name. Notolith trims spaces around each `/` and matches names case-insensitively. `Sales & Marketing` and `Sales&Marketing` are separate branches. Existing tags keep their spelling, even if only one of those folders exists.

In **Add tag** and **Add note**, use the arrow keys to highlight a suggestion. Press **Tab** to fill in its path with a trailing slash, or **Enter** to add the tag. If you’ve typed part of a name without highlighting a suggestion, Tab completes the first match. For example, complete `Sales & Marketing/`, type `Knowledge Base` and press Enter to add only the child tag.

The current folder and tags already on the note appear with a trailing slash. Selecting one always fills in the prefix. The **Add note** dialog reserves three rows for tags and floats suggestions beside the input.

Renaming a folder in Notolith updates matching tags throughout the library, including notes stored elsewhere. For example, renaming the `Knowledge Base` subfolder to `KB` changes `Sales & Marketing/Knowledge Base/Test` to `Sales & Marketing/KB/Test`.

When you edit several names in a folder path, each renamed folder keeps all its contents. Changing `Research & Development/Knowledge Base` to `R&D/KB` also moves the parent’s own notes and other subfolders under `R&D`. Adding or removing path levels moves only the selected folder.

Nested tags follow the same rule. Renaming `Research & Development/Knowledge Base` to `R&D/KB` also changes the parent tag to `R&D`, `Research & Development/Lab` to `R&D/Lab`, and `Research & Development/Knowledge Base/Guide` to `R&D/KB/Guide`. Adding or removing levels moves only the selected tag and its children. Notolith asks before merging at any changed level, even when only the parent name already exists.

To combine two folders, rename one to the exact name of the other. For example, rename `Research & Development` to `R&D`, then choose **Merge folders**. **Cancel** returns to the name field without moving anything. Notolith combines matching subfolders, moves hidden items too, and removes the emptied source folder. If two files would share a path, the merge stops. Rename one of the conflicting files before trying again.

To combine tags, rename a tag to an existing tag’s name. Review the destination and affected note count, then choose **Merge tags** or **Cancel**. Child tags follow the renamed tag. If a note already has both `Research/KB` and `R&D/KB`, merging `Research` into `R&D` leaves one `R&D/KB` tag. Notes stay in their folders.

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

Questions, the active note path, up to four recent exchanges from the same library and requested search results or file contents go to OpenAI. Switch **Entire library** to **Current note** before sending to restrict reads to that note and omit prior chat. Switching libraries or disabling AI stops a pending question. **Sign out** signs out of ChatGPT for all libraries. MCP connections remain available. Chat history stays in local settings.

Each library has one chat. Closing it keeps the conversation. New and saved answers display Markdown headings, lists, tables, quotes, code and web links. Questions and MCP result previews stay in plain text. Choose **Clear chat** (the trash icon beside the close button) and confirm to delete that library’s local history and stop any pending reply. Unsent text and other libraries’ chats stay intact. The next question starts without prior chat context.

### MCP servers

Notolith manages MCP connections per library, independently of the AI provider. You can connect a server while signed out of ChatGPT. Changing models or signing back in to ChatGPT keeps the same connections. Codex is currently the only chat provider.

1. Open the library, check **Enable AI** under **Settings → AI integration**, then open **Settings → MCP servers**.
2. Choose **Add Frankfurter** for [public exchange rates](https://frankfurter.dev/mcp/), or enter a name and a Streamable HTTP endpoint such as `https://mcp.notion.com/mcp`.
3. Select **Connect**. If prompted, finish authorization in the browser. Notolith registers as **Notolith** with servers supporting OAuth dynamic client registration. It uses a temporary loopback callback and stores credentials in the OS credential store. Servers requiring a preassigned client ID or a hosted client metadata document are currently unsupported.
4. Sign in to ChatGPT to use **Ask your library**. Leave the server checked. For example, ask “Use Frankfurter to convert 100 EUR to CHF on 4 February 2025. Include the rate and date.” For Notion, create a page with a unique phrase and ask for the phrase by page title.
5. Expand the **MCP** line under the answer to inspect the tool name, status and result preview recorded by Notolith. Multiple calls share a summary. An answer alone does not confirm a lookup.

Notolith refreshes credentials when possible. If a server asks for authorization during chat, the other sources remain available. Reconnect in Settings to sign in again. Uncheck a server in chat to leave it out of a question. **Disconnect** disables the server and deletes its Notolith credentials for this library. **Remove** also deletes the saved entry. Both actions also ask the authorization server to revoke Notolith’s refresh and access tokens when it advertises an OAuth revocation endpoint. If the server lacks that endpoint or revocation cannot be confirmed, Notolith shows a warning. Check the service’s website to revoke any remaining access. The service decides whether revoking tokens also removes its authorization entry.

Connect only servers you trust. Notolith exposes only tools explicitly marked [read-only](https://modelcontextprotocol.io/specification/2025-11-25/schema#toolannotations) without a conflicting destructive hint. It checks the server’s declarations again before each call. The server supplies those hints. Tool calls run automatically and their arguments may include details from your question or library. OpenAI receives tool descriptions and results. Notolith saves URLs in settings and keeps previews in local chat history. Keep secrets out of URLs.

For local testing, use an HTTP endpoint on `localhost` or `stdio:NAME` for a trusted executable in the app data folder’s `servers` directory. A local executable runs with your user permissions.

## Direct distribution

The [desktop workflow](.github/workflows/desktop.yml) is paused on GitHub. To resume automatic checks and release builds, select **Actions → Desktop → Enable workflow**. Once enabled, it verifies Linux, Windows and macOS on pull requests, pushes to `main` or `master`, and pushes of `v*` tags. For a manual check, select **Run workflow** and choose a branch.

This repository uses Git’s **SHA-256 object format**. Both the `verify` and `draft` jobs require `actions/checkout@v7` so runners detect SHA-256 and initialize Git correctly before fetching the 64-character commit ID.

After verification, a matching `vX.Y.Z` tag builds a **draft** GitHub release with [tauri-action](https://github.com/tauri-apps/tauri-action). Use a protected `release` environment.

- Configure `TAURI_UPDATER_PUBLIC_KEY` as a variable and `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as secrets. Only release builds inject the public key and enable updater artifacts. Keep the private key outside the repository.
- Windows signing uses `WINDOWS_PFX` (base64) and `WINDOWS_PFX_PASSWORD`. Apple signing and notarisation use `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` and `APPLE_TEAM_ID`.
- Check the NSIS installer, notarised DMGs, AppImage and updater signatures. Inspect `latest.json` for every target, a matching version and version-specific HTTPS URLs. Test an upgrade from the last stable build before publishing the draft. Release links assume the `vX.Y.Z` tag convention.

The source is distributed under [GPL v3](LICENSE). Bundled Cormorant Garamond and Lora font notices are in [FONT-LICENSES.txt](public/FONT-LICENSES.txt). The binding artwork, typography and base styles come from the supplied design study.
