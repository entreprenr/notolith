---
name: notolith-library
description: Implement or review Notolith library discovery, metadata, moves, search, sync and conflict handling across Rust and TypeScript.
---

Read the relevant file and collaboration sections of `.agents/specs/initial-development/spec.md`. Trace the change from `src/store.ts` through the Tauri command in `src-tauri/src/main.rs` and the path checks in `src-tauri/src/library.rs`.

- Use exact relative paths for identity. Normalized folder tags can identify several physical directories. Resolve a specific path before writing.
- Keep scans read-only. Classify the root Attachments tree before matching Markdown extensions. Test symlinks and hidden entries in a temporary directory.
- Change manual YAML through `src/model.ts`. Compare bytes, comments, types, BOM and line endings in round-trip tests. For moves, include duplicate names, anchors, aliases and backlinks from `src/links.ts`.
- Test a disk change between preview and write. Check the saved base, draft and actual bytes independently. Keep private drafts, recovery and search data outside the library.
- Run `cargo test --manifest-path src-tauri/Cargo.toml` and `pnpm test`. Use a disposable library for watcher tests and verify that no rescan changes file timestamps.
