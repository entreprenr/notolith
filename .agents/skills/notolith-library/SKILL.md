---
name: notolith-library
description: Implement or review Notolith library discovery, Linux storage and cache paths, JSON settings, draft recovery, metadata, moves, search, sync and conflict handling across Rust and TypeScript.
---

Read the relevant file and collaboration sections of the corresponding specification in `.agents/specs/` when available. Trace the change from `src/store.ts` through the Tauri command in `src-tauri/src/main.rs` and the path checks in `src-tauri/src/library.rs`.

- Use exact relative paths for identity. Keep internal spaces in folder and tag paths. Match segments case-insensitively without merging spaced and unspaced names. When renaming a folder, update only tags that resolve under it, including tags on notes stored elsewhere.
- When editing folder names at the same depth, check the revision of the highest changed ancestor and rename each changed folder from the deepest upward. Include parent notes and siblings when mapping links and tags. Depth changes move only the selected folder.
- Ask before merging into an existing physical folder. Check both visible and full inventories for the source and destination, include hidden entries, combine subfolders recursively and reject file collisions before moving anything. Keep Cancel focused by default.
- Apply the same path rules to nested manual tags. Rename every changed level at the same depth, including parent tags and sibling branches. When depth changes, move only the selected tag and its children. Check each changed level for a merge, including siblings moving with a renamed parent.
- Ask before merging a tag into an existing branch. Preview the destination spelling and affected note count, focus Cancel and retain the typed name on cancellation. Update manual tags and their children without moving files. Check for duplicate YAML entries and edits made after the preview.
- Keep scans read-only. Skip dot folders at every depth, including in Attachments. Include hidden contents in deletion previews and rechecks. Classify the root Attachments tree before matching Markdown extensions. Test symlinks and hidden entries in a temporary directory.
- Change manual YAML through `src/model.ts`. Compare bytes, comments, types, BOM and line endings in round-trip tests. For moves, include duplicate names, anchors, aliases and backlinks from `src/links.ts`.
- Exercise ten silent autosave retries five seconds apart per note. Keep delays outside the file queue, use the latest draft and recheck its base. Verify unreadable scans, conflicts, edits during writes and timer cancellation on library switch.
- Test a disk change between preview and write. Check the saved base, draft and actual bytes independently. Keep private drafts, recovery and search data outside the library.
- Follow `src-tauri/src/settings.rs` for native persistence. Keep `settings.json` and the ordered `libraries.json` registry in `~/.config/notolith/`. Respect `XDG_CONFIG_HOME`, `XDG_DATA_HOME` and `XDG_CACHE_HOME` on Linux.
- Use `storage()` for durable data under `~/.local/share/notolith/`. Keep drafts in `drafts.json` with base and edited text, recovery copies in Markdown, and the Codex and Vibe profiles, server launchers and persistent WebKit data here. Store credentials in the OS credential store. Keep Vibe in keyring mode and provider sign-in flags in settings.
- Use `cache()` in `src-tauri/src/main.rs` for rebuildable files under `~/.cache/notolith/`. Keep the extracted Vibe runtime in a cache directory keyed by its archive digest and one SQLite full-text index per canonical library path. Verify a scan rebuilds a missing index and search works without editing notes.
- In `src-tauri/src/data.rs`, prepare the `WebKitCache` and `CacheStorage` symlinks before window creation. Wry shares a base directory for browser state and caches. Test cache deletion and changes to the XDG cache path without disturbing cookies or drafts.
- Preserve atomic writes, owner-only file creation on Unix and revision checks for settings and drafts. Test malformed files and concurrent disk edits in temporary directories. Verify a failed write leaves the last good file intact.
- Run `cargo test --manifest-path src-tauri/Cargo.toml` and `pnpm test`. Use a disposable library for watcher tests and verify that no rescan changes file timestamps.
