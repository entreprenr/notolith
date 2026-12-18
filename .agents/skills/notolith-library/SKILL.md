---
name: notolith-library
description: Implement or review Notolith library discovery, Linux app data migration, JSON settings storage, draft recovery, metadata, moves, search, sync and conflict handling across Rust and TypeScript.
---

Read the relevant file and collaboration sections of `.agents/specs/initial-development/spec.md`. Trace the change from `src/store.ts` through the Tauri command in `src-tauri/src/main.rs` and the path checks in `src-tauri/src/library.rs`.

- Use exact relative paths for identity. Normalized folder tags can identify several physical directories. Resolve a specific path before writing.
- Keep scans read-only. Classify the root Attachments tree before matching Markdown extensions. Test symlinks and hidden entries in a temporary directory.
- Change manual YAML through `src/model.ts`. Compare bytes, comments, types, BOM and line endings in round-trip tests. For moves, include duplicate names, anchors, aliases and backlinks from `src/links.ts`.
- Test a disk change between preview and write. Check the saved base, draft and actual bytes independently. Keep private drafts, recovery and search data outside the library.
- Follow `src-tauri/src/settings.rs` for native persistence. On Linux, `~/.config/notolith/` holds `settings.json` and the ordered `libraries.json` registry. Honor `XDG_CONFIG_HOME` and `XDG_DATA_HOME`. Copy the legacy registry from app data only when the new registry is absent. Keep the original as a backup and verify removed libraries stay removed after restart.
- On Linux, use `storage()` in `src-tauri/src/main.rs` for app data. `src-tauri/src/data.rs` moves `$XDG_DATA_HOME/com.entreprenr.notolith/` to `$XDG_DATA_HOME/notolith/` before WebKit starts. The default data root is `~/.local/share`. Keep recovery copies, Codex state, server launchers and WebKit data together with the drafts and indexes.
- Preserve the atomic directory rename on first upgrade. If both directories exist, move only missing top-level entries, protect SQLite journals from mixing with different databases and retain conflicting originals. Test fresh installs, repeat starts, conflicts and unsafe destinations.
- Prefer readable JSON for structured local data. Keep `drafts.json` under `~/.local/share/notolith/` with each draft’s base and edited text. Keep SQLite for per-library full-text indexes, Markdown for recovery copies and credentials in the OS credential store.
- Preserve atomic writes, owner-only file creation on Unix and revision checks for settings and drafts. Test malformed files and concurrent disk edits in temporary directories. Verify a failed write leaves the last good file intact.
- Run `cargo test --manifest-path src-tauri/Cargo.toml` and `pnpm test`. Use a disposable library for watcher tests and verify that no rescan changes file timestamps.
