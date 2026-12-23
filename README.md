# Notolith

Notolith is a desktop Markdown editor for local folders. Its [interface](docs/behavior.md#settings-and-updates) is available in English, German, French and Italian.

- Edit offline with [shortcuts](docs/features.md#common-default-shortcuts), [live preview, automatic list renumbering and syntax highlighting](docs/behavior.md#editing-and-metadata). Drag checkboxes to reorder and nest tasks.
- [Resize the sidebar and read on one or two pages](docs/behavior.md#layout-and-controls). Switch between recent notes with **Ctrl+Tab**. Choose from [seven Modern palettes or the Medieval theme](docs/behavior.md#settings-and-updates) in light or dark mode for each library.
- Organize notes with [folders and tags](docs/behavior.md#folders-and-tags), bookmarks, [Wikilinks, embeds and backlinks](docs/behavior.md#links-and-embeds). [Paste, reuse, rename or clean up attachments](docs/behavior.md#attachments-and-pdf-export).
- Search across a library and review replacements before applying them. [View PDFs and export notes with inline images, selectable text, highlighted code and a linked table of contents](docs/behavior.md#attachments-and-pdf-export).
- [Proofread a note](docs/behavior.md#ai-proofreading) or [ask about notes and attachments](docs/behavior.md#ask-your-library) with Codex, Mistral, Claude or local Ollama. Chats stay separate by provider and library. Cloud clients download directly from their providers on first sign-in.

## Install

Choose a package from [GitHub Releases](https://github.com/entreprenr/notolith/releases). If your platform has no published package yet, [build from source](docs/development.md#build-a-desktop-package).

- **Windows x64** — Run the unsigned `-setup.exe` installer. SmartScreen may warn about the unknown publisher.
- **macOS** — Open the `aarch64.dmg` for Apple Silicon or `x64.dmg` for Intel and drag Notolith into Applications. These ad-hoc signed builds lack notarization. If Gatekeeper blocks a trusted download, use **System Settings → Privacy & Security → Open Anyway**.
- **Linux x64** — Move the `.AppImage` to a permanent folder, allow execution in its file properties and launch it once to register the desktop shortcut. Updates refresh the versioned filename and shortcut.

Only proceed with downloads you trust. [App updates](docs/behavior.md#settings-and-updates) are signed separately. Check manually in **Settings → General → App updates**.

Open **Settings → Libraries → Add library** and choose a folder of Markdown files. Keep backups, especially in synced folders. [Review affected links](docs/behavior.md#renames-merges-and-deletion) before moving notes or folders to the system trash. Notolith [retries failed saves and checks for interrupted saves at startup](docs/behavior.md#autosave-and-conflicts).

## Develop

Install Node.js 24, pnpm 10, stable Rust with Cargo and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/). Run these commands from the repository root with optional dependencies enabled.

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

On x64 Linux, [Verify](docs/development.md#automated-checks) runs the tests and [Build all](docs/development.md#cross-build-from-linux) makes the four installers. [Release all](docs/development.md#versioning-and-releases) builds locally and uses GitHub for signing and publication.

[Features](docs/features.md) · [Behavior](docs/behavior.md) · [Architecture](docs/architecture.md) · [Development](docs/development.md)
