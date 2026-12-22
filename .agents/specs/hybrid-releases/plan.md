# Hybrid releases

- [x] Inspect the release workflow, local cross-builds, signing boundary and timings. The request in chat is the specification.
- [x] Optimize verification and the native release fallback. Keep cross-platform checks available, parallelize Playwright, reduce duplicate builds and cache Rust dependencies for native packaging.
- [x] Build and check the six unsigned release assets locally, including Mac app archives from the signed bundles used for the DMGs.
- [x] Route local releases to GitHub for signing only. Bind uploads to the tag, retain version and duplicate guards, and check the draft before publishing. Keep native builds available as a separate action.
- [x] Reproduce and fix the intermittent recovery lock failure and repeat the Rust suite.
- [x] Match the published Linux glibc 2.39 requirement with a local Ubuntu 24.04 build and smoke-test the AppImage.
- [x] Test both paths with isolated publication fixtures and real local packages. Verify workflow syntax, checksums and rejection cases without publishing a release.
- [x] Update the release skill, run configurations and user documentation.

## Verification

- The warm release dry run took 3 minutes 16 seconds. All 148 Vitest, 254 Playwright, 87 Rust and 5 native client checks passed. The Rust suite also passed 12 consecutive runs after the recovery fix.
- The local AppImage matched the published glibc 2.39 baseline and launched under Xvfb. Checked the desktop launcher, Windows payload, both Mac app architectures, signatures and matching updater executables.
- Actionlint and ShellCheck passed. A temporary SHA-256 repository and disposable key exercised the local handoff, signature verification and 11 draft checksums with mocked GitHub calls. The native draft verifier also passed against the original 1.0.3 release files.
- No production tag or release was created. Hosted execution of the revised workflow and installation tests on Windows and macOS remain unverified.
