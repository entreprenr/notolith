# Local Ollama integration

- [x] Review the assistant flow, local server, official Ollama API and authentication. No separate spec.md exists.
- [x] Connect on demand to the default loopback address or a custom local port. Persist the choice, handle restoration, disconnect and retry without OAuth.
- [x] Discover installed local chat models and capabilities. Support refresh during downloads, preserve the selected tag and prevent cloud fallback.
- [x] Send chat through the native API with scoped note access, supported read-only tools, images, cancellation and a fallback for chat models without tool calling.
- [x] Integrate the Ollama logo, settings, provider routing, separate conversations, error handling and translations.
- [x] Verify with local fixtures and the installed server. Run the test suites, build the Linux AppImage and update documentation and project skills.

## Verification

- Passed 61 frontend unit tests, 121 browser tests and 56 native tests. The optional public MCP test was skipped. Formatting and Clippy checks passed.
- Built the Linux AppImage. Connected to the default local server in a disposable desktop profile and selected an installed Qwen model. With Ollama enabled for one library, the model read the test note, answered correctly and provided a source link.
- Reopened the final AppImage with that profile. Verified automatic reconnection, the selected model, library override and restored chat. Windows and macOS were not run.
