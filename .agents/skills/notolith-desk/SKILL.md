---
name: notolith-desk
description: Update the Notolith reading desk, live preview, dialogs, themes, keyboard commands and JSON preferences. Verify localStorage migration and interactions across layouts and languages.
---

Compare the relevant section of `.agents/specs/initial-development/spec.md` with `mockup.html` beside it. The mockup contains simulated data and sign-ins. Keep fixtures in tests.

- Follow `src/commands.ts` for command names, bindings and targets. Exercise toolbar, focused sidebar row, page and context menu where applicable. Include Escape, focus return, and Tab leaving CodeMirror without editing text.
- Keep note identity, selection, drafts and scrolling stable while changing the window shape. A square window has one page. Check a landscape spread with a clip and an odd final note.
- Use the existing palette variables and local typefaces. Check Modern and Medieval in light and dark. Translate owned labels via `src/de.ts` and keep user content literal.
- Route general and per-library changes through `src/store.ts` and `src/settings.ts`. Load settings before starting the assistant and updater. Keep defaults and validation compatible with older files. Key preferences and drafts by canonical library path.
- On Linux, load the WebKit profile from `~/.local/share/notolith/` (or the XDG override). Keep window creation after the native data move in `src-tauri/src/data.rs` so upgrades from pre-JSON builds can still read browser settings.
- Reserve `localStorage` for migration. Import only when the corresponding JSON file is missing. Remove only recognized keys after that file saves successfully. Surface invalid JSON without replacing it. Flush pending writes before switching libraries, closing or relaunching.
- For persistence changes, run `pnpm test` and cover rapid edits, failed saves, migration and restart with two libraries in `src/settings.test.ts` and `tests/desk.spec.ts`. The browser fixture simulates native files in session storage.
- Run `pnpm build` and `pnpm e2e`. The Playwright fixture supplies Tauri IPC in memory. Verify native window controls, file dialogs and shortcuts in `pnpm tauri dev` when affected.
