# Notolith 1.0.0

- [x] Enable Desktop, run it on main and inspect previous failures.
- [x] Configure tag-restricted updater secrets and embed the public key.
- [x] Verify install names and automatic and manual updates.
- [x] Add Release all with duplicate protection and validate release packages.
- [x] Resolve CI failures and verify all three platforms.
- [x] Publish the verified draft and check public downloads.

[Main verification](https://github.com/entreprenr/notolith/actions/runs/50636885061) and the [release run](https://github.com/entreprenr/notolith/actions/runs/50636906233) passed. The [published release](https://github.com/entreprenr/notolith/releases/tag/v1.0.0) has 29 accessible assets. The installer and updater package digests match the Actions artifacts. All four version-bound update signatures verified.

The native updater reported 1.0.0 current and installed the public AppImage over a disposable file using a simulated older version. Altered bytes were rejected. Browser tests covered Settings and restart requests with simulated native commands. The local AppImage launched under Xvfb. Windows and macOS packages were inspected without interactive installation. Release all rejected a second attempt at 1.0.0.
