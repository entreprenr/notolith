# Codex integration

- [x] Trace the current sign-in, chat, library and packaging paths. No existing feature specification was present.
- [x] Ship a pinned native Codex runtime with each desktop build and verify its protocol without an installed CLI.
- [x] Connect browser sign-in, account restore, cancellation and sign-out.
- [x] Let Codex discover and read notes and attachments on demand within the enabled library. Preserve current-note scope and omit MCP from chat.
- [x] Test permission changes, tool results, errors and packaging. Update setup and privacy documentation.

Linux verification passed with the packaged AppImage up to the OpenAI browser handoff. The native app and bundled Codex completed a nested note lookup against a local model fixture. Live ChatGPT authentication and Windows and macOS packaging remain unverified.

## Code Mode follow-up

- [x] Reproduce the missing Code Mode host warning with the bundled runtime.
- [x] Ship the helper alongside Codex on all platforms and surface startup failures.
- [x] Verify search and read through Code Mode in the extracted AppImage with a local model fixture, then compare the installed image with the tested build. Live account retest pending.
