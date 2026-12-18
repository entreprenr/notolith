---
name: notolith-desk
description: Update the Notolith reading desk, live preview, dialogs, themes, keyboard commands and JSON preferences. Verify persistence and interactions across layouts and languages.
---

Compare the relevant section of `.agents/specs/initial-development/spec.md` with `mockup.html` beside it. The mockup contains simulated data and sign-ins. Keep fixtures in tests.

- Follow `src/commands.ts` for command names, bindings and targets. Exercise toolbar, focused sidebar row, page and context menu where applicable. Include Escape, focus return, and Tab leaving CodeMirror without editing text.
- Keep note identity, selection, drafts and scrolling stable while changing the window shape. A square window has one page. Check a landscape spread with a clip and an odd final note.
- Use the existing palette variables and local typefaces. Check Modern and Medieval in light and dark. Translate owned labels via `src/de.ts` and keep user content literal.
- Route general and per-library changes through `src/store.ts` and `src/settingsStorage.ts`. Load settings before starting the assistant and updater. Keep defaults and validation compatible with older files. Key preferences and drafts by canonical library path.
- Keep settings and drafts in native JSON files. Initialize missing files from defaults and report invalid JSON without overwriting it. Ignore browser storage and old registry backups.
- Flush pending writes before switching libraries, closing or relaunching. Confirm that clearing the cache with the app closed preserves settings and drafts.
- For persistence changes, run `pnpm test` and cover rapid edits, failed saves, missing files and restart with two libraries in `src/settings.test.ts` and `tests/desk.spec.ts`. The browser fixture simulates native files in session storage.
- Run `pnpm build` and `pnpm e2e`. The Playwright fixture supplies Tauri IPC in memory. Verify native window controls, file dialogs and shortcuts in `pnpm tauri dev` when affected.
