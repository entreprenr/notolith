# Developing Notolith

[Quick start](../README.md#develop) · [Code map](architecture.md) · [Behavior](behavior.md) · [Issue tracker](https://github.com/entreprenr/notolith/issues)

Jump to [test data](#work-with-disposable-data), [automated checks](#automated-checks), [debugging](#debugging), [packaging](#build-a-desktop-package) or [releases](#versioning-and-releases).

## Set up a checkout

Use Git with SHA-256 repository support, Node.js 24, pnpm 10 (pinned in [package.json](../package.json)), stable Rust with Cargo and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). Windows builds use MSVC and WebView2. Install Xcode command line tools on macOS. On Ubuntu 24.04, install the following native build packages.

```sh
sudo apt-get update
sudo apt-get install build-essential dpkg-dev pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libssl-dev
```

Clone the repository if needed. Run the remaining commands from its root.

```sh
git clone https://github.com/entreprenr/notolith.git
cd notolith
```

Ordinary builds and offline tests do not fetch cloud clients. The desktop downloads each client on first connection. Keep the platform URLs and digests in [clients.json](../src-tauri/clients.json) in sync with the official npm Codex platform packages and the GitHub releases for [Vibe](https://github.com/mistralai/mistral-vibe/releases) and [ant](https://github.com/anthropics/anthropic-cli/releases).

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

Tauri starts Vite, builds the Rust application and opens a native window. Keep this command running for frontend hot reload and Rust rebuilds. `pnpm dev` alone starts the browser UI without native library access. On Linux, IntelliJ IDEA’s Shell Script plugin can run **Run Notolith** via [scripts/dev.sh](../scripts/dev.sh). This runs the frozen install and development command without replacing an installed AppImage.

## Work with disposable data

Development builds can use the same settings and real libraries as installed builds. Keep a backup and close other instances before testing file operations. On Linux, the following Bash example starts a separate profile with two small libraries. Run it in a dedicated shell after installing dependencies.

```sh
workspace="$(mktemp -d)"
export XDG_CONFIG_HOME="$workspace/config"
export XDG_DATA_HOME="$workspace/data"
export XDG_CACHE_HOME="$workspace/cache"
mkdir -p "$workspace/Notes/Team" "$workspace/Notes/Attachments" "$workspace/Other"
printf '# Start\n\n[[Team/Plan]]\n' > "$workspace/Notes/Home.md"
printf '%s\n' '---' 'tags: [Work/Next]' '---' '' '# Plan' '- [ ] Review' > "$workspace/Notes/Team/Plan.md"
printf 'Sample text\n' > "$workspace/Notes/Attachments/Example.txt"
printf '# Another library\n' > "$workspace/Other/Plan.md"
printf 'Test folders are under %s\n' "$workspace"
pnpm tauri dev
```

Register **Notes** and **Other** separately with **Settings → Libraries → Add library**. The parent contains app data and will be rejected. Reuse the shell for restarts. The directories remain for inspection after closing. XDG overrides do not isolate the OS credential store. Use a separate test account or keyring for authentication tests.

## Trace a change

- For a desk action, start with [commands.ts](../src/commands.ts), then follow the target through the sidebar, page or dialog to [store.ts](../src/store.ts). Check the focused row as well as the active note.
- Pass English UI labels to `t` and add translations to [de.ts](../src/de.ts), [fr.ts](../src/fr.ts) and [it.ts](../src/it.ts). Keep placeholders intact and use `countLabel` for singular and plural forms. Leave user content unchanged.
- For Markdown and metadata, compare the full original and saved bytes. Cover the byte order mark, CRLF, comments, unknown fields, aliases, duplicate filenames and heading or block anchors.
- For disk mutations, follow `invoke` to [main.rs](../src-tauri/src/main.rs) and [library.rs](../src-tauri/src/library.rs). Test a competing edit between preview and commit. Verify source files, destination paths, drafts and references independently.
- For a preference, check defaults, loading older JSON, validation, scope and restart. Exercise failed writes and switching libraries while a save is pending. Keep browser fixtures in [tests/desk.spec.ts](../tests/desk.spec.ts).

## Automated checks

Stop any dev server on port 1420. Playwright starts Vite with `--mode testdesk`. On Linux, **Verify** or [`./scripts/verify.sh`](../scripts/verify.sh) installs locked dependencies, runs the frontend, browser and Rust tests and builds the debug desktop app. It uses `CHROME_PATH`, an installed `google-chrome`, or Playwright Chromium in that order.

To run the checks individually, install Chromium once per Playwright version or set `CHROME_PATH` to an existing Chrome executable and skip the install line.

```sh
pnpm test
pnpm exec playwright install chromium
pnpm e2e
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm tauri build --debug --no-bundle -- --locked
```

| Check | What it exercises |
| --- | --- |
| `pnpm test` | Vitest tests under `src/` for note, path, link and replacement logic, settings, library tools, module names and packaging. The Linux installer fixtures use Python 3.11 or newer. |
| `pnpm e2e` | Playwright drives Chromium with a simulated Tauri IPC bridge, two default in-memory libraries, sample attachments and mock assistant responses. Session storage simulates native JSON files across reloads. |
| `pnpm build` | TypeScript checks source, tests and root configuration with strict and unused-symbol checks. Vite then builds `dist/`. |
| `cargo test --locked …` | Native tests with temporary directories, including file operations, indexing, settings, client installation and download errors, loopback provider APIs and MCP. Linux also covers profile and launcher handling. Unix MCP fixtures need Python 3. |
| `pnpm tauri build --debug --no-bundle` | Runs `pnpm build` and compiles an unbundled desktop executable under `src-tauri/target/debug/`. The local script reuses unchanged frontend assets. |

Run a narrower set while iterating. The following examples use test name or file filters.

```sh
pnpm exec vitest run src/model.test.ts src/settings.test.ts
pnpm exec playwright test tests/desk.spec.ts -g 'folder merge' --workers=1
cargo test --locked --manifest-path src-tauri/Cargo.toml library::tests
```

[Playwright configuration](../playwright.config.ts) uses two workers, a 15-second test timeout and a 1280×800 default viewport. For a failing case add `--headed`, `--debug` or `--trace on` to the focused Playwright command. Open a saved trace with `pnpm exec playwright show-trace path/to/trace.zip`. Use `pnpm exec prettier --check src tests/desk.spec.ts` to check frontend formatting and `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` for Rust.

### Native smoke tests

Playwright simulates the native boundary. Check these flows in a desktop build on each target platform.

Start the app with a saved off-center window and repeat with it maximized. Verify the centered 16:9 splash takes up 60% of the screen height where space permits, ignores dragging and resizing and remains visible for at least two seconds. On Windows, check that the artwork has square corners and no white border. Check that the desk restores its own bounds, including after unmaximizing, and can be moved and resized again. On Wayland the compositor chooses placement.

1. Add and reorder libraries, switch immediately after typing, restart and verify the draft or saved file, reading state and preferences in both libraries.
2. Move or resize the window with a note in edit mode. Verify the first drag on the sidebar divider resizes it and keeps the editor focused. Test the divider with the arrow keys. Check that the book switches to one page when the viewer becomes square. Narrow the window until the sidebar collapses at 680 pixels. Widen the window and restart to check the saved width. Check clips, fullscreen and title bar controls. In each interface language, switch between Modern palettes and Medieval in both appearances. Check that Gray preserves image and syntax colors and that the same note exports identically across palettes.
3. Edit a disposable file externally and watch the desk refresh. Make competing edits, inspect the paused draft, resolve each way and verify the recovery copy. Test a read-only file, a missing file and a duplicate destination.
4. Move a linked note and verify incoming and outgoing references. Check a folder merge with a collision and a deletion preview containing hidden files. Compare mtimes before and after a read-only rescan.
5. Exercise the folder picker, file reveal, external URLs, attachment opening and PDF save cancellation. Paste copied and cut files from the file manager. Verify that pasting a nested attachment keeps its path and file count, while an external file with the same name gets a new name. Drop files into rendered text and onto a selection. Check link positions, labels and timestamps.
   Insert a full-width image near the end of a long note. Check that it scrolls into view with the caret on the next line. Hover near the scrollbar and click 10 pixels to the right of the image. Verify that the editor selects the embed contents. Check [Ctrl+click and Alt+click](behavior.md#links-and-embeds) on images and links in both themes.
   Confirm that replacing a PDF prompts once and that an existing PDF is protected when you omit the extension. On Linux with Papers or Evince, check that the PDF opens at fit width.
   Close the app, move the disposable cache aside and reopen. Verify search rebuilds while preferences and drafts survive. Check that the Save dialog starts in the last successful PDF export folder.
6. In Medieval, put a checkbox list and a code block below a Markdown heading. Hover over a checkbox, then drag it vertically and sideways. Check that the pointing hand closes only during the drag, the task moves with its children before release and only a click toggles it. Click several lines in the editor and check that the caret follows the pointer. Drag across text and extend the selection with Shift+Up and Shift+Down. Check that the caret stays at the moving end and keeps its horizontal position across lines. Use Tab and Shift+Tab to nest and outdent a task. In code, both keys should preserve focus and selection. Toggle editing twice with Ctrl+E to check selection restoration. Press Escape to leave the editor.
7. Make two disposable notes read-only, edit both and switch to a third note. Restore access to one file during the retry period and verify it saves silently. After about 50 seconds, check that **Unsaved notes** lists only the other file. Test **Retry** and close the app during a new failure. Verify that **Close and keep drafts** restores the latest edit on restart.
8. Move and resize the window, quit and reopen. Repeat while maximized, then check **Restore**. Disconnect the original monitor or change scaling before relaunching and check all title bar buttons. On Linux, test X11 or XWayland and native Wayland separately. Expect the desktop to choose the position on native Wayland.
9. Open **Search** and drag its title, then drag the dimmed background. Both should move the entire window and keep Search open. Select text in the search field and check that the window stays put. Click the close button.

### Test assistant integrations

For the optional native client tests, fetch the matching archives. The first command checks cached files against the pinned digests before reusing them. The second runs with those archives and disposable profiles. The final command separately exercises live HTTPS downloads into a temporary cache.

```sh
node scripts/client-assets.mjs src-tauri/target/client-assets native
cargo test --locked --manifest-path src-tauri/Cargo.toml assistant:: -- --ignored --skip upstream_downloads
cargo test --locked --manifest-path src-tauri/Cargo.toml upstream_downloads -- --ignored
```

Check first connection, cancellation and retry, then restart and upgrade with the same cache. Verify that a healthy client works without contacting its download host. Simulate a missing upstream asset and a checksum mismatch. Verify that each shows an error without trying another source. Test each cloud provider with a disposable account and keyring. Select Mistral as default and override one library with Codex. Verify sign-in, cancellation, restart, source links, current-note scope and sign-out. Switch providers during a pending request. Check that the draft survives and previous exchanges stay with their original provider. For Mistral, check that a fresh cache extracts Vibe, the browser opens `auth.mistral.ai`, and a real chat can read a disposable note. Vibe sign-in and sign-out can affect an existing CLI login.

Open AI integration with all three accounts and a local Ollama server connected. Verify that each model list loads once and that the selections survive a restart. The native Mistral tests use a local server to check the workspace headers on model discovery and the selected ID on every chat request. Cover retired models, text-only results and separate billing and permission failures without spending credits.

The [Claude tests](../src-tauri/src/assistant/claude/tests.rs) run the downloaded `ant` against local OAuth and Messages endpoints. They cover a wrong callback state, cancellation, renewal, restart, sign-out, model pagination, mixed tool results and billing errors. For a manual check, use a disposable Claude Console workspace. Verify that the browser opens `platform.claude.com`, sign-in survives a restart and signing out leaves a separately installed CLI untouched. Live chat can incur charges.

The [Ollama tests](../src-tauri/src/assistant/ollama/tests.rs) use a loopback server and need no model installation. For a manual check, leave the suggested address in **AI integration** and choose **Connect to Ollama**. Refresh the list after a download. Try a model with tools and one without. Check that changing the port, stopping the server or removing a model never causes a cloud request. Test a note with unsaved edits and verify current-note isolation.

Test [AI actions](behavior.md#ai-actions) with a disposable note containing YAML and two spelling errors. Check the menu and shortcuts before setup, then connect a mock provider. Verify that neither action sends YAML, chat history or tools. For proofreading, apply one row, cancel and check the saved text. Repeat with Apply all and a file changed on disk during review.

Translate one occurrence of a repeated phrase with **Alt+Shift+T**, then **2**. Check that the provider receives only that phrase and German as the target. Repeat with a whole note from the sidebar. Verify one-step undo, cancellation and a late reply after an external edit.

Switch providers with chat open. Check the logos in the account rows, both provider selectors and the chat header in light and dark mode. Check that only the active conversation appears, then clear it and verify the other conversations after a restart. With a pending question, check the loading icon, reduced motion and cancellation.

The default Rust suite uses [a random-code stdio server](../tests/mcp-example.py) and [a loopback OAuth fixture](../tests/mcp-oauth.py) on Unix. These cover tool filtering, callback state, credential refresh, revocation and changing permissions without a real account. The separate opt-in test contacts public Frankfurter and Notion endpoints for a conversion and sign-in metadata.

```sh
cargo test --locked --manifest-path src-tauri/Cargo.toml public_servers -- --ignored
```

For a manual Linux test, use the disposable profile above. Copy the trusted example into its server directory with execute permission.

```sh
mkdir -p "$XDG_DATA_HOME/notolith/servers"
install -m 755 tests/mcp-example.py "$XDG_DATA_HOME/notolith/servers/codes"
```

Open the test library, enable AI, add `stdio:codes` in **Settings → MCP servers** and connect. Connection is independent of AI provider sign-in. For a live chat test, [sign in](behavior.md#ask-your-library), ask for a fresh code and compare the receipt with `servers/codes.log`. Uncheck the server, ask again and verify no new call. Test cancellation, disconnect and removal with disposable credentials. Never log real tokens.

Local server identifiers accept ASCII letters, digits and hyphens. The executable must be a regular file in the app data `servers` directory, with `.exe` on Windows. Symlinked launchers and symlinked server directories are rejected. Local processes run as the current user. For a local Streamable HTTP server, use `http://localhost` with the appropriate port and path. Remote connections require HTTPS.

## Debugging

| Symptom | Where to look |
| --- | --- |
| Linux reports a watch limit or Vite reports `ENOSPC` while watching files | IDEs and development servers share your inotify quota. Close unused projects or run `CHOKIDAR_USEPOLLING=1 pnpm tauri dev --no-watch`. Vite polls for changes. Restart the command after Rust edits. |
| Blank library picker in a browser | Launch `pnpm tauri dev` for native IPC. Use the Playwright fixture for simulated libraries. |
| Ctrl+Shift+I also opens the WebKit inspector on Linux | Debug builds enable developer tools. Check inline code formatting in a release build or the Playwright fixture. |
| Vite or Playwright cannot start | Free port 1420. Vite uses a strict port and Playwright owns its test server. |
| Cargo cannot stage ant | Check GitHub release access and the pinned target checksum. Verify that the system archive tool can extract the matching release. |
| AI client download fails | Check the official URL and digest in `src-tauri/clients.json`. If the provider moves or retires an archive, verify a replacement and update the pin in a new Notolith release. Check available space and executable permissions under the cache directory. |
| pnpm warns about `core-js` | Only `esbuild` is allowed to run install scripts. The project ignores the `core-js` funding script. For a stale warning after an upgrade, move `node_modules` aside and repeat the frozen install. |
| Settings fail to load or save | Read the reported pathname. Close all instances, back up [local data](architecture.md#local-storage) and check JSON validity, permissions and concurrent edits. Retry after fixing the cause. |
| A note is missing or autosave pauses | Check the registered root, extension, hidden ancestors, symlinks, UTF-8, YAML and file permissions. Compare disk contents with the saved base and draft before [resolving a conflict](behavior.md#autosave-and-conflicts). |
| Search appears stale | Check the active root and scan errors. Reopen the library. With the app closed, move the affected SQLite cache aside to test a clean rebuild. |
| Chat or a server is unavailable | Verify the active library’s AI permission, account, model discovery, unlocked credential store and tool annotations. Inspect the MCP receipt and reconnect if requested. |
| Ollama cannot connect or lists no models | Start the local service. Check `/api/version` and `/api/tags` on its loopback port. Finish downloading a local chat model, then use **Refresh models**. Cloud aliases and embedding models are excluded. |
| Claude signs in but chat fails | Check the selected workspace and its [API credits and spending limits](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage). See [Claude API errors](https://platform.claude.com/docs/en/api/errors) for permission, billing and rate limit failures. |
| Mistral signs in but chat fails | Check [Mistral API access](behavior.md#ask-your-library). HTTP 402 with code 2314 indicates no API budget. HTTP 403 indicates a permission or activation issue. Changing models cannot add API credits. |
| Mistral session fails to restore | With a disposable keyring and local OAuth issuer, test short-lived credentials, renewal and another restart. A temporary outage should allow **Retry** with the saved session. An invalid grant or missing session should offer sign-in directly. Check that cancelling model discovery during renewal lets Vibe save the replacement before exiting. |

Use the terminal running Tauri for native build errors and launcher diagnostics. For UI problems, inspect the development webview console and follow the command through the [component map](architecture.md#ui-map). A Rust failure can be narrowed with `RUST_BACKTRACE=1 cargo test --locked --manifest-path src-tauri/Cargo.toml -- --nocapture` in a POSIX shell.

## Build a desktop package

After [setting up the checkout](#set-up-a-checkout), run `pnpm tauri build` on the target platform. Output goes under `src-tauri/target/release/bundle/`. Look in `nsis/` for Windows, `dmg/` for macOS or `appimage/` for Linux. Follow the [installation steps](../README.md#install) with the local artifact. Local builds do not receive the release workflow’s signing configuration.

### Cross-build from Linux

On x64 Linux, use IntelliJ IDEA’s Shell Script configurations or run [installers.sh](../scripts/installers.sh) from the repository root. All paths below are relative to `src-tauri/target/release/bundle/`. These actions only generate files. They leave the installed app and GitHub releases untouched.

| Run configuration | Command | Output for version 1.0.4 |
| --- | --- | --- |
| **Build Windows Installer** | `./scripts/installers.sh windows` | `nsis/Notolith-1.0.4-x64-setup.exe` |
| **Build macOS Installer** | `./scripts/installers.sh macos` | Apple Silicon `dmg/Notolith-1.0.4-aarch64.dmg` and Intel `dmg/Notolith-1.0.4-x64.dmg` |
| **Build all** | `./scripts/installers.sh all` | Both rows above plus `appimage/Notolith-1.0.4-x64.AppImage` |

Start with the [checkout prerequisites](#set-up-a-checkout), Rust managed by rustup, Python 3.11+. For Windows add MinGW-w64 and NSIS 3. For macOS add Clang, LLVM, LLD, curl, zstd and Go 1.25+ (or install [dmg-packer](https://pkg.go.dev/github.com/jetbrains/go-dmg-packer) v0.1.0 on PATH). For example, on Ubuntu 26.04 install the extra tools for both builds with

```sh
sudo apt-get install gcc-mingw-w64-x86-64 nsis python3 clang llvm lld curl zstd golang-go
```

The first run adds the selected Rust targets and installs locked dependencies with pnpm. Allow several GB of free space. The [macOS setup script](../scripts/macos/setup.sh) caches the generated [apple-sdk-gen](https://github.com/apple-cross-toolchain/apple-sdk-gen) linker definitions, Zig Darwin C headers and packaging tools under `.build-tools/macos/`. It verifies the downloaded archives. Set `SDKROOT` to an absolute path to use an existing compatible macOS sysroot. The local DMGs target macOS 12 or later to support the Anthropic CLI.

Windows uses a per-user NSIS installer. Close the app, run a newer installer from the same account and follow the upgrade prompts. The installer detects the installed version and reuses its folder. Keep the product name, publisher, identifier and [install mode](../src-tauri/tauri.windows.conf.json) stable across versions. Test a real upgrade on Windows with a disposable library, including a custom install path, settings and shortcut checks.

Windows installers are unsigned. Each ad-hoc signed Mac app goes into both the DMG and an adjacent `.app.tar.gz` updater archive. These builds lack notarization. Before distributing a new toolchain or switching builders, check launch and upgrade on each target system, including Linux compatibility with the build host's system libraries.

### Linux AppImage workflow

Use **Install AppImage** in IntelliJ IDEA or [scripts/appimage.sh](../scripts/appimage.sh) from the project root.

| Command | Effect |
| --- | --- |
| `./scripts/appimage.sh name` | Print the filename for the Cargo version |
| `./scripts/appimage.sh build` | Build the release image in `src-tauri/target/release/bundle/appimage/` |
| `./scripts/appimage.sh copy` | Install the existing versioned build in `~/Applications/Notolith/` |
| `./scripts/appimage.sh install` | Build and then copy on success, keeping other versions intact |

The script checks dependencies and runs Cargo with incremental release compilation. TypeScript uses an incremental cache. Input and output fingerprints allow reuse of the frontend and image. Identical installations skip copying. Move `src-tauri/target/appimage-cache/` aside to force frontend and packaging work. When adding build inputs, review both fingerprint lists. The [Debian package lookup helper](../scripts/appimage-tools/dpkg-query) caches library ownership queries and delegates other requests to the system tool.

Check that the AppImage contains no provider binaries or Vibe archive. Use an isolated cache and exercise a real library read with the downloaded Code Mode host and no system Codex on `PATH`.

Launch the installed file once. For example, version `1.0.4` installs as `~/Applications/Notolith/Notolith-1.0.4-x64.AppImage`. Check these two files under `XDG_DATA_HOME` (default `~/.local/share`).

- `applications/com.entreprenr.notolith.desktop` for the executable path and `StartupWMClass=Notolith`
- `icons/hicolor/128x128/apps/com.entreprenr.notolith.png` for the icon referenced by the launcher

Tauri installs updates at the existing AppImage path. At startup, [desktop.rs](../src-tauri/src/desktop.rs) compares the embedded version with the standard filename. It renames an older filename without overwriting another file, refreshes the launcher and passes the resulting path to Tauri for subsequent updates and restarts. If launcher registration fails after a rename, it attempts to restore the old filename.

A newer version refreshes the entry. Launching the same version from a different location repairs its path. Older versions leave a newer launcher intact. GTK registers the matching application ID on the session bus, which can limit concurrent instances. Check the entry with `desktop-file-validate` and on X11 run `xprop WM_CLASS _GTK_APPLICATION_ID _NET_WM_ICON` and select the window. Verify grouping and the icon separately in GNOME.

## Versioning and releases

Set `[package].version` in [Cargo.toml](../src-tauri/Cargo.toml) to a stable three-part version, refresh [Cargo.lock](../src-tauri/Cargo.lock) with `cargo check --manifest-path src-tauri/Cargo.toml` and update the [release notes](release-notes.md). Commit and push to main. Both publishing commands require authenticated Git and GitHub CLI, Python 3.11+, a clean checkout matching GitHub main and an unused version. Both publish as **latest**.

| Action | Command | Effect |
| --- | --- | --- |
| Rehearse | `./scripts/release.sh --dry-run` | Run local checks, build six packages and inspect them. Leaves tags and releases untouched. |
| **Release all** (default) | `./scripts/release.sh` | Run the local checks and builds on x64 Linux, upload a draft, wait for Ubuntu signing and publish. |
| **Release via GitHub** | `./scripts/release.sh github` | Push a version tag, use GitHub's native verification and four builders, wait for signing and publish. |

**Local builds.** Install the [cross-build tools](#cross-build-from-linux), 7-Zip (`7z` or `7zz`) and rootless Podman. The script runs **Verify** plus the pinned Linux client tests. It checks installer integrity, Windows and Linux payloads, Mac versions and architectures, and matches each updater executable to its DMG. Use native checks for platform-sensitive changes. Linux cross-builds cannot test the Windows or Mac applications on their target systems.

Release builds use the same output paths as **Build all**. The release AppImage uses [Ubuntu 24.04](../scripts/appimage-tools/Containerfile) in a local container to preserve the published glibc baseline on newer hosts. The first run downloads the image and dependencies and compiles Rust from scratch. Later runs reuse the Podman image and `$XDG_CACHE_HOME/notolith-builds/<checkout>/ubuntu-24.04/`. To refresh the base and system packages run `podman build --pull=always --no-cache -t localhost/notolith-appimage:24.04 scripts/appimage-tools`. Development AppImages still use host libraries.

The script pushes an annotated `vX.Y.Z` tag containing a digest of the six packages, then uploads only those files to the draft. GitHub waits up to ten minutes for upload and verifies both the draft checksums and the downloaded bytes before signing. Keep the same commit on main until the tag passes planning.

**Native checks.** [Desktop](../.github/workflows/desktop.yml) checks ordinary main and master pushes on Ubuntu. New pushes supersede older branch and pull request runs. Pull requests and **Actions → Desktop → Run workflow** on a branch cover Ubuntu, Windows and macOS. Manual runs include pinned client tests. A plain version tag uses native builds and runs full verification unless a manual run already passed on main for that exact commit. Pushing a tag directly leaves the result in draft.

**Signing and recovery.** Both paths use the tag-only `release` environment's `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Keep an offline backup and the matching public key in tauri.conf.json. The job verifies all four version-bound signatures, writes `latest.json` and compares all 11 upload checksums. The script retries hosted runner allocation failures once. Other failures stop publication. Inspect the tag, run and draft before resuming. If a local upload stopped, upload the missing original files from the bundle folders and rerun the failed job. Only publish the matching draft after verification. Never replace a published release.

Check the public latest.json and downloads after publication. Test upgrades with disposable libraries, including disabled checks, invalid signatures, deferred installation, unsaved edits and restart.

## Licensing and credits

Notolith is distributed under [GPL v3](../LICENSE). Retain the [Codex license and notice](../src-tauri/licenses/codex/), the [Anthropic CLI licenses](../src-tauri/licenses/ant/) and the [Caveat, Cormorant Garamond, Lora and UnifrakturMaguntia font notices](../public/FONT-LICENSES.txt). The [local provider logos](../public/providers/) are from [Lobe Icons](https://github.com/lobehub/lobe-icons/tree/c71762f85b4eb965f369de91a1063cd5cebbd623/packages/static-svg/icons) under the [MIT license](../public/providers/LICENSE.txt). Codex uses the OpenAI knot (`openai.svg`), and the remaining icons use `mistral-color.svg`, `claude-color.svg` and `ollama.svg`. The original binding artwork, typography and base styles come from the supplied design study. The high-resolution binding adds fine detail sampled from an AI-enhanced crop of the original. The attachment header uses parchment from that enlarged binding.
