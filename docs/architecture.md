# Architecture

Notolith runs a React application in a Tauri desktop window. The library folder holds the authoritative documents. The webview works with a snapshot plus pending edits. Rust owns filesystem operations, watches the active library and maintains a disposable search index. Normal editing requires neither a server nor a user account.

## Runtime and build

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Desktop | Tauri 2, Rust 2021, Serde | Native commands and events, window lifecycle, file dialogs, system opener, updater and relaunch |
| UI | React 19, strict TypeScript, Zustand, Lucide, CSS | Reading desk, dialogs, interaction state and preferences |
| Editor | CodeMirror 6, Lezer, Marked, DOMPurify, `yaml` | Source editing, syntax highlighting, sanitized preview and front matter |
| Files and search | `notify`, `tempfile`, BLAKE3, bundled SQLite via `rusqlite` | Recursive watching, staged writes, revisions and FTS5 |
| Attachments and export | PDF.js, Canvas, html2canvas, jsPDF | PDF page rendering, image previews and selectable text in PDF exports |
| Optional integrations | On-demand Codex and Vibe App Servers, Anthropic CLI, local Ollama API, Tokio, `rmcp`, Reqwest, OAuth2, `keyring` | Chat sessions, MCP transport, authorization and credentials |

[package.json](../package.json) and [Cargo.toml](../src-tauri/Cargo.toml) declare dependencies. The pnpm and Cargo lockfiles pin the resolved builds. [Vite](../vite.config.ts) serves port 1420 in development and targets ES2022 in `dist/`. [Tauri configuration](../src-tauri/tauri.conf.json) connects the dev server and production assets to the main window. Linux and Windows use custom controls. The [macOS override](../src-tauri/tauri.macos.conf.json) enables native decorations with an overlay title bar.

## Startup and ownership

