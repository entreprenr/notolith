# Claude integration

- [x] Inspect the existing providers and verify Claude Console sign-in, API billing, model discovery and Messages tools. No separate spec.md exists.
- [x] Bundle the official ant client for each desktop target. Check the archive digests, notices and Linux packaging.
- [x] Use an isolated Console profile. Test the browser callback, cancellation, refresh, restart and sign-out with disposable credentials.
- [x] Load the workspace model catalog and call the Messages API with the existing library scope, read-only tools and cancellation.
- [x] Add Claude to settings and chat. Verify independent accounts, model choices, routing, conversation history and error recovery.
- [x] Use the ChatGPT logo for Codex, the Mistral M and Claude’s starburst in settings, provider selectors and chat. Inspect light and dark themes.
- [x] Update the project documentation and skills. Run automated checks and verify the Linux package.

## Verification

- 57 frontend unit tests, 118 browser tests and 51 native tests passed. The native tests used local OAuth and API fixtures. The optional live MCP test was skipped.
- Built and launched the Linux AppImage in an isolated desktop session. Verified the packaged CLI, launcher, provider icons, Claude Console browser handoff and cancellation.
- Live Claude account approval and billable API calls were not performed. macOS and Windows packages were not run.
