# How Notolith behaves

[Feature inventory](features.md) · [Storage locations](architecture.md#local-storage) · [Troubleshooting](development.md#debugging)

Jump to [navigation](#opening-and-reading-notes), [editing](#editing-and-metadata), [folders and tags](#folders-and-tags), [links](#links-and-embeds), [conflicts](#autosave-and-conflicts), [search](#search-and-replace), [attachments](#attachments-and-pdf-export), [updates](#settings-and-updates), [chat](#ask-your-library), [proofreading](#ai-proofreading), [translation](#ai-translation) or [MCP](#mcp-servers).

## Libraries and file discovery

**Add library** opens the system folder picker. Notolith resolves the chosen folder to its canonical path, ignores duplicate registrations and opens a newly added library. A folder containing Notolith’s configuration, data or cache directory is rejected. Choose a dedicated notes folder.

| Inside the library | What appears |
| --- | --- |
| `Plan.md`, `Team/Plan.MD`, `Team/.draft.md` | Separate UTF-8 notes. Titles come from filenames without the extension. |
| `Team/Empty/` | A folder, even if it has no notes |
| `Attachments/Plan.md`, `Attachments/Scans/a.pdf` | Attachments, regardless of extension. The top-level folder name is case-insensitive. |
| `Team/Attachments/Plan.md` | A note, because only the top-level attachment tree is reserved |
| `.obsidian/`, `Team/.cache/`, `Attachments/.private/` | Contents excluded from normal scans, search and library tools |
| Symlinks and other files outside the attachment tree | No note or attachment entry. Symlinks are not followed. |

Scans read files without editing them. A note that cannot be decoded or changes size or modification time during a read can be omitted with an error. A directory read failure can interrupt the scan. An external sync client can propagate any changes made here.

**Remove** in **Settings → Libraries** unregisters the folder after confirmation. Files remain on disk. Removing the active library opens the first remaining library or the empty desk. Local preferences, drafts, history, recovery copies, credentials and search data can outlive registration. Disconnect servers and clear chat first if needed.

## Opening and reading notes

The illuminated splash appears in a fixed, centered 16:9 window for at least two seconds while the desk loads. It uses 60% of the screen height and scales down to fit narrow displays. The desk then opens with its [saved window layout](#layout-and-controls). If you need to [review interrupted saves](#autosave-and-conflicts), the review opens in the restored window before the library loads. The sidebar selector shows the active library without a separate notification.

- Startup selects the last registered library used, falling back to the first. On library activation, the pinned home note wins, then the first bookmark, then the first recent note, then the first note in **All notes**. An empty library offers **Add note**.
- The library order in Settings controls both pickers and the cycling shortcut. In **Switch library** (Ctrl+O), use Up and Down to move the highlight, Enter to switch or Escape to cancel. Cycling wraps around. Reordering leaves the current library open.
- **All notes** shows root notes directly below the branches. Its count and paging order cover the entire library, sorted by title in the interface language, with path as the tiebreaker.
- A branch lists and pages through direct matches. Its count includes descendants, counting each note once. For example, a root note tagged only `Projects/Alpha` counts under **Projects** and **Alpha** but appears directly only under **Alpha** and the library root.
- Selecting a branch with no direct matches follows its first child in sidebar order. This repeats until the first direct matches or an empty leaf. It can stop at an empty leaf even when a sibling has notes.
- Opening a note from **Search**, **Attachments**, a link or the recent-note switcher reveals it in **Bookmarks** if you bookmarked it. Otherwise the sidebar expands its full folder path under **All notes**. Paging through **All notes** also reveals each note in library order. Selecting a sidebar row keeps the list you chose.
- **Recent notes** keeps up to ten distinct notes. Selecting a row or paging through this list preserves its order. Opening a note elsewhere moves it to the top. Clearing recent entries leaves files and bookmarks alone. Pinning adds a bookmark. In Medieval, bookmarks appear as red satin ribbons that fold over the top of the book. A brass pin marks the home note. Unpinning keeps it, while removing the home bookmark also clears the pin.
- Hold **Ctrl** and press **Tab** to see the current library’s recent notes. The switcher highlights the most recent note other than the one on screen. Keep holding **Ctrl** and press **Tab** to cycle forward or **Shift+Tab** to go back. Release **Ctrl** to open the highlighted note, or press **Escape** to cancel.
- Previous and Next stop at the ends. Plain left and right arrows turn pages outside editable controls and the attachment browser unless rebound. A quick, mostly horizontal one-finger swipe turns a page away from screen edges, controls, focused editors and text selections.

### Layout and controls

Drag the title area of an open dialog or the dimmed background behind it to move the entire window. Popup menus still close when you click outside them.

Notolith remembers the window size and whether it was maximized when you quit. After a maximized restart, **Restore** returns to the previous normal size. Minimized and fullscreen views are temporary.

On Windows, macOS and Linux with X11 or XWayland, Notolith requests the saved position. It fits the window within one monitor’s work area to keep the title bar controls reachable. If the saved window no longer overlaps any monitor, it opens centered on the primary display.

On native Wayland, GNOME and KDE choose the position. [GTK cannot read global window coordinates on Wayland](https://docs.gtk.org/gtk3/method.Window.get_position.html). Notolith limits the requested size to fit any connected display and leaves placement to the desktop. It keeps the previous X11 position for future X11 sessions.

Drag the sidebar’s right edge to resize it. For 10-pixel steps, focus the divider with **Tab** and use **Left** and **Right**. The sidebar starts at 260 pixels and supports widths from 202 to 600 pixels. Notolith remembers your choice across restarts and temporarily narrows the sidebar when needed to leave 420 pixels for the viewer.

At a window width of 680 pixels or less, the sidebar collapses. Opening it overlays the book until you choose a note or dismiss the sidebar. Widening the window restores the previous sidebar state and width as space allows.

The book uses the space beside the sidebar. Two pages appear when that space is wider than it is tall and at least 520 pixels wide. A square or taller viewer shows one page, as does a window 680 pixels wide or narrower.

The note title and its divider stay visible as you scroll. In two-page view, the note is on the left and its details are on the right. **Clip to the side** replaces the details with a read-only reference that stays while paging. Chat and clipped notes share the same sheet. Modern uses square corners and a soft shadow. Medieval uses the sidebar parchment with slightly uneven edges and a small fold at the top right. In single-page view, Tags, Backlinks and Properties appear below the note body. Chat overlays the page and closes when opening a note.

In Medieval, a gold frame surrounds the first character of each note title on the page and in clipped notes. The initial uses [UnifrakturMaguntia](https://fonts.google.com/specimen/UnifrakturMaguntia), a blackletter font bundled for offline use. While you rename a note, the title uses a uniform typeface and keeps its original height so the text below stays in place.

Page zoom starts at 100% and changes in ten-point steps. It scales both pages independently of the surrounding controls. The attachment viewer has separate zoom controls. The reading page restores its saved scroll position for each library and path.

**Ctrl+§** toggles the sidebar. **Alt+1**, **Alt+2** and **Alt+3** open Bookmarks, Recent notes and All notes respectively and focus the section heading. These shortcuts reveal the sidebar, leaving fullscreen if needed. Use Up and Down to move between rows.

Right-click, long-press or use **Shift+F10** on a row for actions. The title bar identifies the target. Right-click another item to switch menus. After a right-click or long press, **↓** selects the first available action and **↑** the last. **Shift+F10** focuses the first action immediately. Note shortcuts target the focused row when available, otherwise the displayed note. Escape dismisses a dialog and returns focus to its opener when available. Outside dialogs, Escape leaves an editable field, closes a clip or chat, then exits fullscreen on successive presses. Tab and Shift+Tab show focus outlines as you move between controls. Clicking, tapping or using another shortcut hides them.

**Ctrl+E** toggles editing of the displayed note, even when a different sidebar row has focus. Returning to the editor restores the caret or selection. The shortcut leaves open dialogs and other text fields alone. **Escape** leaves the editor. If suggestions are open, the first press dismisses them.

In a dropdown, use arrow keys or type a prefix to highlight an option. Enter, Space or a click commits the highlighted choice. Escape, Tab or leaving the dropdown closes it without changing the value.

## Editing and metadata

**Add note** uses the selected physical folder or prefills a selected virtual tag. Choose a folder explicitly when multiple directories match. Enter a title without the extension. Notolith appends `.md`, creates an empty file unless tags require a header, opens it and focuses the editor. Existing paths cannot be overwritten. Click a title to rename the file. Enter or leaving the field commits the change, and Escape cancels.

Click rendered Markdown to edit its source at the position you clicked. Double-click to select a word or triple-click to select the whole Markdown line, excluding its line break. Drag across rendered text to select multiple lines. Selected lines show their Markdown source. Lists and code blocks stay open while the caret or any part of the selection is inside them. Leaving the editor restores the preview.

Select text in the note body and use a [formatting shortcut](features.md#common-default-shortcuts) to toggle bold, italic, strikethrough or inline code. The text stays selected so you can press the same shortcut again to remove the markers. With no selection, type between the inserted markers. Press the shortcut again to leave the closing marker behind or remove an empty pair.

**Ctrl+Shift+C** (**Cmd+Shift+C** on macOS) wraps the selection in a fenced code block or inserts an empty block at the caret. Press it again with the block contents selected to remove the fences.

From the start of a line, **Shift+Up** and **Shift+Down** extend the selection to the start of the previous or next Markdown line, even if it wraps. From within a line, they keep the caret near its original horizontal position. If a shorter line gets in the way, the caret returns to that position when the text is long enough.

The editor highlights the full line at the moving end of the selection. In Medieval, the parchment shows through the line highlight, inline code and code blocks. Inline code has rounded corners. Thin rules frame the top and bottom of each code block in both view and edit mode.

**Ctrl+Shift+L** (**Cmd+Shift+L** on macOS) starts a checkbox list with `- [ ] ` and leaves the caret ready for the first task. Press **Enter** to continue the list. On existing text, the shortcut adds a checkbox to the current line or each selected nonblank line. It preserves indentation, bullets, numbers and existing checkboxes.

A blank line between top-level list items starts a separate list, even when the markers match. Every blank line stays visible and clickable. Editing one list leaves the other in preview. Indented paragraphs and nested lists stay with their parent item.

In bulleted, numbered and checkbox lists, **Tab** nests an item under the preceding item and **Shift+Tab** moves it out one level. Continuation lines and nested items move with it. Select several sibling items to move them together. Both keys keep focus in the editor and leave text unchanged outside lists or when there is no level to move to.

Moving numbered items renumbers the affected levels in the Markdown. A new nested list starts at 1. Existing lists keep their starting numbers. Undo reverses the indentation and numbering together.

In the main preview, drag a checkbox up or down to reorder tasks. Drag right to nest the task under the item immediately above its current position, or left to move it out of its parent. To move a subtask between parents in one drag, pull it left, move it just below the new parent, then pull it right. Its siblings stay with the original parent.

The task moves immediately with its continuation lines and children. Release to keep the change or press **Escape** to cancel. One undo reverses the whole drag.

Click a checkbox to toggle just that task. Checking a parent leaves open subtasks readable. Click to the right of **×** to edit at the end of the checked line. Click **×** itself to remove the task and its children. Clipped and embedded content is read-only.

Trailing spaces on the last list item stay editable without adding a blank line in preview. In the preview, checkboxes take the place of bullets. Task text, including wrapped lines and additional paragraphs, starts at the same position as ordinary list text. Long items can still wrap differently while editing.

**Home** and **End** move to the start and end of the current Markdown line, even when it wraps across several rows. In a list, **Home** first moves to the text after the bullet, number or checkbox. Press **Home** again to reach the start of the line. **Shift+Home** selects all the way to the start, including indentation and list markers. **Shift+End** selects to the end.

When editing a heading, you can add or remove leading hashes to change its level. Blank lines in the Markdown control the spacing above and below headings in both themes. The note title separator provides the gap before the first line.

Block quotes show plain Markdown while you edit them. Press **Home** once to move past the `>` markers to the text and again to reach the start of the line. **Shift+Home** includes the markers.

Press **Enter** to continue a quote. Press **Enter** again on the empty quoted line to start a paragraph outside the quote. The preview preserves blank lines marked with `>` between quoted paragraphs.

A Markdown divider such as `---` on its own line after a blank line keeps the same height while you edit it. In the Medieval theme, a gold ornament marks the center of each rendered divider, including those below note titles and between sections.

Fenced code uses the same background, font and spacing in both modes. The preview reserves space for the hidden fences so the code stays in place.

Start a line with three backticks, optionally followed by a language name, and press **Enter**. Notolith adds a matching closing fence if needed and places the caret on a blank line inside. Starting a new block above existing blocks keeps them separate, even when they have no language names. To continue writing below the block, press **Enter** at the end of the closing fence. You can erase the block from the bottom up with **Backspace** without the closing fence reappearing.

To turn on syntax highlighting, start typing a language name after the opening backticks. Use **Up** and **Down** to browse matches. Press **Enter** or click a suggestion to complete the name and start writing inside a new block. If a closing fence already exists, only the language name changes. **Escape** dismisses the suggestions and keeps what you typed.

For example, type ```` ```sq ```` and choose **SQL**.

````markdown
```sql
SELECT COUNT(*) FROM MyTable;
```
````

Highlighting works offline in both the source and preview. Names such as `sql`, `js`, `python` and `bash` are case-insensitive. A missing or unrecognized name leaves the code plain. Notolith never guesses the language from the code.

For example, this file contributes a nested tag, an alias suggestion, a property and a heading.

```markdown
---
tags: [Projects/Alpha]
aliases: [Kickoff]
Author: Maya
---

## Decisions

- [ ] Review [[Plan]]
```

- A front matter block starts at the beginning of the file after an optional byte order mark. It opens with `---` and closes with `---` or `...`. One optional blank separator is hidden with the header. Body edits preserve the prefix and use the note’s newline convention.
- Front matter must be a YAML mapping or empty. A malformed or unterminated header raises **Invalid YAML**. Metadata changes reject it and autosave pauses for an invalid base. Repair the file externally and review pending edits before retrying.
- Click **+** beside **Properties** or press **Ctrl+Shift+P** to open the property menu below the button, aligned with its right edge. It opens above when space below is limited.
- **Settings → Properties** starts with **Author** and **Source**. Configured names appear first when present, then other fields. Removing a name from Settings leaves existing values in notes. `tags` is reserved. Structured values display read-only. Edited scalar values are written as quoted strings and clearing a value removes the field. Metadata edits can reformat YAML.
- Recognized web addresses in scalar properties open externally. Created and Modified come from the filesystem and can be unavailable.

## Folders and tags

A folder is a directory on disk. A manual tag comes from the `tags` scalar or list in YAML. A note’s containing folder contributes an implicit tag without a YAML write. A virtual branch exists while a note uses that tag or a descendant. Removing the last use also removes it from suggestions unless a physical folder or child branch remains.

Names match case-insensitively after Unicode normalization and trimming around slashes. Internal spaces matter, so `Sales & Marketing` and `Sales&Marketing` stay separate. Existing manual tags retain their spelling until edited. A branch can represent multiple physical paths, for example on a case-sensitive disk. File operations use the actual path.

- Right-click **All notes** or a physical folder for **Add folder**. Enter one new segment. A duplicate branch, dot folder, reserved root `Attachments` or invalid filename is rejected. Use conversion for an existing virtual tag.
- Use **Add tag** on a note or enter tags in **Add note**. Type `KB/Guides` to assign the child. Empty segments and `#`, commas, square brackets or newlines inside a tag are invalid. A leading `#` is stripped from input.
- Arrow keys highlight suggestions. Tab fills a highlighted path, or the first match for typed input, with a trailing slash. Enter assigns a tag. The current folder and already assigned tags are offered as prefixes only. **Add note** reserves three tag rows and floats suggestions next to the field.
- Under **Tags**, click the folder for **Rename folder…** or **Move note…**. A manual tag offers **Rename tag…** and **Remove tag**. Removing a tag affects only the current note.
- While dragging from recent notes or bookmarks, hover over **All notes** to reveal branches. Drop a note on a physical branch to move the file, or on a virtual branch to add a manual tag. Multiple matching directories prompt for a destination. Cross-library drops are ignored.
- **Convert to folder** creates the path and can move root notes explicitly tagged with that exact path. The move is off by default. Nested notes stay in place and manual tags remain. **Convert to virtual tag** removes an empty directory. An unused branch then disappears.

### Renames, merges and deletion

Choose **Rename note…** in a note’s context menu to change its filename. Renaming a tag or folder can affect multiple notes.

| Operation | Effect |
| --- | --- |
| Rename `Research/Guides` to `R&D/KB` | At equal depth, both levels change. Parent notes and sibling branches such as `Research/Lab` follow the parent. Descendants of `Guides` follow `KB`. |
| Rename `Research/Guides` to `KB` | Adding or removing levels moves only the selected branch and its descendants. |
| Rename a folder | Moves physical contents and updates matching manual tags throughout the library, including on notes outside the folder. |
| Rename a virtual tag | Updates matching YAML tags and descendants. Files stay where they are. |
| Merge tags | A collision at a changed level prompts with the destination and affected note count. Duplicate destination tags collapse to one per note. Stale notes can be skipped and reported. |
| Merge folders | Rename to the exact name of an existing physical destination at the highest changed level. Confirm to combine matching subfolders, including hidden items, and remove emptied source directories. A conflicting file or intermediate rename collision stops the merge. |

Merge prompts focus **Cancel**. Cancelling returns to the typed name. Folder operations recheck the relevant directory revisions. In-app moves remap reading positions, bookmarks, home, recent paths, the active note and clip, and attempt to repair resolved links. **A move can succeed even when a later link or tag rewrite fails.** Review reported files before retrying.

Deleting a note or a nonempty folder requires confirmation. The dialog warns about broken links and lists each referring note’s path once. For a folder, the list includes only notes **outside the folder** that link to notes inside it or its subfolders. The list follows the [backlink rules](#links-and-embeds) and refreshes when Notolith rescans the library. Folder counts include hidden contents, subfolders and other files.

**Move to trash** sends the note or the entire folder to the system trash. If the selected note or folder contents change or the trash is unavailable, Notolith stops and reports the error. Empty folders are removed immediately without using the trash. Deletions can sync to other devices. Links and tags in surviving notes stay unchanged.

## Links and embeds

Click a link to follow it or an image to open the viewer. In the note body, **Ctrl+click** or **Alt+click** either one to edit it (**Cmd+click** or **Option+click** on macOS). You can also click just outside either side of an image, within about 10 pixels, even when it fills the text column.

The caret sits at the end of the selection. For Wikilinks and embeds, the selection includes everything inside `[[…]]`, including folders, headings, aliases, image descriptions and widths. For example, `![[Maps/Route.png|320]]` selects `Maps/Route.png|320`. For Markdown links and images like `![Route](Maps/Route.png)`, only the destination `Maps/Route.png` is selected.

Click just left of a link to type before its opening brackets. When a link ends a line, click its right edge or the space after it to type after the closing brackets or parenthesis.

Type `[[` to see titles, aliases and attachment names with their paths. Selecting an alias inserts the target and a display label. Typing `[` with text selected wraps it in double brackets. Paste an HTTP or HTTPS URL over selected text to turn it into a Markdown link such as `[Read more](https://example.org)`. With no selection, the URL stays plain text.

| Example | Result |
| --- | --- |
| `[[Team/Plan]]` or `[Plan](../Team/Plan.md)` | Open a library note |
| `[[Plan#Decisions\|Summary]]` | Show “Summary” and jump to Decisions |
| `[[#Decisions#Budget]]` | Find Budget inside Decisions in the current note |
| `[[Plan#^item-1]]` | Jump to the line ending in `^item-1` |
| `![[Plan#Decisions]]` | Render the section through the next equal or higher-level heading |
| `![[Attachments/map.png\|320]]` | Embed a local image with a requested width of 320 pixels |
| `[[Attachments/report.pdf#page=3]]` | Open the PDF on page three |

After a target, type `#` for headings or `#^` for blocks. Start with `[[##` or `[[^^` to search across notes. **Choosing a block without an ID can edit the target note** by appending a generated ID.

Markdown paths prefer a location relative to the source and support URL encoding. Ordinary Wikilinks try the library-root path first, then the relative path and finally a unique suffix. Use a longer path for ambiguous names. A missing heading or block opens the note with a notice. Cycles and deep embed chains fall back to links.

When no suggestion matches a valid note title, choose **Create note** from the Wikilink dropdown with a click or **Enter**. **Add note** opens with the typed title and the source note’s folder. Confirming finishes the link with `]]` using the final title. Cancelling leaves your typing intact.

Click a missing, valid note Wikilink to open **Add note** with the linked title and source folder. You can change both. Creation retargets only the clicked occurrence if necessary, keeping its label and anchors. Cancelling or a filename collision leaves the link unchanged. Missing ordinary Markdown links and non-note files do not trigger creation.

Backlinks count each referring note once and omit self-references. Link discovery skips code spans, indented code and fenced code. Moves rewrite paths for recognized links that would otherwise stop resolving to the same file. Unresolved links, front matter and file changes made outside Notolith do not receive this repair.

## Autosave and conflicts

Edits appear immediately and create a local draft containing both the original text and the edit. Notolith schedules a note save after 450 ms of inactivity. If a write fails, for example while a sync client locks the file, Notolith silently retries up to ten times at five-second intervals. Each note has its own timer. You can keep typing or open another note. The next attempt uses your latest text.

Ordinary edits update the original file in place on Linux, Windows and macOS. This preserves **Created** and advances **Modified**. Files with no readable creation timestamp or multiple hard links use replacement instead. Replacing a hard link protects the other paths and can change the creation time of the edited path.

Before an in-place write, Notolith saves a temporary Markdown copy of the original text. If writing fails, it attempts to restore the original. A successful save or rollback removes the copy. A crash can leave a partial note and its recovery copy.

At startup, **Interrupted saves** lets you compare the first 300 characters of each affected note with its pre-save copy before drafts resume. Notolith checks registered libraries and skips files that already match either the original or the completed save.

- **Restore note** puts back the pre-save text and keeps a copy of the displaced file. It can recreate a missing note if its folder still exists. If the file changes during review, choose **Retry** to check again. A separate unsaved draft stays paused for conflict review when you open its library.
- **Archive copy** keeps the file on disk as it is and retains the pre-save copy in the recovery folder without asking again.
- **Reveal recovery copy** shows the full copy in your file manager. **Later** or Escape leaves pending copies for the next startup.

| Platform | Default recovery folder |
| --- | --- |
| Linux | `~/.local/share/notolith/recovery/` or `$XDG_DATA_HOME/notolith/recovery/` when set |
| Windows | `%APPDATA%\com.entreprenr.notolith\recovery\` |
| macOS | `~/Library/Application Support/com.entreprenr.notolith/recovery/` |

Pending copies use `Notolith-save-*.md` with a matching JSON file that identifies the note. Keep the pair together. Archived copies use `Notolith-*.md`. Recovery files can contain private text. Keep separate backups for version history.

After the last failed attempt, **Unsaved notes** lists affected files in the active library. Restore access and choose **Retry** beside a file to rescan and check its original text before saving. Saved files leave the list. Choose **Keep editing** or press Escape to dismiss the alert. The warning button in the footer reopens it.

Notolith watches the active folder and schedules a scan every minute. If the operating system runs out of file watches, the library still opens. External edits may take about a minute to appear. Reopening the library retries live watching. An external rename can look like a missing file plus a new note.

| State at rescan | Result |
| --- | --- |
| No draft | Show the disk version. If the current note disappears, try a nearby position in the list. |
| Disk matches the draft | Drop the redundant draft. |
| Draft matches its original and the file exists | Drop the draft and use disk contents. |
| Disk still matches the original | Keep the pending edit available to save. |
| Both versions changed | Pause autosave for that path and offer resolution. |
| File missing or unreadable | Keep the draft and continue pending retries. Restore access or the original file. Notolith won't recreate a missing note automatically. |

Competing edits need immediate review. Choose **Resolve** in the alert or on the affected note. **Use version on disk** keeps the disk file and saves the draft as a recovery copy. **Keep my version** saves a copy of the disk text before overwriting it. Notolith rechecks the reviewed version and offers **Reveal recovery copy** after resolution. There is no automatic text merge.

Closing the window attempts pending saves immediately. If any drafts remain, **Unsaved notes** appears even during the retry period. Retry the files and close again, keep editing, or choose **Close and keep drafts**. This last option requires a successful local draft save. Those changes stay on this device until Notolith can write the Markdown files. If settings fail to save, Notolith can ask whether to close without saving settings.

Switching libraries attempts pending saves and stores remaining drafts locally. Retries stop for the previous library. Opening a library again checks its drafts against disk and tries to save them. **Install and restart** requires the active library’s drafts to be cleared.

## Search and replace

**Search** uses case-insensitive substring matching across the open library, including pending edits. Use Up and Down to select a result, Enter to open it and Escape to dismiss the dialog. Alt+1 through Alt+3 change modes inside Search.

| Mode | Matches |
| --- | --- |
| Everything | Note filenames and text, folder and tag paths, attachment filenames |
| Filenames | Note and attachment basenames, including extensions |
| Contents | Full note text including YAML, excluding attachment contents |

Exact, prefix and partial note titles take priority in filename-aware searches. Indexed text hits help rank remaining matches. Branch-only matches usually follow direct hits. A trailing slash such as `Projects/` promotes matches on whole branch segments. Attachment results follow notes.

**Replace** starts on the targeted note. **All notes** expands the scope to the library. Only note bodies participate, including Markdown syntax, link targets and code. YAML and filenames are excluded.

- **Regular** matches literal text case-insensitively. **Regex** uses case-sensitive JavaScript global, multiline and Unicode matching. Replacement supports `$&`, `$1` through `$99`, `$<name>` and `$$`. Invalid patterns, searches exceeding 100,000 matches and scans taking longer than 1.6 seconds report errors.
- **Replace next** uses checked files if any are checked, otherwise all results, starting with the targeted note when it matches. **Replace in … files** reviews only checked rows. **Replace all** includes unchecked files too. The review shows totals and an example.
- Changed, invalid, paused or unwritable notes can be skipped. Successful writes stand. **Undo** reverses the last successful operation in this dialog and checks each file again. Closing the dialog discards this undo history.

## Attachments and PDF export

Drag files from your file manager into the note body to insert links where you drop them. To insert at the caret, copy or cut files and press **Ctrl+V**. On macOS, copy in Finder and use **Cmd+V** to copy or **Cmd+Option+V** to move.

- When the file manager supplies a path inside this library’s `Attachments` folder or its subfolders, Notolith links to the file in place, even if you cut it. It uses longer paths for duplicate names and encoded Markdown links for names containing characters such as `#` or `]`.
- Images use embeds such as `![[map.png]]` and fit within the note width. Notolith scrolls the image into view when it loads and leaves the caret on the next line. Other files use links such as `[[report.pdf]]`.
- Paste or drop onto selected text to use it as the link label, as in `[[report.pdf|Read the report]]`, or as the image description, as in `![[map.png|Walking route]]`. A drop elsewhere leaves that text intact.
- Notolith copies external files and saves images without a source path in the top-level `Attachments` folder, creating it if needed. Repeated names become `map (1).png`, `map (2).png` and so on. Characters that conflict with Wikilinks or library paths become underscores.
- Cutting an external file moves it and preserves its timestamps on the same filesystem. Across filesystems, creation time depends on platform support. If the copy succeeds but the original cannot be removed, Notolith inserts the link and shows a warning. Undo restores the note text and leaves the files in `Attachments`.

The sidebar counts all attachments. Filtering by path changes the table count. Click **Name**, **Created**, **Modified** or **Size** to sort and click again to reverse the order. An em dash (—) marks a missing timestamp. On narrow screens, scroll horizontally to see all columns. The link icon opens referring notes. Use **Right Arrow** to reach it and **Left Arrow** to return to the filename.

Right-click an attachment or focus it and press **Shift+F10** to open its menu.

- **Rename attachment** (**F2**) keeps the file in its folder. Edit the filename, including the extension if needed. Notolith updates resolved Wikilinks, embeds and Markdown links across the library, preserving labels, image widths and anchors.
- **Delete attachment** sends an unused file straight to the system trash. For a linked file, review the list of referring notes first. **Move to trash** leaves the links in those notes unchanged.
- **Clear unreferenced attachments** lists every unused file in the library, including files outside the current filter. Check the paths before choosing **Move to trash**. The command is disabled when every attachment has a reference.

The unused indicator and cleanup use the same [link rules](#links-and-embeds). Ambiguous paths, code examples, front matter and notes in excluded folders do not count as references. Notolith checks for changes before acting. If the OS cannot move a file to the trash, Notolith reports the error and leaves that file in place. Other files in the batch may already be in the trash.

### Viewing and exporting

- `.txt` opens as plain text. PNG, GIF, JPEG, WebP, AVIF, BMP and SVG open in the image viewer. At 100% an image fits the viewer.
- PDFs start in **Fit width**. **Fit page** shows the entire page. Both follow resizing and page changes until manual zoom or reset. Reset uses 100%. Left and right arrows change pages. The page counter shows the current page and total and cannot be selected. An out-of-range integer page is clamped to the document.
- Other files open with the system’s default application. Open only files you trust.
- Choose **Export to PDF** or press **Ctrl+P** to review the export settings. Notolith remembers changes across notes, libraries and restarts, even if you cancel.
- By default, the folder and tags appear below the note title. Page numbers appear at the bottom center of each page in multipage PDFs. You can turn each option off. Single-page PDFs never show a page number.
- **Show properties** is off by default. Enable it to include the note’s custom properties followed by **Created** and **Modified** at the end of the note. Dates match the note view, including **Unavailable** when the filesystem does not provide a timestamp.
- Enable **Show table of contents** to add a list of headings below the tags. Click an entry in the PDF to jump to that heading. Notes without headings disable this option and preserve your choice for other notes.
- Click **Export to PDF** or press **Enter** with the export button focused. A spinner appears beside the buttons while the PDF is generated. Click **Cancel** or press **Escape** to stop. With reduced motion enabled, the spinner stays still. Once the PDF is ready, choose a destination or cancel in the system Save dialog.
- The Save dialog starts in the folder of the last successful PDF export, even after a restart or a library switch. If that folder is gone, the dialog uses its usual starting location. Cancelling or failing to save leaves the remembered folder unchanged.
- After saving, Notolith opens the PDF in your default viewer so you can print it. If the system cannot launch a viewer, Notolith shows the file in the file manager or opens its folder. Cancelling the save or declining a replacement opens nothing.
- Exports request **Fit width** on the first page. On Linux, Notolith also passes this request directly to GNOME Papers or Evince when either is the default viewer. Viewers can ignore this request or remember the zoom for future documents.
- Exported PDFs use A4 pages with 18 mm margins. You can select, copy and search the text. Lines that do not fit move to the next page. Headings stay with the following line when space permits. Inline images keep their requested width within the page limits. Some viewers cannot copy symbols outside the embedded font’s character set.
- Code blocks with a recognized language use syntax highlighting in the PDF. The colors suit white paper even when the desk is in dark mode. Blocks with a missing or unknown language stay plain. Code remains selectable.
- The system Save dialog confirms replacement of an existing PDF. Notolith only asks for confirmation if adding or changing the extension to `.pdf` would replace a different file.

## Settings and updates

In **Settings → General → Language**, each language appears under its own name — **English**, **Deutsch**, **Français** or **Italiano**. The default **System** option follows the system language, including regional variants, and falls back to English for unsupported languages. Changes apply immediately across libraries and leave your notes untouched.

Shortcut overrides, sidebar width, page zoom, automatic updates, AI connections, the default provider and each provider’s model settings also apply across libraries.

In **Settings → Keyboard shortcuts**, the **Note editor** group contains the editing toggle and Markdown formatting and insertion commands. Notolith checks for shortcut conflicts across **Reading desk** and **Note editor** together. It checks **Search** modes separately.

Each library keeps its theme, appearance, color palette, sidebar links, configured properties, reading state, AI permission, servers, chat history and question drafts on this device. New libraries start in Modern light mode with the Green palette and AI disabled.

In **Settings → Themes**, select **Modern** and choose Green, Red, Blue, Yellow, Purple, Brown or Gray from **Color palette** beside **Appearance**. The preview updates immediately. You can preview and save another library’s colors without switching the desk. Medieval hides the palette selector and remembers your choice for when you return to Modern.

The palette changes interface colors, including warnings and bookmarks, while keeping the layout and typography intact. Gray uses grayscale throughout the Modern interface. Images, attachments and provider artwork retain their colors. Syntax highlighting follows light or dark appearance across both themes. Exported PDFs keep their own styling.

In packaged builds, automatic checks default to on at startup and every 24 hours. **Settings → General → App updates → Check for updates** starts a manual check even when automatic checks are off. A successful check records the version and time and links to its GitHub release. An available update downloads before the prompt. **Later** defers installation. **Install and restart** flushes edits, installs and relaunches. A failed check can be retried. Repeated checks reuse an already downloaded version. The updater verifies the package signature and version against the public key bundled with Notolith.

On Linux, the first launch after an update renames a standard AppImage in its current folder and updates the desktop shortcut. For example, `Notolith-1.0.4-x64.AppImage` becomes `Notolith-1.0.5-x64.AppImage`. Custom names stay unchanged. If the new filename is already taken or the folder prevents renaming, the shortcut continues to launch the updated app under its old name.

## Ask your library

The first time you sign in to Codex, Mistral Cloud or Claude Console, Notolith downloads only that provider’s client. You can follow the download in **Settings → AI integration** and cancel before the browser opens. Cloud services need internet access, a browser and an unlocked system credential store.

Notolith downloads clients only from their official sources and checks each file against a built-in checksum. If the download or verification fails, Notolith shows an error. Try signing in again or use **Retry** for a saved account. If the problem persists, check for a Notolith update. Notes and other providers stay available.

Signing out and updating Notolith keep the cached clients. A new client version, damaged files or clearing the cache can trigger another download when Notolith restores a saved connection or next needs that client. When upgrading from an installer with built-in clients, saved accounts can trigger a first download at startup.

For local chat, run [Ollama](https://ollama.com/download) on this computer and download a chat model. The [local Ollama API](https://docs.ollama.com/api/authentication) needs no account or API key.

1. Open **Settings → AI integration**. Choose **Connect to Ollama** for local chat. For a cloud provider, choose **Sign in to ChatGPT**, **Sign in to Mistral** or **Sign in to Claude** and finish in your browser. All four providers can stay connected.
2. Choose a **Default provider** for all libraries. Codex is the initial default. Each library can follow **Default** or select **Codex**, **Mistral**, **Claude** or **Ollama** explicitly. Turn on **Enable AI** for each library you want to use. Notolith never switches to a different provider when the selected one is unavailable.
3. Choose **Model** under each connected provider. The choices are independent. Use **Retry** if the list fails to load.
4. Click **Ask your library** at the bottom right of the desk or press Ctrl+K or Cmd+K. In Medieval, look for the brass clasp. On narrow desks, only the star icon appears on the button. The active library needs at least one note, attachment or enabled server. Check the provider name and logo in the conversation header, the scope and the checked servers before sending.
5. Press Enter to send or Shift+Enter for a newline. Follow source paths below an answer to open files that the assistant read.

**Ollama** uses `http://127.0.0.1:11434` by default. You can enter another HTTP loopback address with a port, such as `localhost:11435` or `[::1]:11434`. Notolith checks the address when you connect and remembers it across restarts. **Disconnect** lets you change the address and stops automatic reconnection. It leaves the Ollama service and installed models alone.

Choose a local chat model explicitly. If a download is still running, use **Refresh models** when it finishes. Cloud models and embedding-only models are excluded. If a model disappears, choose another one. If Ollama was stopped at startup, start it and choose **Retry**.

Models with tool calling can search and read files and use checked MCP servers. Vision support is needed for images and scanned pages. Models without tool calling receive text excerpts from the active note and up to two other matching notes in **Entire library** scope, or just the active note in **Current note** scope. They cannot read attachments or contact MCP servers. For offline use, uncheck remote MCP servers even with a local model.

**Codex** also offers **Reasoning effort**. **Default** follows the account’s recommended model and prefers low effort when supported. Unavailable choices fall back to the recommended model or a supported effort.

**Mistral** lists models in the signed-in workspace that support chat and tool calls. **Default** uses `mistral-small-latest` when available. If your selected model or the default is unavailable, choose another model before sending. Models without vision can read text, including text extracted from PDFs, but skip images and scanned pages.

**Mistral API access** is required for chat. Signing in and seeing the model list do not establish that API usage is funded. [Mistral Free mode](https://docs.mistral.ai/admin/billing-usage/usage-limits/) requires pay-as-you-go with prepaid credits for API calls. Plans that include API usage also work. Usage charges vary by model. If a request fails, check the [billing or permission error](https://docs.mistral.ai/resources/error-glossary) and retry your saved question.

The [Vibe browser flow](https://docs.mistral.ai/vibe/code/cli/api-keys-profiles) opens Mistral’s site and uses a temporary local callback. Signing in or out may also change the Vibe session on this device because Vibe can share system credentials across installations.

**Mistral sign-in** normally survives restarts. Vibe saves credentials in the system credential store and renews them when needed. If restoration fails, check your connection, unlock the credential store and choose **Retry** in **Settings → AI integration**. If the saved session is missing or rejected, choose **Sign in to Mistral** there. Reconnecting keeps your model choice, provider settings, conversation history and unsent question.

**Claude** uses [Claude Console sign-in](https://platform.claude.com/docs/en/manage-claude/authentication). Choose the organization and workspace you want to use when prompted. Notolith keeps its own local profile and renews the session when needed. Signing out removes that profile’s credentials and leaves your separate CLI profiles alone. If renewal fails temporarily, choose **Retry**. If the session was revoked, sign in again.

The model list comes from your Claude workspace. **Default** uses the newest active Haiku model. If the workspace has no active Haiku, or your selected model becomes unavailable, choose another model before sending a question.

**Claude Free** does not include API credits. You can keep the free chat plan and use the [same email for Claude Console](https://support.claude.com/en/articles/8987223-can-i-have-a-claude-account-and-a-console-account). Your Console organization needs [API billing or available credits](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage). Signing in and listing models can succeed before you have funded API usage.

**Entire library** is the initial scope. The selected provider receives the question, active note path, up to four recent exchanges with that provider in this library and any note excerpts or requested tool results. Older unlabelled exchanges belong to Codex. Tools can list paths, search note text and read current Markdown including YAML and pending edits. They can also read UTF-8 attachments, common raster images and individual PDF pages. Other binaries may appear by path only.

**Current note** requires an active note. It omits prior exchanges and limits local reads to that note. **Models with tool calling can use checked MCP servers in either scope.** Uncheck any server you want to exclude. The scope and checkboxes belong to the open chat view. Review them again after reopening it.

Each library keeps separate Codex, Mistral, Claude and Ollama conversations. Switching providers shows that provider’s questions, replies, sources and MCP receipts. Switching back or reopening chat restores the conversation. The unsent draft stays with the library.

While a question is pending, a spinner appears beside the provider’s name. It stays still if reduced motion is enabled. **Cancel** stops the request and leaves the draft available. Switching libraries, changing the active provider or disabling AI also stops the request.

**Clear chat** names the provider before deleting its conversation in the current library on this device. It preserves other providers’ histories and unsent text. It stops any pending reply and clears the question in progress. A failed clear restores the previous history. **Sign out** disconnects that account across libraries. It leaves other accounts, local history and MCP connections in place.

## AI actions

Right-click a note and choose **AI actions**. The shortcuts use the focused sidebar note or the displayed note. If AI is off for this library, its provider is disconnected or Ollama has no selected model, the commands open [Settings → AI integration](#ask-your-library). Finish setup and try again. Both actions are disabled while another AI request is running.

The library’s provider receives the Markdown to process, including unsaved edits. Both actions exclude the filename, YAML front matter and chat history. They leave chat untouched and cannot use library tools or MCP servers.

### AI proofreading

Choose **Proofread…** or press **Alt+Shift+S** (Option+Shift+S on macOS) to review the full note body.

Compare **Original** and **Correction** in the table. **Apply** edits that row immediately and marks it **Applied**. **Apply all** accepts all remaining rows. Changes use normal autosave. **Cancel** or Escape stops a pending request or closes the review, keeping any changes already applied.

If the provider suggests no corrections, the dialog says so. If its list is malformed, contains overlapping edits or refers to text that is missing or repeated, Notolith shows an error and applies nothing. If the note changes during review, run proofreading again on the updated text.

### AI translation

Choose **Translate selection** to send just the selected Markdown. With no selection, **Translate note** sends the whole note body. Choose a language from the submenu or press **Alt+Shift+T** (Option+Shift+T on macOS), then **1** for English, **2** for German, **3** for French, **4** for Italian or **5** for Rumantsch (Rumantsch Grischun).

The dialog shows the provider while you wait. **Cancel** or **Escape** stops the request. A successful translation replaces the text in place and autosaves. If you started from another note in the sidebar, that note opens. Press **Ctrl+Z** (Cmd+Z on macOS) to undo the entire translation. If the note changes during translation or the reply is malformed, Notolith leaves the text alone.

## MCP servers

1. Open the library, enable AI and go to **Settings → MCP servers**. You can connect before choosing an AI provider.
2. Choose **Add Frankfurter** for [public exchange rates](https://frankfurter.dev/mcp/) or add a name and Streamable HTTP endpoint such as `https://mcp.notion.com/mcp`. Use HTTPS without embedded credentials or a fragment. Keep secrets out of URLs because settings store them.
3. Choose **Connect**. If prompted, finish authorization in the browser. Notolith uses dynamic client registration and a temporary loopback callback. Servers requiring a preassigned client ID or hosted client metadata document are unsupported.
4. Connect the library’s AI provider, choose a model that supports tool calls, check the server in chat and try “Use Frankfurter to convert 100 EUR to CHF on 4 February 2025. Include the rate and date.” For Notion, try looking up a unique phrase on a disposable page by title.
5. Expand **MCP** below the answer to check the server, tool name, status and result preview. Multiple calls share a summary. An answer alone does not establish that a lookup succeeded.

Only connect trusted servers. Calls run automatically. Notolith checks for an explicit read-only annotation without a conflicting destructive hint, but the server supplies these declarations. Arguments can disclose details from the question or library. The selected AI provider receives tool descriptions and results. Local history includes result previews. [Local executable servers](development.md#test-assistant-integrations) run with your user permissions.

Notolith attempts credential refresh. If authorization expires, other sources can remain available. Reconnect in Settings. **Disconnect** disables the server and clears this library’s stored grant. **Remove** also deletes the entry. For OAuth grants, both request revocation of refresh and access tokens when supported. If revocation is unavailable or fails, follow the warning and revoke access on the service’s website. The service controls whether an authorization entry remains.