1. [main.rs](../src-tauri/src/main.rs) registers plugins, typed commands and native state. `Desk` owns the active canonical root and optional recursive watcher under a mutex. `Assistant` owns permissions, a child process and pending requests. Linux prepares its WebKit profile before creating the window. [window.rs](../src-tauri/src/window.rs) checks saved bounds against monitor work areas before showing the window. It tracks normal bounds separately from maximization and writes them atomically on exit. On Linux the active display handle determines whether positioning is available.
2. [window.rs](../src-tauri/src/window.rs) creates a fixed 16:9 splash on the target monitor and a hidden, resizable desk at its saved bounds. Only the desk contributes to window settings. Both load [index.html](../index.html). The splash webview runs [splash.ts](../src/splash.ts), decodes the artwork, shows itself and signals readiness after two seconds. Only the desk imports [main.tsx](../src/main.tsx). [store.ts](../src/store.ts) loads settings and drafts, fetches the library registry, checks for interrupted saves, installs native event handlers and activates the saved library or the first registered root. The desk signals readiness when the UI, a recovery prompt or a settings error renders. Rust switches windows once both signals arrive. GTK keeps the splash open through the desk’s initial paint.
3. `scan(activate: true)` checks the registry and replaces the watcher. `Desk::with_library` compares the requested root with the active path before processing library commands. This rejects stale requests after a switch.
4. Rust returns note texts and metadata, attachment metadata, folder inventories and scan errors. The frontend overlays drafts, parses notes, sorts them and reconciles selection and reading state. Responses for a different root are discarded.
5. Once startup resolves, the frontend registers keyboard handling, synchronizes assistant permissions and schedules updates. The Playwright fixture supplies a separate [test environment](development.md#automated-checks).

### UI map

| Source | Role |
| --- | --- |
| [store.ts](../src/store.ts) | Zustand state, selectors, dialog stack, serialized file work, autosave, reconciliation and path remapping |
| [model.ts](../src/model.ts), [noteText.ts](../src/noteText.ts) | Note parsing, YAML updates, path and tag rules, branch construction and search ranking |
| [commands.ts](../src/commands.ts) | Command names and bindings, focused targets, menu actions, navigation and drops |
| [Sidebar.tsx](../src/Sidebar.tsx), [OrderPreview.tsx](../src/OrderPreview.tsx) | Sidebar resizing, library navigation, note drag targets and reordering feedback |
| [formatting.ts](../src/formatting.ts) | Markdown formatting commands and selection updates in CodeMirror |
| [Book.tsx](../src/Book.tsx), [Editor.tsx](../src/Editor.tsx) | Reading pages, details, clips, scroll restoration, CodeMirror and completion |
| [Dialogs.tsx](../src/Dialogs.tsx), [Dropdown.tsx](../src/Dropdown.tsx) | Modal focus, action forms, confirmations and choice navigation |
| [Settings.tsx](../src/Settings.tsx), [Updates.tsx](../src/Updates.tsx) | Preference panels, shortcut editing and updater state |
| [languages.ts](../src/languages.ts), [de.ts](../src/de.ts), [fr.ts](../src/fr.ts), [it.ts](../src/it.ts) | Language choices, locale detection, plural forms and translation catalogs with English fallback |
| [app.css](../src/app.css), [desk.css](../src/desk.css) | Shared layout and controls, light and dark syntax colors and PDF styles |
| [Modern](../src/themes/modern/theme.css), [Green](../src/themes/modern/green.css) | The desk and preview use the selected library’s palette and appearance independently. Green preserves the original colors. The other palettes share an OKLCH lightness scale. Gray sets chroma to zero. |
| [Medieval](../src/themes/medieval/theme.css) | Book layout, preview, ornaments, theme fonts and textures. Lora stays in `public/` because PDF export also uses it. |
| [splash.webp](../public/splash.webp), [compact-splash.webp](../public/compact-splash.webp) | The illustration fills the splash window. Widths up to 1920 CSS pixels at 1× use a 1920 × 1080 copy. Larger windows and higher pixel densities use the lossless 3840 × 2160 original. |
| [binding.webp](../src/themes/medieval/binding.webp), [compact-binding.webp](../src/themes/medieval/compact-binding.webp), [page-shade.svg](../src/themes/medieval/page-shade.svg) | The Medieval book uses a 4608 × 3072 texture, with a 1536 × 1024 version for windows up to that size at 1× density. Both share a transparent notch. The book clips its top shadow so the desk shows through the notch. Light mode shades the pages with SVG. Dark mode masks the shading with the binding. |
| [oak.webp](../src/themes/medieval/oak.webp) | The desk tiles the 1254 × 1254 oak image at the display’s pixel density. A second layer shifts the grain vertically and blends it across the planks to break up repeating knots. The raised sidebar panel uses the same image independently. |
| [sidebar-paper.webp](../src/themes/medieval/sidebar-paper.webp) | The sheet and its shadow share a CSS border image so the shadow follows the folded corner at any sidebar width. The switcher and menus are centered on the visible paper. |
| [parchment.webp](../src/themes/medieval/parchment.webp) | The Medieval attachment table uses a 3840 × 128 strip of parchment for its sticky header. The frame slices the binding by percentage to preserve the brass corners at either resolution. |

A note is identified by its exact slash-separated relative path within a canonical root. Two files with the same title remain distinct. Folder and tag lookup instead uses normalized keys. A branch holds physical directory paths, direct note matches and inclusive descendant matches. The store reuses the tree on body-only edits when the note prefix is unchanged.

## File lifecycle

### Discovery and search

[library.rs](../src-tauri/src/library.rs) traverses sorted entries. Its traversal modes distinguish normal notes, the root attachment tree and destructive-operation inventories. Normal scans skip dot directory contents and do not follow symlinks. Note reads compare size and modification metadata before and after reading. Folder revisions incorporate entry names, metadata, child revisions and Markdown contents. Full inventories include hidden content that the normal scan skips.

The native watcher skips symlink traversal on Linux. If watch setup hits the OS watch limit or Linux inotify instance limit, activation drops any partial watcher and relies on the periodic scan. Other setup errors leave the previous library active. The native watcher emits `library-change` for relevant events and errors. The frontend debounces rescans by 400 ms and schedules a fallback scan every 60 seconds. Events trigger a fresh snapshot instead of patching the tree from individual filesystem events.

[index.rs](../src-tauri/src/index.rs) opens a SQLite database named for the BLAKE3 hash of the library root. A transaction updates changed texts and removes unseen paths using a temporary table. FTS5 uses trigram tokenization with an unindexed path column. The cache contains plaintext note content.

[Search.tsx](../src/Search.tsx) asks Rust for quoted phrase hits for native queries at least three characters long. The frontend still matches against current notes, branches and attachment names. Index hits influence ordering, so short queries, pending edits and a failed index query can still produce results.

### Writes and conflict detection

1. An editor or metadata change calls `edit`. The store updates the parsed note and retains `{ base, text }` in the draft map. The base comes from the last known disk version. Draft persistence and Markdown autosave use separate timers.
2. A promise queue orders saves, scans and mutations. The `change` command accepts a tagged `Change` enum. Rust validates the root, path segments, attachment boundary, symlink status and operation-specific file type. Before saving a note it checks the expected text. An already matching result needs no write.
3. New notes use no-clobber creation. Existing notes use `save_note` to preserve file identity and creation time. A save that finishes during more typing advances the newer draft’s base.
4. Failed writes schedule up to ten retries five seconds apart. The timer waits outside the queue. Its callback checks that it is still scheduled for that path and reads the latest draft. Dropping a draft, pausing for review or changing libraries cancels its timer.
5. Reconciliation compares disk, base and draft independently. A scan that cannot read a draft’s file leaves its retry timer intact. A conflicting edit pauses that note immediately. Resolution rescans the reviewed file and writes the losing text under `recovery/`.
6. The **Unsaved notes** dialog tracks paused paths. Close and update requests check the result of `flush()` and include all remaining drafts in the active library. Only an explicit choice to keep locally persisted drafts allows the window to close with pending edits. See [autosave and conflicts](behavior.md#autosave-and-conflicts).

For in-place saves, Unix uses an advisory lock and checks the device and inode. Windows opens the note for shared reading while excluding other writers and renames. Notolith syncs a private copy of the original text under [`recovery/`](behavior.md#autosave-and-conflicts), rechecks the expected contents and link count, writes from the start of the file, sets its final length, syncs and verifies the result. The write is non-atomic. A failed write triggers rollback. [recovery.rs](../src-tauri/src/recovery.rs) pairs each locked `Notolith-save-*.md` copy with a JSON record of the canonical library, relative path and BLAKE3 hashes of the original and intended text. Both files are synced before the write. A successful save or rollback removes them.

At startup [Recovery.tsx](../src/Recovery.tsx) checks for interrupted saves before activating a library or replaying drafts. Rust skips active copies and verifies the record, registered root, Markdown path and copy hash. If the disk matches either known version, it archives the copy without prompting. Otherwise the review includes previews and a revision for the current file. Restore rechecks the reviewed state, preserves displaced bytes and uses the normal save path for readable notes. An incomplete UTF-8 sequence requires byte-checked atomic replacement. Missing files use no-clobber creation. A pending draft gets a persisted `review` flag before restoration so even a matching base requires conflict review.

Files without a readable birth time and files with multiple hard links use atomic replacement. This avoids changing other paths through a hard link. On Windows and macOS, replacement copies the note’s creation timestamp when available. Settings and drafts retain atomic replacement on all platforms.

Before deletion, Rust checks the note text or the full folder inventory revision. It passes the note or whole folder to the same [system trash integration](../src-tauri/src/library/trash.rs) as attachments. A trash error stops deletion. Empty-folder removal uses `remove_dir`, which fails if the folder has gained contents.

Moves use platform-specific no-replace operations. Same-depth folder renames proceed deepest first. A folder merge checks visible and full revisions for source and destination, plans collisions before moving and attempts to roll back failed filesystem steps. `relocate` then remaps preferences and applies individual link and tag edits. These later writes are outside the directory rollback. Bulk replacement and tag changes use `batch`, returning separate successful and skipped paths. There is no library-wide transaction.

## Editing and rendering

- `splitNoteText` separates the byte order mark, header, newline convention and body. CodeMirror edits the body with LF internally. `withBody` restores the prefix and separator. General metadata edits use a YAML document. Tag renames use scalar ranges and source tokens to limit changes to the original text.
- CodeMirror decorations replace inactive Markdown ranges with preview widgets. The editor uses link offsets in the original Markdown to select destinations and place the caret beside links. Edits confined to the active line can map existing decorations forward. [outline.worker.ts](../src/outline.worker.ts) refreshes headings after edits, and [replace.worker.ts](../src/replace.worker.ts) isolates [pattern matching](../src/matches.ts) so a slow scan can be terminated.
- [taskDrag.ts](../src/taskDrag.ts) moves the existing list item in the preview during a checkbox drag. On release it combines sibling moves with the [editor’s list indentation and renumbering](../src/listIndent.ts) in one CodeMirror transaction.
- [codeHighlight.ts](../src/codeHighlight.ts) shares CodeMirror language names, aliases and extensions between fence completion and syntax highlighting. Names with spaces use hyphens in the fence. Suggestions use catalog metadata. Parsers load on demand from the local bundle. Lezer assigns the same color classes to source decorations and text spans in the sanitized preview. The parser runs separately from Markdown editing so language-specific indentation and key bindings stay inactive.
- [links.ts](../src/links.ts) masks code, records link offsets, resolves paths and anchors, builds incoming references and rewrites affected paths. [markdown.ts](../src/markdown.ts) substitutes link markers before parsing, sanitizes Marked output with an allowlist and then builds controlled links and embeds. A visited path list limits recursion. Chat uses a separate renderer that drops raw HTML and replaces image syntax with its label.
- [paste.ts](../src/paste.ts) tracks the caret or drop position through pending file imports and reveals the image after it loads. Drops use the same mapping from preview text to Markdown as clicks. [clipboard.rs](../src-tauri/src/clipboard.rs) captures clipboard files and cut intent, and handles local file drops that WebKitGTK hides from the webview. [attachments.rs](../src-tauri/src/library/attachments.rs) reuses native paths that resolve inside the active library’s attachment tree. Other files use exclusive moves or staged copies. The webview can also supply a filename and bytes without a path. The store rescans before the editor chooses an unambiguous link.
- [Attachments.tsx](../src/Attachments.tsx) shares its incoming link index with the attachment menu. Before a mutation, the store saves pending drafts and captures the scan revision. Rust rechecks that revision and the selected paths. Renames use an exclusive move and the note save routine for link updates. If a write fails, Rust attempts to undo earlier edits and move the file back. Cleanup sends only reviewed files to the [system trash](../src-tauri/src/library/trash.rs) and reports failures per file. The store rescans even after a partial failure.
- The attachment viewer requests bytes on demand over IPC. Images use blob URLs and PDF.js renders pages onto a canvas.
- [Dialogs.tsx](../src/Dialogs.tsx) shows PDF options and generation status in one dialog. The options persist under `general.pdf` in `settings.json`. Cancel and Escape abort the current export.
- [export.ts](../src/export.ts) waits for syntax highlighting and inline images on the temporary sheet. Image URLs remain valid while html2canvas clones the sheet for each page. Removing the sheet releases the URLs, including on cancellation. [pdfLayout.ts](../src/pdfLayout.ts) measures the rendered lines, reads the sheet’s fixed light syntax colors and chooses page breaks. The exporter writes text with jsPDF and uses html2canvas for images and decorations. After pagination, it can center page numbers in the bottom margin and link contents entries to the page and vertical position of each heading. Characters missing from the bundled font use the system font with PDF `ActualText` for readers that support it.
- [commands.ts](../src/commands.ts) sends the PDF bytes to Rust after preparation completes. [main.rs](../src-tauri/src/main.rs) relies on the native Save dialog to confirm replacement of the selected file. It checks for a separate collision if it changes the extension, then opens the saved PDF in the default viewer or reveals it in the file manager if launch fails.
- A successful PDF save returns its parent folder for `general.pdfDirectory`, independently of viewer launch. The next Save dialog reuses the folder if it still exists.
- Each export includes a fit-width opening action and a named `FitWidth` destination on page one. On Linux, [desktop.rs](../src-tauri/src/desktop.rs) uses GIO to identify Papers or Evince as the default PDF viewer and launch it with `--named-dest=FitWidth`. Other viewers and launch failures use the usual system opener.

## Local storage

On Linux, the base directories below default to `~/.config`, `~/.local/share` and `~/.cache`. `XDG_CONFIG_HOME`, `XDG_DATA_HOME` and `XDG_CACHE_HOME` override them respectively.

| Linux path | Contents |
| --- | --- |
| `~/.config/notolith/libraries.json` | Ordered array of canonical library paths |
| `~/.config/notolith/window.json` | Normal window size in logical pixels, optional position in physical pixels and maximized state |
| `~/.config/notolith/settings.json` | General settings, last library, release information, provider connections and preferences keyed by root, including chat and reading state |
| `~/.local/share/notolith/drafts.json` | Original and edited text keyed by root and relative path |
| `~/.local/share/notolith/recovery/` | Temporary note backups, matching save records and archived Markdown copies |
| `~/.local/share/notolith/codex/` | Dedicated Codex profile and empty working directory |
| `~/.local/share/notolith/claude/` | Private Anthropic CLI profile, including OAuth credentials. Keep it out of shared folders and public backups. |
| `~/.local/share/notolith/servers/` | User-supplied local MCP executables |
| `~/.local/share/notolith/vibe/` | Vibe sign-in profile and empty working directory |
| `~/.cache/notolith/clients/<digest>/` | Verified cloud client files shared across application versions |
| `~/.cache/notolith/*.sqlite` | Rebuildable per-library indexes |
| `~/.cache/notolith/WebKitCache/` and `CacheStorage/` | WebKit caches linked from the persistent data profile |

On other platforms, Rust uses Tauri’s `config_dir()/notolith` and `cache_dir()/notolith` for configuration and indexes, and `app_data_dir()` for durable data. [data.rs](../src-tauri/src/data.rs) handles the Linux-specific WebKit layout. Wry uses one profile base for persistent state and cache, so Notolith redirects the cache directories before creating the window. If both an existing real directory and its cache destination already exist, it keeps the original directory.

[settingsStorage.ts](../src/settingsStorage.ts) validates loaded documents, fills defaults and serializes pending JSON writes. Settings schedule a write after 100 ms. Drafts debounce for 120 ms with a 500 ms deadline. [settings.rs](../src-tauri/src/settings.rs) compares BLAKE3 revisions before saving. Registry changes compare the previous ordered list and a reorder must preserve its members. Missing documents initialize from defaults. Invalid JSON is reported without overwriting the input.

Close Notolith before editing JSON or clearing caches. A scan rebuilds a missing index. Treat settings, drafts, indexes and recovery copies as private data. Unregistering a library does not purge them.

## Assistant and external access

[assistant.tsx](../src/assistant.tsx) synchronizes the enabled root, selected provider and allowed server URLs with [assistant.rs](../src-tauri/src/assistant.rs). Rust checks the provider against the library’s active permission before chat, note actions and tool calls. A permission change cancels the previous token and invalidates late responses in the webview. If Vibe is resolving authorization headers, cleanup waits for that call to finish so it can save a rotated refresh token before the process stops. A request lock prevents overlapping provider and connection requests.

Each library’s history retains its existing message format. The chat view and prompt use the same provider filter. Older messages without a provider belong to Codex. Clearing a conversation keeps all messages from other providers.

Both note actions require an empty server list and disable tool calls for every provider, including Ollama models that normally receive excerpts. The dialog checks the library and expected text before each edit.

- `proofread` accepts only the Markdown body. [proofreading.ts](../src/proofreading.ts) validates a JSON array of `{"from":"…","to":"…"}` pairs. It anchors unique, disjoint matches to the original body and rebuilds it from accepted ranges so a replacement cannot redirect a later one.
- `translate` accepts the selected Markdown or full body and one of five target languages. [translation.ts](../src/translation.ts) validates the JSON reply, preserves surrounding whitespace and replaces the captured range in one isolated CodeMirror transaction. The editor handles undo and autosave.

- **Codex** runs as an App Server process over standard I/O. It uses an app-specific `CODEX_HOME` and keyring authentication. The launcher removes OpenAI and Codex API key variables, sets an empty working directory and disables shell, web search and other built-in tools. Each question starts an ephemeral read-only thread with explicit dynamic tools. [models.rs](../src-tauri/src/assistant/models.rs) rechecks model and effort choices. Only a completed, nonempty answer is accepted.
- **Mistral** uses the [Vibe App Server](../src-tauri/src/assistant/vibe.rs) for browser OAuth with PKCE, keyring storage, workspace discovery, refresh and sign-out. Notolith starts no Vibe agent session. Rust requests authorization headers for the Mistral API and keeps them out of the webview, settings and prompts. [mistral.rs](../src-tauri/src/assistant/mistral.rs) calls the [stateless Responses API](https://docs.mistral.ai/inference/conversations/responses) with storage disabled, redirects disabled and a limit of 32 tool calls per question. All providers use the same read-only tool definitions and execution checks. The webview includes only recent messages for the selected provider in the prompt.
- **Mistral models** come from the workspace’s authenticated [GET /v1/models](https://docs.mistral.ai/api/endpoint/models) when AI settings open and before each question. [catalog.rs](../src-tauri/src/assistant/mistral/catalog.rs) filters for active chat models with function calling and resolves the Small default by ID or alias. Settings store only the chosen ID in `general.mistralModel`. Each question keeps one model across tool calls. For text-only models, image results become a short notice. API failures use localized messages based on status and error codes, keeping raw response bodies out of the UI.
- **Claude** uses the [Anthropic CLI](../src-tauri/src/assistant/claude/auth.rs) for Claude Console OAuth. The CLI owns the PKCE verifier, temporary loopback listener, refresh and revocation. The desktop opener accepts only the Console authorization URL. A dedicated `ANTHROPIC_CONFIG_DIR` isolates Notolith from other profiles. Settings store the sign-in flag and model ID. The native process keeps credentials out of chat, errors and the webview. Cancelling chat stops API and tool calls while allowing an in-progress token rotation to finish.
- **Claude models and chat** use [the native client](../src-tauri/src/assistant/claude.rs) with redirects disabled. It pages through [the Models API](https://platform.claude.com/docs/en/api/models/list) at settings time and before a question. The first active Haiku in release order is the default. [Messages](../src-tauri/src/assistant/claude/messages.rs) keeps one model for the question, replays assistant tool requests and groups their results into one user message. Only supported images are included. As with Mistral, each question allows at most 32 tool calls.
- **Ollama** uses [a native HTTP client](../src-tauri/src/assistant/ollama.rs) restricted to loopback sockets. It bypasses proxies and refuses redirects. The connection flag, address and selected tag are saved in `ollama`, `general.ollamaUrl` and `general.ollamaModel`. The client verifies `/api/version`, reads [installed models](https://docs.ollama.com/api/tags) and uses [model details](https://docs.ollama.com/api-reference/show-model-details) for older servers that omit capabilities. It excludes remote entries, cloud suffixes and models without completion support. Each chat rechecks the chosen tag. Servers reporting capabilities in the model list receive an explicit `:local` suffix.
- **Ollama chat** uses [non-streaming chat requests](https://docs.ollama.com/api/chat) and [tool results](https://docs.ollama.com/capabilities/tool-calling) with a 32-call limit. Models without tool support skip MCP discovery and receive up to three scoped Markdown excerpts totaling at most 6,000 UTF-16 units. The active note has priority, followed by matches in file paths and contents. Source links reflect the included excerpts.
- **Local tools** run through a Tauri channel and a `tool_result` reply matched by call ID. [libraryTools.ts](../src/libraryTools.ts) captures the permitted notes and paths at send time. Search returns up to 50 hits per page. Text reads return up to 16,000 UTF-16 units at a time. Attachments load on demand. PDF reads extract a page’s text or render an image when text is absent. Successful reads populate the source list.
- **MCP** stays in Rust. [external.rs](../src-tauri/src/assistant/external.rs) maps discovered tools to unique function names and records status and up to 2,000 characters of result text per call. [mcp.rs](../src-tauri/src/mcp.rs) rejects empty or duplicate names, filters annotations, re-lists tools and checks the original input schema and current access before calling. These checks rely on server-supplied descriptions of behavior.
- **MCP authorization** uses [OAuth discovery and loopback sign-in](../src-tauri/src/mcp/oauth.rs). [Credentials](../src-tauri/src/mcp/credentials.rs) are scoped by a hash of the root and server URL in the system credential store. Cancellation and serialized keyring access guard against late refreshes after disconnect.

The [main window capability](../src-tauri/capabilities/main.json) grants window controls, URL opening, updater access and restart. The content security policy restricts webview connections to self and IPC and image loading to local, data and blob sources. Native commands handle filesystem access, approved URL opening and external services.

## Distribution

[clients.rs](../src-tauri/src/assistant/clients.rs) resolves only the requested cloud provider. [clients.json](../src-tauri/clients.json) pins each system and CPU’s official archive URL and checksum. Codex uses npm SHA-512 integrity values in hex. Vibe and the Anthropic CLI use SHA-256. The application streams HTTPS downloads to temporary files with a 512 MiB limit. A failed download or checksum mismatch stops installation and returns an error. Each retry uses the same official URL.

A file lock serializes installations for each digest. After verification, Rust stages both Codex executables together, the complete Vibe runtime or the Anthropic executable, then renames the completed directory into the cache. A local BLAKE3 fingerprint detects damaged or missing files on reuse. Cache hits require no network request. A changed URL or Notolith version alone does not invalidate the cache. Old versions remain available for a rollback. Sign-in profiles live separately.

[desktop.rs](../src-tauri/src/desktop.rs) installs a version-aware Linux launcher. [appimage.sh](../scripts/appimage.sh) isolates release builds on Ubuntu 24.04 with their own Cargo cache. Tauri creates the Windows NSIS installer. For [Linux cross-builds](development.md#cross-build-from-linux), [package.py](../scripts/macos/package.py) ad-hoc signs each Mac app once and uses it for both the DMG and updater archive.

[Release all](development.md#versioning-and-releases) verifies and builds locally. The annotated tag records a digest of the six package names and checksums. [Desktop](../.github/workflows/desktop.yml) verifies the draft downloads against this digest. Ordinary version tags use the native GitHub builders instead. Both routes share the same protected signing job, [manifest verification](../scripts/updater-manifest.py) and [draft checks](../scripts/release_assets.py). The local [release script](../scripts/release.sh) publishes after the workflow succeeds.
