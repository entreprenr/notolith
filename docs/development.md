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

- For a desk action, start with [commands.ts](../src/commands.ts), then follow the target through the sidebar, page or dialog to [store.ts](../src/store.ts). Check the focused row as well as the active note. Add German labels to [de.ts](../src/de.ts).
- For Markdown and metadata, compare the full original and saved bytes. Cover the byte order mark, CRLF, comments, unknown fields, aliases, duplicate filenames and heading or block anchors.
- For disk mutations, follow `invoke` to [main.rs](../src-tauri/src/main.rs) and [library.rs](../src-tauri/src/library.rs). Test a competing edit between preview and commit. Verify source files, destination paths, drafts and references independently.
- For a preference, check defaults, loading older JSON, validation, scope and restart. Exercise failed writes and switching libraries while a save is pending. Keep browser fixtures in [tests/desk.spec.ts](../tests/desk.spec.ts).

## Automated checks

Stop any dev server on port 1420 before Playwright. The test runner starts its own Vite server with `--mode testdesk` and will not reuse a running server. Install Chromium once per Playwright version or set `CHROME_PATH` to a compatible existing Chrome executable and skip the install line.

```sh
pnpm test
pnpm exec playwright install chromium
pnpm e2e
pnpm build
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm tauri build --debug --no-bundle
```

| Check | What it exercises |
| --- | --- |
| `pnpm test` | Vitest tests under `src/` for note, path, link and replacement logic, settings, library tools, module names and packaging. The Linux installer fixtures use Python 3.11 or newer. |
| `pnpm e2e` | Playwright drives Chromium with a simulated Tauri IPC bridge, two default in-memory libraries, sample attachments and mock assistant responses. Session storage simulates native JSON files across reloads. |
| `pnpm build` | TypeScript checks source, tests and root configuration with strict and unused-symbol checks. Vite then builds `dist/`. |
| `cargo test --locked …` | Native tests with temporary directories, including file operations, indexing, settings, client installation and fallback, loopback provider APIs and MCP. Linux also covers profile and launcher handling. Unix MCP fixtures need Python 3. |
| `pnpm tauri build --debug --no-bundle` | Compiles an unbundled desktop executable under `src-tauri/target/debug/` with built frontend assets |

Run a narrower set while iterating. The following examples use test name or file filters.

```sh
pnpm exec vitest run src/model.test.ts src/settings.test.ts
pnpm exec playwright test tests/desk.spec.ts -g 'folder merge' --workers=1
cargo test --locked --manifest-path src-tauri/Cargo.toml library::tests
```

[Playwright configuration](../playwright.config.ts) uses two workers, a 15-second test timeout and a 1280×800 default viewport. For a failing case add `--headed`, `--debug` or `--trace on` to the focused Playwright command. Open a saved trace with `pnpm exec playwright show-trace path/to/trace.zip`. Use `pnpm exec prettier --check src tests/desk.spec.ts` to check frontend formatting and `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` for Rust.

### Native smoke tests

Playwright simulates the native boundary. Check these flows in a desktop build on each target platform.

1. Add and reorder libraries, switch immediately after typing, restart and verify the draft or saved file, reading state and preferences in both libraries.
2. Resize until the viewer beside the sidebar is square, then narrower. Check that the book switches to one page before the sidebar collapses at 680 pixels. Widen the window and toggle the sidebar manually. Check clips, fullscreen, keyboard focus, title bar controls, both themes, light and dark modes, English and German.
3. Edit a disposable file externally and watch the desk refresh. Make competing edits, inspect the paused draft, resolve each way and verify the recovery copy. Test a read-only file, a missing file and a duplicate destination.
4. Move a linked note and verify incoming and outgoing references. Check a folder merge with a collision and a deletion preview containing hidden files. Compare mtimes before and after a read-only rescan.
5. Exercise the folder picker, file reveal, external URLs, attachment opening, PDF save cancellation and overwrite confirmation. Close the app, move the disposable cache aside and reopen. Verify search rebuilds while preferences and drafts survive.
6. In Medieval, put a checkbox list and a code block below a Markdown heading. Click inside the preview, then click several different lines while the source stays open. Check that the caret follows the pointer and that Shift+Up and Shift+Down select text at the same horizontal position. Tab away with a selection, then click the other block and verify that keyboard selection still works.
7. Make two disposable notes read-only, edit both and switch to a third note. Restore access to one file during the retry period and verify it saves silently. After about 50 seconds, check that **Unsaved notes** lists only the other file. Test **Retry** and close the app during a new failure. Verify that **Close and keep drafts** restores the latest edit on restart.
8. Move and resize the window, quit and reopen. Repeat while maximized, then check **Restore**. Disconnect the original monitor or change scaling before relaunching and check all title bar buttons. On Linux, test X11 or XWayland and native Wayland separately. Expect the desktop to choose the position on native Wayland.
9. Open **Search** and drag its title, then drag the dimmed background. Both should move the entire window and keep Search open. Select text in the search field and check that the window stays put. Click the close button.

