# MCP servers

- [x] Inspect the existing per-library settings, Codex protocol and library tools. No MCP specification was present.
- [x] Verify a public example with the bundled runtime. Frankfurter exposes exchange rates over HTTPS without a key.
- [x] Discover tools when connecting and start OAuth only for servers that need it. Keep credentials in the OS store.
- [x] Scope servers to enabled libraries and the servers selected in chat. Preserve note lookups and cancellation.
- [x] Add a Frankfurter example, connection feedback, chat controls and German labels.
- [x] Only offer tools explicitly marked read-only and check again before automatically allowing each call. Verify direct calls to writable and unmarked tools are blocked.
- [x] Verify the packaged app with a disposable library, mock model, live Frankfurter and a random-code server. Disconnect the code server and verify the other sources still work.
- [x] Test discovery, automatic calls, errors, persistence and isolation. Update the README.
- [x] Verify automatic calls in the packaged app without any interaction after sending the question. Check that disconnecting still prevents calls.

## Notolith as the MCP client

- [x] Trace provider coupling, library permissions and existing server settings. No separate spec.md is present.
- [x] Use the Rust MCP SDK for HTTP and trusted stdio transports, discovery and read-only calls.
- [x] Register Notolith for browser OAuth. Scope credentials to the library and endpoint, refresh them and remove them on disconnect.
- [x] Route only selected tools to Codex as dynamic tools and record results inside Notolith.
- [x] Support connecting without a ChatGPT session and reconnecting existing OAuth entries. Update translations and documentation.
- [x] Test local OAuth, restart, revocation, cancellation, filtering, browser settings and the packaged app.
- [x] Verify Frankfurter conversion and Notion discovery separately. Verify the AppImage with a disposable GNOME keyring and local OAuth server, including a private lookup after restart and credential removal on disconnect.
