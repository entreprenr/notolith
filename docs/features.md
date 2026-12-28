# Feature inventory

[Install Notolith](../README.md#install) · [Behavior and examples](behavior.md) · [Architecture](architecture.md) · [Development](development.md)

Editing, browsing, search and PDF export work locally. Cloud AI, remote MCP services and release checks use network connections.

## Libraries and navigation

- Register local folders, open them from a picker, cycle through them, change their order and remove them from Notolith. Reopen the last library on startup.
- Browse a combined folder and tag tree with note counts and empty folders. The sidebar highlights the current note and reveals its bookmark or folder when you open it from elsewhere.
- Page through all notes, one branch, recent notes or bookmarks. Use page controls, keyboard shortcuts or horizontal swipes. See the current section and position.
- Revisit the ten most recent notes, forget an entry or clear the list. Bookmark notes, drag them into reading order and pin one as the library’s home.
- Keep the title visible while scrolling and save each note’s scroll position. Add and reorder named web links in the sidebar.

## Reading and editing

- The book adapts to the space beside the sidebar. On one page, scroll past the note to see tags, backlinks and properties. On two pages, the facing page shows these details and a clickable table of contents. Clip a read-only note there for reference while editing another.
- [Resize or collapse the sidebar](behavior.md#layout-and-controls), enter fullscreen and zoom the pages from 60% to 200%.
- Edit Markdown in place with line wrapping, undo and redo. Preview headings, emphasis, strikethrough, horizontal rules, quotations, code, tables and nested lists. Separate lists with a blank line.
- In the preview, click a checkbox to complete a task or [drag it to reorder, indent or outdent the task](behavior.md#editing-and-metadata) with its children. Remove completed tasks with **×**.
- Create notes with an optional folder and tags, rename or move them, copy a relative or absolute path and reveal the file in the system file manager.
- [Autosave](behavior.md#autosave-and-conflicts) retries locked files in the background. Review unsaved notes together, retry individual files and keep local drafts when closing.
- Pick up external changes, resolve competing edits and reveal a recovery copy of the discarded version.

## Organization and links

- Create physical folders and assign nested YAML tags. Complete paths with the keyboard, use tag and folder chips, or drop a note on a branch to tag or move it.
- Rename and merge branches, convert tags to folders with optional note moves and convert empty folders back to virtual tags.
- Review referring notes before moving a note or nonempty folder to the system trash. Folder previews show content counts and links from outside the folder.
- Configure and reorder property names for each library. Edit scalar front matter, open URLs in values, view structured fields and inspect file creation and modification times.
- Follow Markdown links, Wikilinks, aliases, headings, block references, PDF page links and web links. Complete note, alias, attachment, heading and block references. Wrap selected text as a Wikilink or paste a web address over it to make a labeled link.
- Create a missing Wikilink target, embed notes or excerpts, and size inline images. [Edit links and images](behavior.md#links-and-embeds) with Ctrl+click or Alt+click, or click beside a full-width image.
- Follow incoming references and update resolved links when moving notes or folders.

## Search and replace

- Search across the active library by filename, contents or both, including folder and tag matches in **Everything**. Browse snippets and open notes or matching attachments by keyboard.
- Find literal text or regular expressions in one note or all note bodies. Review match and file counts, select files, expand capture groups, replace one occurrence or apply a batch.
- See skipped files and undo the last successful replacement operation while the dialog remains open.

## Attachments and export

- Paste files at the caret or drop them anywhere in the note body. Paste existing attachments to reuse them in place. Images fit the page width and scroll into view. Selected text supplies the link label or image description.
- Browse the library’s `Attachments` tree, filter by path, sort by name, date or size and open referring notes.
- Rename attachments and update links across notes. Review affected notes before deleting a linked file or send unused attachments to the system trash after reviewing the list.
- View plain text, images and PDFs. Zoom images and PDF pages, navigate PDFs by page and fit to width or page. Open other formats with the system application.
- Export notes with selectable text, syntax highlighting in labeled code blocks and intact lines across page breaks. Choose whether to include the note title, folder and tags, a linked table of contents, properties (including Created and Modified) and page numbers. Notolith remembers your choices and the last export folder.
- Click **Cancel** or press **Escape** to stop an export in progress. Saved PDFs open in the default viewer for printing, with the file manager as a fallback.

## Preferences and desktop integration

- Choose English, German, French, Italian or the system language. Set the [theme and light or dark appearance](behavior.md#settings-and-updates) per library. Modern offers seven color palettes. Medieval uses handwriting for the library switcher, top-level menus and all sidebar counts. Book pages feature gold-framed initials, ornamental dividers and five hand-drawn checkbox variations.
- Find commands by name or shortcut, reassign keys, check conflicts and reset individual bindings or all shortcuts. Use context menus, keyboard navigation and touch actions.
- Restore window size, maximization and [position where supported](behavior.md#layout-and-controls). Use native folder and PDF save dialogs, window controls and external URL handling. Linux AppImages register a desktop launcher and icon.
- View installed and last checked versions, open release notes, control automatic checks, check manually, defer installation or install and restart in updater-enabled builds.

## Optional assistant

- [Sign in to ChatGPT, Mistral or Claude Console](behavior.md#ask-your-library) in your browser. Each cloud client downloads on first sign-in and stays cached across updates.
- Connect to a running [local Ollama server](behavior.md#ask-your-library) without signing in. Refresh the model list after a download and choose an installed chat model.
- Choose a default provider, override it per library and enable AI separately for each library.
- Pick a model from each connected account and set the reasoning effort for Codex. Mistral and Claude chat require API access.
- [Proofread a note](behavior.md#ai-proofreading) and review spelling, grammar and punctuation corrections individually or together.
- [Translate a selection or note](behavior.md#ai-translation) into English, German, French, Italian or Rumantsch. Undo the translation in one step.
- Ask about the current note or the whole library. Provide on-demand read access to note text, paths, text attachments, images and PDF pages. Open source files from answers.
- Keep separate conversations for each provider in each library. Read Markdown answers, cancel a request or clear the active conversation.
- [Connect Model Context Protocol (MCP) servers](behavior.md#mcp-servers) over Streamable HTTP or trusted local executables. Use the Frankfurter preset, browser authorization, credential refresh and disconnect or removal.
- Include or exclude connected servers in chat. Inspect tool names, status and result previews for automatic calls to tools advertised as read-only.

## Common default shortcuts

Press **F1** to see current shortcuts grouped under **Reading desk**, **Note editor** and **Search**. Type to filter the list. **Escape** closes it even when a filter is active.

On macOS, use Cmd for Ctrl and Option for Alt. **Ctrl+Tab** and **Ctrl+§** keep the Control key. [commands.ts](../src/commands.ts) defines the defaults.

| Action | Shortcut |
| --- | --- |
| Add note, toggle note editing | Ctrl+N, Ctrl+E |
| Search, ask the library | Ctrl+F, Ctrl+K |
| AI proofreading | Alt+Shift+S |
| AI translation | Alt+Shift+T, then 1–5 |
| Bold, italic, strikethrough | Ctrl+B, Ctrl+I, Ctrl+Shift+X |
| Indent, outdent list items with automatic renumbering | Tab, Shift+Tab |
| Insert checkbox list | Ctrl+Shift+L |
| Insert inline code, insert code block | Ctrl+Shift+I, Ctrl+Shift+C |
| Replace | Ctrl+H or Cmd+Option+F on macOS |
| Switch library, cycle to next | Ctrl+O, Ctrl+Shift+O |
| Cycle through recent notes | Ctrl+Tab |
| Bookmarks, recent notes, all notes, attachments | Alt+1 through Alt+4 |
| Previous or next note | Alt+←, Alt+→ |
| Context menu, rename | Shift+F10, F2 |
| Add tag, add property | Ctrl+Shift+T, Ctrl+Shift+P |
| Pin as home, add or remove bookmark | Ctrl+Shift+H, Ctrl+Shift+B |
| Move note, export to PDF | Ctrl+Shift+M, Ctrl+P |
| Settings, toggle sidebar, fullscreen | Ctrl+Alt+S, Ctrl+§, F11 |
| Zoom in, zoom out, reset | Ctrl+Plus, Ctrl+Minus, Ctrl+0 |