### Test assistant integrations

For the optional native client tests, fetch the matching verified archives once. The second command runs with those local archives and disposable profiles. The final command separately exercises live HTTPS downloads into a temporary cache.

```sh
node scripts/client-assets.mjs src-tauri/target/client-assets native
cargo test --locked --manifest-path src-tauri/Cargo.toml assistant:: -- --ignored --skip upstream_downloads
cargo test --locked --manifest-path src-tauri/Cargo.toml upstream_downloads -- --ignored
```

Check first connection, cancellation and retry, then restart and upgrade with the same cache. Verify that a healthy client works without contacting its download host. Simulate a missing upstream asset and check the release fallback. Test each cloud provider with a disposable account and keyring. Select Mistral as default and override one library with Codex. Verify sign-in, cancellation, restart, source links, current-note scope and sign-out. Switch providers during a pending request. Check that the draft survives and previous exchanges stay with their original provider. For Mistral, check that a fresh cache extracts Vibe, the browser opens `auth.mistral.ai`, and a real chat can read a disposable note. Vibe sign-in and sign-out can affect an existing CLI login.

Open AI integration with all three accounts and a local Ollama server connected. Verify that each model list loads once and that the selections survive a restart. The native Mistral tests use a local server to check the workspace headers on model discovery and the selected ID on every chat request. Cover retired models, text-only results and separate billing and permission failures without spending credits.

The [Claude tests](../src-tauri/src/assistant/claude/tests.rs) run the downloaded `ant` against local OAuth and Messages endpoints. They cover a wrong callback state, cancellation, renewal, restart, sign-out, model pagination, mixed tool results and billing errors. For a manual check, use a disposable Claude Console workspace. Verify that the browser opens `platform.claude.com`, sign-in survives a restart and signing out leaves a separately installed CLI untouched. Live chat can incur charges.

The [Ollama tests](../src-tauri/src/assistant/ollama/tests.rs) use a loopback server and need no model installation. For a manual check, leave the suggested address in **AI integration** and choose **Connect to Ollama**. Refresh the list after a download. Try a model with tools and one without. Check that changing the port, stopping the server or removing a model never causes a cloud request. Test a note with unsaved edits and verify current-note isolation.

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
| Blank library picker in a browser | Launch `pnpm tauri dev` for native IPC. Use the Playwright fixture for simulated libraries. |
| Ctrl+Shift+I also opens the WebKit inspector on Linux | Debug builds enable developer tools. Check inline code formatting in a release build or the Playwright fixture. |
| Vite or Playwright cannot start | Free port 1420. Vite uses a strict port and Playwright owns its test server. |
| Cargo cannot stage ant | Check GitHub release access and the pinned target checksum. Verify that the system archive tool can extract the matching release. |
| AI client download fails | Check the target URL and digest in `src-tauri/clients.json` and the matching archive on the Notolith version tag. Local builds may not have a published fallback. Check available space and executable permissions under the cache directory. |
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

| Run configuration | Command | Output for version 0.1.0 |
| --- | --- | --- |
| **Build Windows Installer** | `./scripts/installers.sh windows` | `nsis/Notolith_0.1.0_x64-setup.exe` |
| **Build macOS Installer** | `./scripts/installers.sh macos` | Apple Silicon `dmg/Notolith_0.1.0_aarch64.dmg` and Intel `dmg/Notolith_0.1.0_x64.dmg` |
| **Build all** | `./scripts/installers.sh all` | Both rows above plus `appimage/Notolith-0.1.AppImage` |

