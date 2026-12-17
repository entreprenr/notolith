---
name: notolith-desk
description: Change the Notolith reading desk, live preview, dialogs, themes or keyboard commands and verify interaction across layouts and languages.
---

Compare the relevant section of `.agents/specs/initial-development/spec.md` with `mockup.html` beside it. The mockup contains simulated data and sign-ins. Keep fixtures in tests.

- Follow `src/commands.ts` for command names, bindings and targets. Exercise toolbar, focused sidebar row, page and context menu where applicable. Include Escape, focus return, and Tab leaving CodeMirror without editing text.
- Keep note identity, selection, drafts and scrolling stable while changing the window shape. A square window has one page. Check a landscape spread with a clip and an odd final note.
- Use the existing palette variables and local typefaces. Check Modern and Medieval in light and dark. Translate owned labels via `src/de.ts` and keep user content literal.
- Run `pnpm build` and `pnpm e2e`. The Playwright fixture supplies Tauri IPC in memory. Verify native window controls, file dialogs and shortcuts in `pnpm tauri dev` when affected.
