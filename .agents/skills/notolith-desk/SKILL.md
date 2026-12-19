---
name: notolith-desk
description: Update the Notolith reading desk, live preview, dialogs, themes, keyboard commands and JSON preferences. Verify persistence and interactions across layouts and languages.
---

Read the corresponding specification in `.agents/specs/` when available. Verify the running desk using the Playwright fixture in `tests/desk.spec.ts`. Keep fixtures in tests.

- Follow `src/commands.ts` for command names, bindings and targets. Exercise toolbar, focused sidebar row, page and context menu where applicable. Include Escape, focus return, and Tab leaving CodeMirror without editing text.
- Keep note identity, selection, drafts and scrolling stable while changing the window shape. A square window has one page. Check a landscape spread with a clip and an odd final note.
- Use the existing palette variables and local typefaces. Check Modern and Medieval in light and dark. Translate owned labels via `src/de.ts` and keep user content literal.
- Route general and per-library changes through `src/store.ts` and `src/settingsStorage.ts`. Load settings before starting the assistant and updater. Keep defaults and validation compatible with older files. Key preferences and drafts by canonical library path.
- Keep settings and drafts in native JSON files. Initialize missing files from defaults and report invalid JSON without overwriting it. Ignore browser storage and old registry backups.
- Flush pending writes before switching libraries, closing or relaunching. Confirm that clearing the cache with the app closed preserves settings and drafts.
- For persistence changes, run `pnpm test` and cover rapid edits, failed saves, missing files and restart with two libraries in `src/settings.test.ts` and `tests/desk.spec.ts`. The browser fixture simulates native files in session storage.
- Run `pnpm build` and `pnpm e2e`. The Playwright fixture supplies Tauri IPC in memory. Verify native window controls, file dialogs and shortcuts in `pnpm tauri dev` when affected.
- For assistant changes, check browser sign-in, cancellation, restart and sign-out. Exercise `src/libraryTools.ts` with nested paths, attachments, large notes and current-note isolation. Verify that switching libraries or revoking access stops the request. Use disposable content and a mock provider for automated tests.
- For MCP changes, check that only tools explicitly marked read-only reach the model. Selected servers should work without any interaction after sending the question. Check that the native handler verifies each call against the current library, server, tool list and read-only annotation. Use `tests/mcp-example.py` in a temporary profile to compare the returned random code with the server log. Verify that unchecking or disconnecting a server prevents calls and that chat receipts reflect Notolith’s tool results. Keep public network tests separate from the automated suite.
- Connect MCP servers with ChatGPT signed out. Use `tests/mcp-oauth.py` to check Notolith registration, callback state, credential refresh and changed annotations. Verify restart, disconnect and removal with a disposable OS credential store. Check that Disconnect and Remove request revocation of current tokens when supported and still clear local credentials if the service is offline. Never include tokens in chat prompts, settings or test output.
- Use the signed-in Codex `model/list` catalog for model and reasoning effort options. Verify default and overridden requests, unavailable choices and restart. Keep model and effort choices specific to Codex.
- Test both accounts, the default provider and per-library overrides across restarts. A library with a signed-out provider must never fall back to another account. Switch providers during a request and verify that the pending reply is discarded and the draft survives. Check that prompts only use history from the selected provider and that older exchanges belong to Codex.