Start with the [checkout prerequisites](#set-up-a-checkout), Rust managed by rustup, Python 3.11+. For Windows add MinGW-w64 and NSIS 3. For macOS add Clang, LLVM, LLD, curl, zstd and Go 1.25+ (or install [dmg-packer](https://pkg.go.dev/github.com/jetbrains/go-dmg-packer) v0.1.0 on PATH). For example, on Ubuntu 26.04 install the extra tools for both builds with

```sh
sudo apt-get install gcc-mingw-w64-x86-64 nsis python3 clang llvm lld curl zstd golang-go
```

The first run adds the selected Rust targets and installs locked dependencies with pnpm. Allow several GB of free space. The [macOS setup script](../scripts/macos/setup.sh) caches the generated [apple-sdk-gen](https://github.com/apple-cross-toolchain/apple-sdk-gen) linker definitions, Zig Darwin C headers and packaging tools under `.build-tools/macos/`. It verifies the downloaded archives. Set `SDKROOT` to an absolute path to use an existing compatible macOS sysroot. The local DMGs target macOS 12 or later to support the Anthropic CLI.

Windows uses a per-user NSIS installer. Close the app, run a newer installer from the same account and follow the upgrade prompts. The installer detects the installed version and reuses its folder. Keep the product name, publisher, identifier and [install mode](../src-tauri/tauri.windows.conf.json) stable across versions. Test a real upgrade on Windows with a disposable library, including a custom install path, settings and shortcut checks.

Local Windows installers are unsigned. The macOS apps are ad-hoc signed and lack notarization. Use the [native release workflow](#versioning-and-releases) for signed distribution and automatic updates. On Linux, `7z t` and `7z l -slt` can check the archives and list their contents. Before publishing, test installation and launch on each target system.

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

Launch the installed file once. For example, version `0.1.0` installs as `~/Applications/Notolith/Notolith-0.1.AppImage`. Check these two files under `XDG_DATA_HOME` (default `~/.local/share`).

- `applications/com.entreprenr.notolith.desktop` for the executable path and `StartupWMClass=Notolith`
- `icons/hicolor/128x128/apps/com.entreprenr.notolith.png` for the icon referenced by the launcher

A newer version refreshes the entry. Launching the same version from a different location repairs its path. Older versions leave a newer launcher intact. GTK registers the matching application ID on the session bus, which can limit concurrent instances. Check the entry with `desktop-file-validate` and on X11 run `xprop WM_CLASS _GTK_APPLICATION_ID _NET_WM_ICON` and select the window. Verify grouping and the icon separately in GNOME.

## Versioning and releases

Edit only `[package].version` in [Cargo.toml](../src-tauri/Cargo.toml). Build once without `--locked` to refresh [Cargo.lock](../src-tauri/Cargo.lock) and commit both changes. Use three components for Cargo and the matching tag, such as `0.1.0` and `v0.1.0`. The AppImage script omits a zero patch component for plain versions, so `0.1.1` keeps all three parts.

The [Desktop workflow](../.github/workflows/desktop.yml) is configured for pull requests, pushes to `main` or `master`, `v*` tags and manual dispatch. The project records it as paused. Check **Actions → Desktop** for the live state. **Enable workflow** resumes automation if disabled. Choose **Run workflow** on a branch for verification alone. Both jobs use `actions/checkout@v7` for this repository’s SHA-256 Git object format and 64-character commit IDs.

1. **Verify** runs the checks above on Ubuntu 24.04, Windows and macOS. A version tag can start **draft** only after verification succeeds. A manual run targeting a tag can also enter that job.
2. **Draft** uses the `release` environment and [tauri-action](https://github.com/tauri-apps/tauri-action). Protect that environment. The job checks the exact tag and public key, injects the updater configuration and builds Linux x64, Windows x64, macOS Apple Silicon and macOS Intel sequentially. Tagged verification also runs the local client tests. The Linux draft step runs [client-assets.mjs](../scripts/client-assets.mjs) for all supported platforms and attaches the verified original archives separately. If an upstream link fails, the script tries the most recent published Notolith release with the same filename and pinned checksum.
3. Before publishing the draft, test the AppImage, signed NSIS installer and notarized DMGs on their target systems. Check that each client filename matches the last segment of its URL in `clients.json` and retain the assets for older versions. Inspect `latest.json` for the matching version, platform and architecture entries, version-specific HTTPS URLs and signatures against the uploaded packages.
4. Test an upgrade from the preceding stable build with a disposable library. Cover offline checks, invalid signatures, automatic checks disabled, deferral, pending edits and restored state after relaunch. Publishing the draft is a separate step.

| Purpose | Release environment configuration |
| --- | --- |
| Tauri updater | Variable `TAURI_UPDATER_PUBLIC_KEY` and secrets `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` |
| Windows signing | Secrets `WINDOWS_PFX` (base64) and `WINDOWS_PFX_PASSWORD` |
| Apple signing and notarization | Secrets `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` and `APPLE_TEAM_ID` |

Keep private signing material outside the repository. The updater uses the latest GitHub release’s `latest.json` and version links use the `vX.Y.Z` tag convention.

## Licensing and credits

Notolith is distributed under [GPL v3](../LICENSE). Retain the [Codex license and notice](../src-tauri/licenses/codex/), the [Anthropic CLI licenses](../src-tauri/licenses/ant/) and the [Cormorant Garamond and Lora font notices](../public/FONT-LICENSES.txt). The [local provider logos](../public/providers/) are from [Lobe Icons](https://github.com/lobehub/lobe-icons/tree/c71762f85b4eb965f369de91a1063cd5cebbd623/packages/static-svg/icons) under the [MIT license](../public/providers/LICENSE.txt). Codex uses the OpenAI knot (`openai.svg`), and the remaining icons use `mistral-color.svg`, `claude-color.svg` and `ollama.svg`. The original binding artwork, typography and base styles come from the supplied design study. The high-resolution binding adds fine detail sampled from an AI-enhanced crop of the original. The attachment header uses parchment from that enlarged binding.
