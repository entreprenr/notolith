# Mistral integration

- [x] Trace Codex, library permissions, persistence and MCP. No separate spec.md is present. Check Mistral's released Vibe client and Cloud API.
- [x] Bundle the pinned Vibe client and verify browser OAuth, restoration and sign-out without an installed CLI.
- [x] Route native chat requests to the authorized provider. Reuse scoped tools, receipts and cancellation.
- [x] Add separate accounts, default and per-library provider choices, localized labels and provider-scoped chat context.
- [x] Test mock chat, sign-in, persistence and cancellation. Check packaging and update docs and skills.

## Verification

- Built the Linux AppImage and checked browser handoff to Mistral in a disposable desktop profile. Verified cancellation and the saved default and per-library override.
- Tested Vibe with a local OAuth issuer and isolated keyring, including callback state, PKCE, restoration, workspace headers and sign-out. Used a loopback Responses API to check tool calls, images and text.
- Tested provider switching, permissions, history isolation, current-note scope and migration with native, frontend and browser tests.
- Live Mistral account sign-in and chat and the Windows and macOS packages remain unverified.
