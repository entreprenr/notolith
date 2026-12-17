---
name: notolith-release
description: Check Notolith desktop builds, release workflow, updater artifacts and upgrade readiness for a proposed version.
---

Compare the release tag with package.json, src-tauri/Cargo.toml, the lockfiles and src-tauri/tauri.conf.json. Match the GitHub repository used by the updater endpoint, version links and release workflow.

1. Run the checks in README.md. Verify the Linux AppImage, Windows installer and macOS DMG on their target systems.
2. For a draft release, inspect latest.json. Check each platform and architecture, version-specific HTTPS URL and signature against the corresponding uploaded package. Keep private signing material in release secrets.
3. Test an upgrade from the preceding stable release with a disposable library. Cover offline checks, a bad signature, disabled updates, deferral, pending edits and relaunch. Confirm the installed version and restored library state.
4. Report which checks ran and what remains. Treat publication as a separate external action requiring authorization.
