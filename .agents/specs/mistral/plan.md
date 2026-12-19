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
- Live sign-in and chat were subsequently confirmed with API credits. Windows and macOS packaging remain unverified.

## Account model selection and API access

- [x] Verify Mistral's plan, error and model API documentation and inspect Codex model selection.
- [x] Fetch and validate the signed-in workspace's model list, use the chosen model for the whole request and distinguish billing and permission errors.
- [x] Add independent model settings, retry and status messages for both accounts and preserve older settings.
- [x] Verify requests, failure cases, restart and account switching. Update the documentation and desk skill.

The loopback API verified model discovery with workspace credentials and the selected model across both requests in a tool exchange. The desktop fixture verified both accounts, retries, restart, retired choices, cancellation and English and German settings. The Linux AppImage built successfully. Live model discovery and model switching still need verification against Mistral Cloud.

## Separate conversations

- [x] Use the selected provider’s history for the visible conversation, recent prompt context and Clear chat. Preserve older Codex exchanges and the library’s unsent draft.
- [x] Show a provider-specific pending indicator with a reduced-motion style.
- [x] Verify switching, clearing in both directions, restart, cancellation and failed saves with the desktop fixture.

## Session renewal and recovery

- [x] Reproduce temporary refresh failure, successful renewal across process restarts, and invalid grant followed by missing credentials with the bundled Vibe client and a disposable keyring.
- [x] Protect credential rotation during cancellation. In the local fixture, interrupting Vibe just after rotation reproduced the rejected renewal on the next request.
- [x] Offer direct sign-in for missing or rejected credentials and retry for temporary restoration failures. Verify that reconnecting preserves account separation, model choice, history and draft.

The reproduction uses a local issuer. The cause of the reported account’s rejected or missing credentials remains unconfirmed.
