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
