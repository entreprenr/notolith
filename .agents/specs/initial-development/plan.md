# Initial development

## Implementation and checks

- [x] 1. Bootstrap Tauri 2, Rust, React, TypeScript, Vite and pnpm. Extract the offline typefaces, license notices, binding artwork, styles and German labels from the supplied mockup.
- [x] 2. Test native library discovery, safe writes, watching, indexing and file operations against temporary directories.
- [x] 3. Implement the desk, sidebar, local preferences, editing, links and note actions. Verify representative workflows with unit and browser tests.
- [x] 4. Exercise search, replacement, attachments, conflicts, settings and shortcuts.
- [x] 5. Connect the optional assistant, library permissions and external sources. Check the per-library gate with a simulated provider.
- [x] 6. Configure the updater, CI and draft release workflow. Document credentials and team setup.
- [x] 7. Check local builds and record the acceptance scenarios that still need verification.

## Verification on Linux

The TypeScript production build and Tauri debug executable built locally. The native smoke test used an isolated home directory, a disposable Markdown library and a private Xvfb display. It checked creation by keyboard, the first typed character, autosave, a clean external edit, a simultaneous edit, Keep my version and the bytes of the displaced version in the recovery folder.

| Suite | Passed | Coverage |
| --- | ---: | --- |
| Cargo | 6 | Read-only scans, attachment exclusion, FTS, symlinks, stale saves, equal edits, deleted files, collisions, hidden entries and nested folder renames |
| Vitest | 11 | Unicode folder tags, metadata, history, links, heading targets, attachment references and replacement matching |
| Playwright | 11 | Layouts, library switching, creation, live preview, title changes, tags and properties, search, single and multi-file undo, clips, pins, conflicts, themes, language, attachments and assistant isolation |

The browser tests use an in-memory Tauri bridge. The three project skills passed skill-creator validation. The application uses CodeMirror with Marked and DOMPurify for preview, native HTML controls and CSS adapted from the mockup.

## Open acceptance work

- [ ] Exercise more Obsidian vaults, complex YAML and Markdown, very long notes and large synced libraries. Scans still read all UTF-8 notes into memory. External moves are rediscovered by path. Per-note device history is remapped on in-app moves only. Structured YAML values are displayed read-only. Metadata edits may reformat YAML.
- [ ] Verify touch controls, screen readers, non-US shortcuts, all native window states and both languages on Linux, Windows and macOS. Native OS and provider errors can appear in their original language.
- [ ] Verify PDF pagination, images, multi-page PDF navigation, OS file associations and save dialogs on all three systems. The PDF exporter rasterizes the rendered page.
- [ ] Check live subscription login, cancellation, expiry and reconnection with two real MCP services. Current retrieval sends locally selected excerpts. Connection status and source attribution need end-to-end checks. The assistant assumes trusted read-only tools. No company URL was supplied.
- [ ] Run protected CI, inspect draft artifacts and latest.json, verify platform signatures, notarisation, disabled updates, offline checks, failed downloads and an upgrade from the prior build. The local build has no release verification key. Turning off automatic checks does not abort an already started updater download.
- [ ] Publish only with authorization. No remote changes were made. Complete a two-machine Dropbox or kDrive pilot, including conflict copies, account permissions and offboarding. Optional store distribution remains a later decision.

## JSON settings and Linux desktop integration

- [x] Move preferences and library registration to native configuration files. Import browser data and drafts on the first successful save.
- [x] Verify startup, pending writes, failure handling and restart with automated tests.
- [x] Match GNOME window identity to the installed desktop entry and verify the rebuilt AppImage with an isolated profile.

Verified on Linux with 10 Rust, 14 Vitest and 14 Playwright tests. An upgrade from the previous 0.1 AppImage with a temporary WebKit profile preserved library selection, theme and earmarks across restart. The new window reported the matching GTK application ID and a 128×128 icon under Xvfb. Visual inspection in GNOME Shell on Wayland remains open.

## Linux application data directory

- [x] Move the profile before creating the WebKit window and keep GTK identity unchanged.
- [x] Test fresh starts, repeat migration, destination conflicts and SQLite sidecars. Update the project skills.
- [x] Verified the AppImage upgrade and restart on an isolated XDG profile. The original directory identity, library settings, recovery data, Codex state, server launcher, search index and GTK ID were preserved. All 41 tests and three skill validations passed.

## Linux cache separation

- [x] Route search indexes and WebKit caches to the XDG cache directory. Retire the completed profile, registry and browser migrations.
- [x] Update the desk, library and release skills.
- [x] Verified cache recreation with the packaged AppImage and an isolated XDG profile. Full-text search, settings, drafts and recovery data survived a cache reset. All 40 tests and three skill validations passed.

## Local AppImage build time

- [x] Measure an unchanged build and identify repeated compilation and packaging work.
- [x] Enable incremental compilation and reuse verified frontend and bundle outputs.
- [x] Batch Debian library ownership lookups and check packaged notices against the original.
- [x] Test cache invalidation and failed builds, benchmark repeat builds and document the workflow.
- [x] Verify **Run Notolith** and launch the packaged app with isolated settings. All 62 Linux tests passed. An unchanged AppImage build fell from 54.92 seconds to 1.19 seconds. Repeating the full installation took 1.51 seconds. Adding and removing a frontend asset took 39.24 and 35.28 seconds respectively.
