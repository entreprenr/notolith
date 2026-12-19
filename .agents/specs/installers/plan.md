# Desktop installer builds

- [x] Review packaging, release targets and IntelliJ configurations. The user request is the specification.
- [x] Stage the correct assistant clients for Windows x64, Apple Silicon and Intel macOS without changing the Linux payload.
- [x] Cross-build and inspect a Tauri NSIS installer with the same upgrade identity as the release workflow.
- [x] Cross-build both macOS apps and verify their DMG contents.
- [x] Add build-only IntelliJ actions for Windows, macOS and all platforms including the AppImage.
- [x] Update docs, release guidance and automated checks. Run the combined build and record results.

No publishing, signing credentials or installation on the host. Native launch and Windows upgrade testing need their respective operating systems.

## Verification

- Build all finished on x64 Linux for 0.1.0. Extracted the NSIS payload and checked x64 executables, Tauri's bundle marker, WebView2, licenses and assistant clients. Inspected the generated NSIS version comparison, upgrade paths and previous-folder lookup.
- Verified both DMG checksums, the Applications link, executable permissions, Mach-O architectures, deployment targets and staged clients. The rcodesign verify command reported an empty CMS for the ad-hoc signature. Independently verified every main executable code page, Info.plist and CodeResources digest and the nested helper code directory hashes. Apple verification and notarization remain release checks.
- Matched the AppImage clients against the Linux originals. The unbundled Linux debug build, TypeScript, formatting, 68 unit tests, 161 browser tests and 56 native tests passed. The opt-in live MCP test was skipped.
