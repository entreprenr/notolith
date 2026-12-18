# Notolith

Working title · Draft 0.45 · Desktop for Linux, macOS and Windows

Edit one Markdown note at a time. In landscape, use the facing page for the active note’s details, a read-only note for comparison or a conversation with your library. In portrait, tags, backlinks and properties share the page with the note. Find a note by tag, title or a phrase you remember. Optionally connect an AI provider to ask questions about notes and connected sources. Start with personal use and extend the same app to colleagues.

**Platform decision.** Notolith is a free, open-source desktop app. Publish the source, licence, build instructions and issue tracker in a public GitHub repository. Distribute official builds through GitHub Releases. The editor needs no app account or application server. Dropbox (personal) and kDrive (company) handle sync through their desktop clients. A web edition is outside the current plan.

## The reading desk

A **Library** (**Bibliothek** in German) is a folder of Markdown notes and attachments. Open a local or synced folder in **Settings → Libraries** (**Einstellungen → Bibliotheken**). Keep the names people give their libraries in the original language.

- **Book.** Adapt to the app window as it resizes or rotates. Click or tap text to edit it in place. Use the library’s chosen theme. Show a centre fold only when two pages are visible.
- **Sidebar toolbar.** Place four icon buttons above the library selector in this order — Collapse sidebar, Search, **Add note (+)** and Settings. Keep the + visible in the expanded sidebar and collapsed strip. Disable it when no library is open. Show the action and its shortcut on hover and keyboard focus. Keep Search out of the Library menu. Collapsing the sidebar leaves a narrow vertical strip with the same four buttons. The first changes to Expand sidebar. Keep the current library, selection and reading position when toggling. Use the toolbar button or its keyboard shortcut to change sidebar visibility. Settings has no separate sidebar toggle.
- **Left sidebar.** Switch libraries in the same window. Browse a single tree below the library selector. On opening a library, select the first populated section in this order — **Earmarked notes**, **Recent notes**, **All notes**. An empty library opens in All notes. Selecting a note opens it and refreshes its details.
- **Tags.** Store manual tags in YAML front matter. Derive a note’s folder tag from its path and display it first. Folder tags work even in plain Markdown files with no front matter. Notes at the library root may have no tags. A note tagged `Projects/Alpha` and `Meetings` appears in both branches. Adding or removing a manual tag never moves the file.
- **Earmarks.** Mark the open note and return to it from the sidebar. Earmarks replace tabs and stay private to the device.
- **Search.** Open a floating panel from the toolbar or by keyboard. Search filenames, contents or both across the active library. Show matching snippets. Arrows select, Enter opens, Escape returns to the same reading position.
- **Optional assistant.** Show **Ask your library** only when the active library has AI enabled and a configured, signed-in provider. The button opens a conversation on a sheet clipped to the right page in landscape or to the single page in portrait. Preserve the reading position. Show which sources were used and link answers to the original notes or external records.

### Sidebar navigation

Show these four built-in rows in order, without section headings, a separate note list or an extra **+** button in the tree. The persistent Add note button belongs in the toolbar. Indent children directly below their parent. Show which row is selected and which branches are open. Keep the toolbar, library selector and note context menus.

| Row | What appears underneath when selected |
| --- | --- |
| **Earmarked notes** | The active library’s earmarked notes in their usual order, including its pinned home note. Select this section by default when it has notes. |
| **Recent notes** | The **10 most recently opened notes** in this library, newest first. Reopening a note moves it to the top without adding a duplicate. |
| **All notes** | Top-level folders and virtual tags, then only the Markdown notes physically in the library root. Include root notes with manual tags. |
| **Attachments** | No child rows. Collapse the note branches and show the library-wide file browser in the book. |

Immediately below **Attachments**, show the active library’s links in the order added. Each row has a globe icon and the link name. Omit headings, counts, arrows and management controls. When there are no links, end the list at Attachments. Include links in sidebar keyboard navigation. Click, tap or press Enter to open the URL in the default browser. Preserve the current note, reading position, expanded branch and attachment view.

Keep up to 10 distinct recent notes per library across restarts. When an eleventh note opens, remove the oldest entry from Recent notes. The note itself and its earmark stay intact. Ignore missing and duplicate entries before applying the limit. The sidebar count and the Recent notes reading view use the same capped list.

**Manage recent notes.** Right-click or long-press **Recent notes** and choose **Clear recent notes** to empty this library’s history, even when the section is collapsed. Disable this action when the list is empty. On an individual row inside Recent notes, choose **Remove from recent notes** to remove just that entry. Keep this action separate from **Delete note…**. Both history actions are also available through the keyboard context menu.

Apply history changes immediately without a deletion prompt. Update the count, sidebar rows and Recent notes reading view. Keep the current note active if it remains in the list. Otherwise select the next entry or the previous one if there is no next entry. Clearing an open list leaves the section selected with “No recent notes”. Clearing a collapsed list preserves the current view.

Save these changes locally for the active library only. Leave files, tags, earmarks and the home pin untouched. A redraw, library switch or automatic startup selection must not restore removed entries. Opening a note again adds it back normally.

Only the selected path stays expanded. Selecting **All notes** closes Earmarked notes and Recent notes. Selecting a folder or tag keeps All notes and its ancestors open, collapses other paths and shows its immediate child folders and tags followed by notes whose folder tag or manual tag matches the selected path exactly. Show each matching note once. Hide note rows from the root and other ancestors while a deeper path is selected. Keep sibling rows visible so the reader can switch paths. Counts include each matching note once across the entire branch, including descendants. **All notes** counts every note in the library.

For example, selecting **Projects → Alpha** leaves Projects open and Beta collapsed. Selecting **Guides** then closes Projects. Selecting **Recent notes** closes All notes and puts the recent titles directly below Recent notes. Choosing a note keeps its branch open and selects the corresponding page.

Page turns and the page position indicator use only the selected folder or tag’s direct matches. If a folder or tag has no direct matches, automatically select its first child in sidebar order. Repeat until the selected branch has direct notes or no children. Show a brief empty state for an empty leaf.

The compact sidebar listing does not narrow the scope of **All notes**. The book can still page through the full library in this view. Search and Replace across All notes include every folder. Keep the existing shortcuts and **Add note** in the context menus on All notes, folder and tag rows, individual notes and their pages.

### Replace

Choose **Replace** (**Ersetzen**) on a page or a note row, or press **Ctrl+H** on Windows and Linux or **Cmd+Option+F** on macOS. Show the current binding in the context menu, shortcut reference and Settings → Keyboard shortcuts. Keep **Search** and its shortcut separate.

Open a floating dialog over the desk with focus in **Find**. Provide **Replace with**, a scope selector and a match type selector. Default to **Current note** and **Regular**.

- **Current note** targets the note on either page or the row that invoked the command, including an off-screen note. The shortcut uses the focused note row or active page. Show the relative path. **All notes** searches the entire active library, including notes outside the current tag or filter. Show the library name.
- Search the Markdown body, including unsaved edits. Leave filenames, front matter, attachments and other libraries untouched. In the mockup, preserve the structure of the sample pages and their generated links.
- **Regular** finds literal text without regard to case and inserts the replacement literally. **Regex** uses a case-sensitive Unicode pattern with multiline anchors. Accept numbered captures such as `$1`, named captures such as `$<name>`, `$&` for the whole match and `$$` for a dollar sign. An empty replacement deletes the matched text.
- Update the results as the user types. Cancel obsolete work. Keep the interface responsive, bound regex execution time and show actionable errors for invalid or costly patterns. An empty query, incomplete results or an error disables all replacement actions.

List every matching file once in a scrollable list below the inputs, with a checkbox, library-relative path, count and highlighted sample. Show total matches and files. Start with no files checked. Include **Select all** and a partially selected state. Reset selection when the query, scope or match type changes. Keep it when only the replacement changes.

| Action | Effect |
| --- | --- |
| Replace next | Replace the single highlighted occurrence. Start in the targeted note, then follow file and text order. Restrict the next match to checked files when any are selected. Advance past inserted text and handle zero-width matches without looping. |
| Replace in 2 files | Use the actual checked-file count, including singular and plural forms. Replace every match in those files only. Disable with zero checked files. |
| Replace all | Replace every match in the chosen scope, including unchecked files. Never cross into another library. |

Before either bulk action, show its file and match counts, an example of the change and whether unchecked files are included. Require confirmation. Escape from confirmation returns to the unchanged results. Use a snapshot of matches so replacements cannot recursively match their own output. Recheck each file before writing. Preserve conflicting edits, report any skipped files and avoid overwriting newer versions.

Refresh the book, link index and results after a change. Keep the dialog open and offer **Undo** for the last operation, including a multi-file operation. Treat a replacement as one undoable edit. Escape or Close returns focus to the originating control and preserves the reading position. Support keyboard and screen reader operation in both languages and all theme variants.

### Rename a note in place

Click or tap the title at the top of the note, or focus it and press Enter. The current title is selected for editing on that page. Press Enter or move focus away to save a valid change. Escape restores the previous title. If the name is invalid or already taken in the folder, Enter keeps the field open and shows the reason beside it. Leaving an invalid title restores the saved name and explains why.

The title is the Markdown filename without `.md`. Editing it directly has the same effect as **Rename…** in the note menu, including updates to links and the sidebar. Keep the current note and scroll position. Editing the title does not insert or change a heading in the body.

### Opening a library and displaying folder tags

On first open, scan the library recursively in place. Apply the same rules when reopening it and when a file arrives or changes while the app is running. Keep the original files and directory names.

| Example path relative to the library | Treatment |
| --- | --- |
| `Inbox.md` | Root note. Tags are optional. Leave a plain note unchanged. |
| `Meeting Notes/Plan.md` | Note with primary tag `MeetingNotes`. |
| `Client Work/Meeting Notes/Plan.md` | Note with primary tag `ClientWork/MeetingNotes`. It contributes to the `ClientWork` count. |
| `Attachments/Client Work/Plan.pdf` | Attachment. Leave its contents untouched. |
| `Attachments/Example.md` | Attachment only. Never add front matter to it. |
| `Client Work/Plan.txt` | Ignore the file. |

**File discovery.** Skip directories whose names start with a dot at every depth below the library root, including under `Attachments/`. Exclude the entire subtree from discovery. Keep dot-prefixed filenames in visible directories eligible. Treat the library’s top-level `Attachments/` directory and its visible contents as attachments before testing the extension. Elsewhere, recognise only files with the `.md` extension, case-insensitively, as notes. Exclude other files from notes, attachments, search, tag counts, AI context and automatic edits.

**Folder tag.** Use the complete directory path relative to the library, omitting the library name and filename. Join segments with `/` to form one nested tag. Within each multiword segment, trim and split on whitespace, capitalise the first letter of each word and join the words without spaces. Keep the remaining letters, Unicode characters and single-word names intact. For example, `Product   Design/Q2 reviews/` gives `ProductDesign/Q2Reviews`. Never rename the actual folders. Use paths for file identity even if two paths produce the same tag.

**Folder tags are display metadata.** Derive the first chip in the tag row from the note’s current folder. Include it in the sidebar tree, filters, suggestions and counts. A plain file at `Client Work/Meeting Notes/Plan.md` displays a folder icon followed by `ClientWork/MeetingNotes` even if the file contains only “Discuss the launch date.” The library root contributes no tag.

- Opening, indexing, reopening or syncing a library must leave every note’s contents and modification time untouched. Never create front matter or insert, reorder or remove YAML tags to reflect a path. This also applies when creating a note in a folder or saving unrelated edits.
- On a move or folder rename, recompute the displayed folder tag from the new path. Moving a note to the root removes the folder chip. Clearing manual tags externally leaves the folder chip visible.
- Show a matching manual tag and folder tag as one folder chip. Count the note once. Compare full paths using Unicode normalisation, ignoring case and an optional leading `#`. Preserve all existing YAML tags, their spelling and their order, including tags written by previous versions. If the paths later differ, the manual tag becomes visible separately.

### Folders and virtual tags in the sidebar

List physical folders and virtual tags together under **All notes**. Use a **folder icon** for an actual directory and a **tag icon** for a virtual tag. Show the icon on both leaf and parent rows, alongside a chevron indicating whether the row is expanded. The entire row selects that path. Provide the type and full path in the tooltip and accessible name.

- Discover directories directly from the filesystem, even when no note in the library has front matter. Include empty folders and parent folders. Exclude the library root and the reserved `Attachments/` tree. Match the full relative folder tag, including ancestors. Keep the exact physical path for writes. For example, `#TeamArchive` can point to `Team Archive/`.
- Show one row if a physical folder and a manual tag share a tag path. The count reflects matching notes, including descendants and manually tagged notes elsewhere. Check physical emptiness independently of this count.
- A virtual tag exists only while at least one note uses it or a descendant. Remove unused virtual rows, parent branches and suggestions after edits, deletions, moves or sync. If the selected tag disappears, return to All notes and keep the current note visible when possible. Never automatically delete an empty real folder.

**Convert to folder.** From a virtual tag’s context menu, preview the library-relative directory and ask for confirmation. Create the missing folder hierarchy, reusing existing physical parents. Future notes created from this row go into the folder. If folder naming normalises spaces, preview the resulting tag path before updating affected tag prefixes. Never silently merge tag paths. Cancel without changes on conflicts or invalid paths.

Include an unchecked **Move matching notes from the library root** checkbox with the eligible count. Disable it when the count is zero. Explain that notes in subfolders stay where they are.

- With the box unchecked, leave every note in place. With it checked, move all root-level Markdown notes in this library that explicitly carry the selected tag. Match the full tag using the same rules as above. A note tagged only `Strategy/Research` does not qualify for `Strategy`. Ignore notes already in any subfolder, even if they carry the exact tag.
- Confirming creates the folder and performs the selected moves. Cancel changes nothing. Recheck the eligible files and destinations before moving. If the selection changes or a filename conflicts, stop and let the user review the change. Never overwrite files.
- Keep filenames, existing manual tags and other properties intact. A moved note shows the matching tag once as its folder chip. Preserve navigation, resolved links, backlinks, earmarks and home status. Refresh paths, counts and search results. Report any failed moves with their paths.

**Convert to virtual tag.** Offer this action only for an empty real folder. Show its exact path and explain whether the tag will remain. After confirmation, recheck that it contains no files or subdirectories, including hidden or ignored entries. Remove only that directory, never its contents or parents. If other notes still use its tag or a descendant, retain the row with a tag icon. Otherwise the row disappears immediately.

Refresh the tree, counts and available actions after each conversion or filesystem change. Keep operations inside the active library and outside `Attachments/`. Never overwrite files. If paths are ambiguous, require the specific directory before writing. Report permission or sync failures and refresh using the actual filesystem state.

### Rename a tag or folder

Right-click or long-press a folder or tag under **All notes** and choose **Rename tag…** or **Rename folder…**. On a tag or folder chip in the tag row, open its menu and choose **Rename**. F2 on a focused tag or folder opens the same dialog.

Show the full editable path with the last segment selected. Preview the old and new paths and the affected note count before confirmation. **Rename** applies the change in the active library. Cancel or Escape leaves everything unchanged.

- **Rename tag…** applies to a virtual sidebar entry or a manual tag on a note. Replace the matching tag and its prefix in nested manual tags throughout the library. Renaming `#Work` to `#Studio` also changes `#Work/Design` to `#Studio/Design` and leaves `#Workshop` alone. Preserve other YAML values, tag order and note contents. No files move.
- **Rename folder…** applies to a folder row or the folder chip on a note. Edit the actual library-relative directory path, including spaces. Renaming `Client Work/Briefs` to `Client Work/Reports` changes the directory and all paths below it. Create any missing parent directories for a new path. Recompute folder chips from the resulting paths and update resolved links. Leave manual tags unchanged, including any matching the old folder name. A manual tag on a note outside the folder still offers **Rename tag…**.
- Resolve an ambiguous folder row to a specific physical directory before applying changes. Reject empty or invalid paths, traversal, moves into the folder itself, reserved attachment paths, collisions and unintended merges. Recheck affected files before committing. Report conflicts or partial failures and refresh from disk. Keep the active note, filters, sidebar counts, suggestions, search and backlinks in sync.

### Edit tags

Keep a plain **+** at the right edge of the tag row in every layout, including on untagged notes. Keep it visible without hover and while editing. Let chips wrap to its left. Match the size, style and alignment of the **+** beside **Properties**. Both buttons use just the icon, with no circle, border or visible text. Give them visible keyboard focus and generous touch targets. Use **Add tag** as the accessible name and long-press tooltip for the tag button. A click or tap focuses the inline input.

The **Add tag** shortcut opens and focuses the same input. Use the focused sidebar note if there is one, opening it if needed. Otherwise use the active page. Disable this command when no note is available or the attachment browser is open. Use the same folder and tag icons as the sidebar. Show the note’s folder first with a folder icon, followed by a tag icon on each manual tag. Each chip displays its full name or nested path without a leading `#`. Keep the original relative directory in the folder tooltip. Screen readers announce the type and name of each chip. Use the same icons in the suggestions and the exported note’s tag row. Make the whole chip a single button with no × or separate removal control.

Left-click, right-click or tap a chip to open its menu. Also support Enter, Space, Shift+F10 and the Menu key on a focused chip. Give this menu priority over the page menu and target the open note. Opening or dismissing the menu changes nothing.

| Tag row chip | First action | Second action |
| --- | --- | --- |
| Manual tag | Rename the tag across the active library | Remove it from this note |
| Folder | Rename the physical folder path | Move this note to another folder or the library root |

Use **Rename** and **Remove** for a manual tag, **Rename** and **Move…** for a folder. A manual tag that matches a folder elsewhere still acts as a manual tag on this note.

- **Add an existing tag.** Choose Add tag to focus an input in the same row. Suggest matching tags from the whole active library as the user types. Match without regard to case, accept an optional leading `#` and show full paths such as `Projects/Alpha`. Omit tags already on this note. Click a suggestion or use ↑, ↓ and Enter to add it.
- **Create a tag.** Offer **Create** with the typed name when there is no exact match. Enter with no suggestion selected uses the complete typed name. Reuse the library’s spelling for exact matches and existing parent paths. Reject empty or duplicate tags. Escape or clicking away cancels uncommitted text.
- **Remove a tag.** Choose **Remove** to remove that manual association immediately without a confirmation dialog. A subfolder note always retains its primary tag. Leave the note, its other tags and all other notes intact. If the note no longer directly matches the current tag filter, keep it open in All notes even if it still has a descendant tag.

Autosave only manual additions and removals to the YAML `tags` list without a leading `#`. Never serialise the combined display row. Preserve an existing manual match hidden behind a folder chip when editing other tags. Update the sidebar tree, counts and suggestions immediately. Show a parent once and count each matching note once even if it has several child tags. Virtual tags and branches disappear as soon as no note uses them or their descendants. Keep real folders visible even when empty. Preserve unrelated front matter and the note body.

### Note properties and front matter

Show the folder tag first, followed by the manual tags from front matter. List all other keys under **Properties**, including keys absent from Settings. Use one thin rule above the section. Place the editable rows first, followed by the read-only **Created** and **Modified** rows in the same columns, with no intervening heading or divider. Keep the **Properties** heading and its right-aligned **+** in every layout, even when only the file dates are present.

**Add or edit a property.** Use the plain **+** beside **Properties** (accessible name **Add property**) or the Properties shortcut. The picker lists the names configured for the active library and marks those already on the note. Choose a name such as **Author** to open the targeted note if necessary, scroll the field into view and place the cursor in its value. Escape closes the picker and returns focus to the invoking control. **Manage properties…** opens Settings → Properties. Insert a new key after the other editable rows and before the file dates. For an existing key, focus its current value without replacing it. Click or tap a plain value to edit it.

**URLs in property values.** Recognise HTTP and HTTPS links and addresses beginning with `www.` in any text property, including multiple links within a sentence. Display each address as a clickable link when the field is not being edited. Keep surrounding punctuation outside the link. Open links in the default browser only on activation. Provide an Edit button beside linked values so the user can edit the complete original text without opening a link. Recheck the value when editing ends. Preserve the literal text in YAML, without adding Markdown link syntax or changing the stored address.

Autosave as the user types and finish pending writes before navigation or close, subject to the save conflict rules below. No Save button is needed. Discard an untouched new field when it loses focus. Clearing a text value and leaving its field removes that property. Clearing the last value leaves the file dates intact. If saving fails, keep the edit visible and offer a retry.

**Markdown storage.** When a note has metadata, keep one YAML front matter block at the very beginning of the `.md` file, above the Markdown body. A note without manual tags or properties needs no block at any depth. Only the editable rows under Properties represent those keys. Never append a property list or its separator to the body. Preserve the original key spelling, unrelated keys, YAML types, lists, comments and body text. Quote new text values as needed, including strings that look like dates, booleans or numbers. Keep existing structured values intact. Apply the usual file conflict checks before saving.

For example, this file displays **research** in the tag row and **Author** and **Source** under Properties. The Markdown body contains just the paragraph.

```markdown
---
tags: [research]
Author: Maya Keller
Source: "Interview notes: onboarding"
---
Three participants searched for “returns”.
```

### Live preview

Use one editor for reading and writing. There is no separate source or reading mode and no mode switch, setting or shortcut.

- **Without a text cursor**, render the whole note as formatted Markdown. Opening a note or making it the active page does not by itself place a cursor.
- **Click or tap in the note** to place the cursor at that position and start editing immediately. Reveal Markdown syntax only on the current line, or for the enclosing block when it needs to be edited as a unit, such as a fenced code block. Keep the rest of the note fully rendered.
- **Move the cursor** to render the previous line or block again and reveal the syntax at the new position. For example, editing a heading exposes `## Decisions`. Moving into the next paragraph restores the formatted heading.
- **Click outside the note or move keyboard focus away** to remove the cursor and render the entire note again. Keep the editor’s undo history and each page’s scroll position intact when focus moves to the note details. Changing focus alone must never modify the Markdown file.

### Obsidian-compatible Wikilinks

Read, write and preserve [Obsidian internal links](https://help.obsidian.md/links) in ordinary Markdown files. Resolve them within the active library, independent of the sidebar filter. Leave literal examples in inline code and code blocks alone.

- **Notes and paths.** Accept `[[Project overview]]`, `[[Project overview.md]]` and `[[Projects/Alpha/Project overview]]`. Use the shortest unambiguous path when inserting a link. Show folder paths to distinguish notes with the same name.
- **Headings and blocks.** Jump to headings in this note or another, including nested headings, with `[[#Decisions]]` or `[[Meeting notes#Decisions#Budget]]`. Support `[[#^task-1]]` and `[[Meeting notes#^task-1]]` for blocks identified by `^task-1`. Preserve existing IDs and add one when linking to a block that needs it.
- **Display text and [aliases](https://help.obsidian.md/aliases).** Render `[[Meeting notes#Decisions|what we agreed]]` as the clickable text “what we agreed”. Include YAML `aliases` in suggestions. Selecting an alias inserts the actual note path with the alias as display text.
- **Note [embeds](https://help.obsidian.md/embeds).** Render `![[Meeting notes#Decisions]]` and `![[Meeting notes#^task-1]]` inline from their sources. Prevent recursive embeds from looping. For files, follow the attachment rules below.

Typing `[[` suggests files and aliases. If text is selected, typing `[[` wraps it in double brackets. Offer heading and block suggestions after `#` and `#^`, with `[[##` and `[[^^` for library-wide searches. Use arrow keys to choose, Enter to insert and Escape to dismiss.

Click or tap a rendered link to open its target and scroll to the referenced heading or block. To edit the link itself, place the cursor on its line to reveal the brackets, target and optional label. Clearly distinguish unresolved links. Following a link to a missing note creates it at the indicated library path. A missing heading or block in an existing note must never create a duplicate file.

Update references when a file is renamed or moved in Notolith, preserving display text and anchors. Recheck links after external changes and leave unresolved references intact.

### Attachments

Store attachments in `Attachments/` at the root of the active library. Create the folder when first needed. Leave other non-Markdown files in place and ignore them.

Choose **Attachments** in the sidebar to browse the entire active library’s `Attachments/` folder, including its subfolders and files that no note links to. The visible notes, selected tag, recent notes and earmarks never limit the results. Preserve link text for ignored files without importing or indexing them.

- **Main area.** Replace the single page or two-page spread with one continuous, full-width table on the book’s paper. Hide the centre fold, page numbers, earmarks and page-turn controls. Keep the library selector and all four top-level rows visible. Highlight Attachments and collapse the other three branches. File rows appear only in the main area.
- **Rows.** Show a small file-type icon, filename including extension, last modified date, file size and a link status button at the far right. Read metadata from the file system. Show a relative folder path for files in subfolders. Keep rows compact and omit thumbnails.
- **Large folders.** Support hundreds of files with continuous vertical scrolling and a fixed column header. Start with filenames in ascending order. Allow sorting by filename, modified date or size, and filtering by filename or relative path. Show the file count, “No attachments” for a missing or empty folder and “No matching files” for an empty filter result.
- **Navigation.** Click a row or use ↑, ↓ and Enter to open a file. Closing the viewer restores the same row, sort order, filter and scroll position. Back to notes returns to the previous selection and reading position. Selecting another note collection or tag returns to the book. Switching libraries while browsing files replaces the table with the new library’s contents and clears the filter.

#### Find notes that use a file

Show a chain icon when at least one note in the active library references the file. Show a broken chain when no notes reference it. Give the button a tooltip and an accessible name with the number of linking notes. An unlinked attachment is still available to open.

Click or tap the icon to open a context menu without opening the attachment. List every referencing note once, alphabetically by title, even if a note links to the file several times. Show paths for duplicate note titles. Make long menus scrollable. For a broken chain, show “No notes link to this attachment.”

Select a note to leave the browser and make that note active, switching to All notes if the previous selection excludes it. Tab or → moves from the filename to the icon. Enter or Space opens the menu, ↑ and ↓ move through the notes, and Enter opens the selected note. Escape dismisses the menu, leaving the same file focused and the table unchanged.

Count Wikilinks, Markdown links and embeds that resolve to the file, including alias labels, image widths and PDF page references. Match by resolved library path so identically named files in different folders stay distinct. Ignore plain filename mentions, code examples and ambiguous links. Keep the index current as notes and files change, including edits made outside the app. Table filters and note selections never restrict the lookup.

#### Open an attachment

| File | In a note | Open from the table or a link |
| --- | --- | --- |
| Image | Display inline with `![[Map.png]]` or as a link with `[[Map.png]]`. Fit inline images to the page. | Show the image in a floating viewer inside Notolith. |
| PDF | Show a link such as `[[Guide.pdf]]`. Even an existing `![[Guide.pdf]]` displays as a link. Never render PDF pages inline. | Show the PDF in a floating viewer inside Notolith. |
| Plain text (.txt) | Show a link such as `[[Interview prompts.txt]]`. | Open a read-only, scrollable text viewer inside Notolith. Preserve line breaks and show the contents literally, including Markdown and HTML. |
| Any other file | Show a link with its file extension. | Open the file directly in the operating system’s default application for that file type. |

Respect an optional image width such as `![[Map.png|400]]`. Apply the same rules to ordinary Markdown, including `![Map](Attachments/Map.png)` and `[Guide](Attachments/Guide.pdf)`. Preserve the original syntax, path, display label and any page reference when rendering. A missing attachment stays an unresolved file link and never creates a note.

Float the viewer over the table or the originating note with the filename and a visible Close control. Allow zooming on images and PDFs and support PDF page navigation. Use ← and → to turn PDF pages while the viewer is open. Select Close or press Escape to return focus to the originating row or link. If a file is unavailable or has no associated application, explain the problem and keep the current view open.

### Desktop window

Use the existing top row for window controls, with no separate title strip above the book. Keep the window title available to the operating system and assistive technology. Use the same layout for Attachments.

- **Windows and Linux.** Place Minimise, Maximise or Restore, and Close at the far right. Change the middle icon and its accessible name when the window changes state. Maximising keeps the sidebar in its current state. Leave room for Next or the attachment filter beside the controls.
- **macOS.** Use a transparent native title bar with the standard controls on the left. Reserve space so they never overlap the sidebar toolbar. Preserve native window management.
- **Moving and resizing.** Make the unused background of the top row draggable. Exclude all buttons, inputs and menus. Preserve edge resizing and the platform’s double-click behaviour. Use [Tauri’s window controls and drag regions](https://v2.tauri.app/learn/window-customization/) and give custom buttons localised tooltips, accessible names and visible keyboard focus.

### Fullscreen

Press **F11** to enter fullscreen. Omit the entry button from both the sidebar and the window controls. Use [native window fullscreen](https://v2.tauri.app/reference/javascript/api/namespacewindow/#setfullscreen) and keep the UI in sync with system-initiated changes. Hide the whole sidebar, including the collapsed strip, overlay and backdrop. Hide the app’s window buttons. Give the book or attachment table the full available width. Keep page navigation or file controls available.

- Show **Exit fullscreen** at the upper right in both views, reachable by keyboard and touch. F11 toggles back. Escape first dismisses an active menu, dialog or edit according to its existing rules. Otherwise it exits fullscreen.
- Restore the previous window size or maximised state and sidebar layout. Preserve the current library, active note, reading position, edits, attachment filter and selection. Apply the normal orientation rules if the window changes shape.
- Keep Search and Settings shortcuts available. A shortcut that explicitly needs the sidebar exits fullscreen first. Move focus to a visible control when its previous target becomes hidden. Fullscreen is a window state, independent of the library and theme.

The HTML mockup previews the Windows and Linux window buttons on wide screens. They explain their desktop function when clicked. The fullscreen command uses browser fullscreen where available and otherwise fills the preview area.

### Responsive reading layout

The window shape determines the layout automatically. Each view has one active note, one earmark ribbon and one position in the selected list.

| Window | Note and details |
| --- | --- |
| Landscape | Always show two equally wide, independently scrolling pages with a centre fold. The left page holds the title, body and ribbon. By default the right page shows the active note’s **Tags**, **Table of contents**, **Backlinks** (when present) and **Properties**, in that order. |
| Portrait or square | Show one continuous page without a fold. Put the tag row just under the title, then the body, **Backlinks** (when present) and **Properties**. Omit the table of contents entirely, including its heading and keyboard targets. |

A window is in landscape when it is wider than it is tall. Ignore any saved page-count preference from earlier versions. Use the window dimensions before subtracting the sidebar. Opening or closing the sidebar alone must never change the page count. On narrow windows, default to the icon strip and open the full sidebar over the book. Keep the page controls, search and settings usable without horizontal scrolling.

Centre the entire book horizontally in the reading area beside the sidebar. Use the available width up to **840 logical pixels for one page** or **1,680 for two pages**. On wider screens, leave equal desk margins on either side of the book. Recalculate the margins when the sidebar changes or the app enters or leaves fullscreen. Apply these limits automatically in both themes. The attachment table keeps the full width of the reading area.

Keep the same note, edits, selection and reading position when the window changes shape. Keep the details page’s scroll position separate from the text. Opening a note from the sidebar, a link, search or an earmark updates the active note and its details together. A sheet clipped over the details stays in place in landscape. Context menus on the active page and its uncovered details target the active note. Keep a single empty state for an empty selection.

Previous and Next move exactly one note in either direction. Show one position such as **4 of 9** in the footer and a single number on the note page. Leave the corresponding spot on the right-hand details page blank. Highlight only the current note in the sidebar. Only opening a note can add it to Recent notes. Resizing, scrolling the details and following a heading leave history unchanged. The last note has its own details in landscape, even in a library of one.

In both the notes view and Attachments, show **Notolith 1.0.0** at the bottom left of the app window, using the installed version from **Settings → General → Current version**. Hide this caption on narrow windows to keep the footer controls visible.

#### Clip to the side

In landscape, choose **Clip to the side** (**An die Seite heften**) on a note page, its details or a sidebar note. For example, clip *Project overview* while reading it. Both sides now show the same note. Choose Next to read *Getting started* on the left while *Project overview* stays on the right. Clipping a different sidebar note leaves the current note, selection, filter, page number and Recent notes unchanged.

- Place a slightly tilted sheet of paper over the right page with a metal paper clip near the upper left. Keep the centre fold and a margin of book paper visible. Hide the underlying details and remove them from keyboard and screen reader navigation while covered. Keep the left side fully usable.
- Show the title and rendered body, including task states and attachments. Mark the sheet **Read-only**. Allow scrolling, text selection, copying and following links. Omit editing controls, the note actions menu, ribbon and page number. Changes made to the same note on the left appear on the sheet. Clipping creates no copy on disk.
- Keep the sheet tied to the chosen note across page turns, sidebar selections, filters, links and search results. Preserve its independent scroll position. A note link on the sheet opens on the left. Follow renames and moves within the library. Remove the sheet if the note disappears.
- Use one sheet at a time. Clipping another note replaces the previous note or chat. **Ask your library** replaces a clipped note. The **×** at the top right stays visible as the contents scroll. Give it the accessible name **Unclip note** or **Close chat**. Closing with **×** or Escape reveals the current note’s details without reopening an earlier sheet. Dismiss any open menu or dialog first. A command to edit a covered tag or property reveals the field and focuses it.
- In portrait or square windows, omit **Clip to the side** and put the clipped note aside until landscape returns. Opening chat replaces even a hidden clip. Keep the attachment browser full width. Restore the sheet when returning to the book in the same library. Clear the sheet on library switch or restart.

#### Table of contents

Build a nested list from the current body’s H2 through H6 headings in document order. Use the rendered heading text. Omit the filename, H1, front matter, blank headings and examples inside code blocks. Nest each entry under the closest preceding heading with a smaller level number. For example, an H4 after an H2 belongs directly to that H2 if there is no intervening H3. Keep entries without a parent at the top level. Show **No headings yet** when empty.

Keep every level visible. Match each entry’s typeface, size, weight, style and colour to its heading level in the note. Preserve hover and keyboard focus cues. Give repeated headings separate targets by document position. Clicking, tapping or pressing Enter or Space on an entry scrolls the left page to that occurrence and moves focus to the heading without starting an edit. Leave the right page in place. Rebuild the list after edits, Replace, an external reload or a note change. Never write a generated outline or anchors to the file.

#### Backlinks

Show **Backlinks** (**Rückverweise**) between **Table of contents** and **Properties** on the right page. In a single-page layout, show them after the body and before **Properties**. If no other note links to the active note, omit the entire section, including its heading, separator, spacing and keyboard targets. Keep the single rule above **Properties**.

List each source note once, sorted by title, across the active library even if a filter hides it. Show library-relative paths for duplicate titles. Include resolved Wikilinks, Markdown links and embeds that point to the note or one of its headings or blocks. Ignore self-links, code examples and unresolved links. Refresh the list when the note or its incoming links change. Keep it out of the Markdown file and PDF export.

Click, tap or press Enter or Space on a source to open and focus it. Keep the current filter if it includes the source, otherwise switch to **All notes**. The Backlinks shortcut opens the targeted note if needed and focuses its first backlink, revealing covered details when necessary. If there are no backlinks, give brief feedback only when the shortcut is used.

#### Properties

End the section with **Created** and **Modified** as read-only local dates and times, using the interface language. Read the file’s creation and last-write times from the filesystem. If a value is unavailable, show **Unavailable**. Never substitute the last-write time for an unknown creation date. Refresh after a successful save or external update. Reading, resizing and earmarking do not write the file.

Keep these rows outside the property editor, Settings and front matter. Preserve user-defined YAML fields with the same names as independent editable values. In German use **Inhaltsverzeichnis**, **Eigenschaften**, **Erstellt** and **Geändert**.

### Swipe to turn pages

On a touch screen, swipe left across the active page for Next and right for Previous. Each swipe opens the adjacent note and updates its details. Leave the clipped sheet in place and exclude gestures on it from page turns. Use the same bounds, reading positions and sidebar updates as the page buttons. Stop at either end of the selection.

Recognise a single deliberate, predominantly horizontal movement per gesture. Leave vertical scrolling, text selection, editing, long presses, sidebar gestures and system edge gestures alone. A short or cancelled drag leaves the book where it was. Swipe navigation is specified for the app only and is intentionally absent from the mockup.

### Switching libraries

- **Ctrl+O** opens the library dropdown immediately, with the current library selected. Expand the sidebar if needed and leave fullscreen when opening the selector. Use the arrow keys to browse, Enter to choose and Escape to cancel. Merely opening or cancelling the picker leaves the active library and reading position unchanged. With no libraries, open Settings → Libraries.
- **Ctrl+Shift+O** switches directly to the next library in dropdown order, wrapping from the last to the first. Two libraries alternate. Advance once per press, ignore key repeat and keep the collapsed strip or fullscreen as it was. With fewer than two libraries, keep the current view and announce why there is no next library.
- Use **Cmd+O** and **Cmd+Shift+O** on macOS. Both commands are reassignable in Settings → Keyboard shortcuts. Keep deliberate custom bindings when updating defaults.
- Use the same switch operation for pointer and keyboard. Save pending edits to the originating library, apply the destination’s theme and open its home note using the rules below. In Attachments, stay in the browser and load the destination’s files. Announce the new library name even when the selector is hidden.

### Home note and earmarks

At launch, reopen the last library. Resolve its home note, earmarks and recent history before drawing the first page or spread. Ignore missing notes, duplicates and references to other libraries. Use the first matching row below when opening the library for reading.

| Available notes | Selected and expanded section | Active note |
| --- | --- | --- |
| A valid pinned home note | Earmarked notes | The pinned note |
| Other earmarks, no valid pin | Earmarked notes | The first earmarked note |
| No earmarks, some recent notes | Recent notes | The most recently opened available note |
| No earmarks or recent notes | All notes | The first note in library order, or the empty library view |

Preserve the order of earmarked notes. If the second note is pinned, open that note at position two and show its own details. With no pin, open the first available earmark. Keep one optional home note and a separate recent history per library on this device. Restore history across restarts, including after renames and moves.

Apply this selection when the library opens. Keep deliberate selections during a session, including an empty Earmarked notes or Recent notes section. Switching libraries from Attachments retains the file browser as described above. Returning to the book opens the destination library’s selected section.

Show a ribbon at the top of each note. An unmarked note has faint diagonal grey stripes at 50% opacity, letting the paper show through in light and dark modes. An earmarked note has a solid ribbon, warm brown in Modern and deep red in Medieval. A home note adds a pin over the solid ribbon. Keep these states distinct in both themes, in light and dark modes, and on hover or keyboard focus. Expose the earmark as a toggle button with its current state and a localised action label.

- **Pin as home** automatically earmarks the note. Draw a pin over its earmark and show the pin in the inline note rows. The page still turns normally.
- Moving the pin leaves the previous home earmarked. **Unpin from home** also leaves the earmark in place.
- **Remove earmark and unpin** clears both on the home note. Make that consequence clear on the ribbon and in the menu. Other earmarks are independent.

### Note context menus

Right-click or long-press a target, or focus it and press Shift+F10 or the Menu key. Show the target name and current shortcuts. Use ↑ and ↓ to move, Enter to choose and Escape to dismiss without changing anything.

| Target | Actions |
| --- | --- |
| Active note page, uncovered details or a note row in the sidebar, including recent notes and earmarks | Add note, Clip to the side (landscape only), Pin as home or Unpin from home, Earmark or Remove earmark, Replace, Rename…, Move note…, Export to PDF…, Copy file path →, Show in system explorer, Delete note… |
| Recent notes section | Clear recent notes |
| A note row inside Recent notes | Standard note actions plus Remove from recent notes, separate from Delete note… |
| All notes | Add note at the library root, initially untagged |
| Folder in the tag tree | Add note with this folder selected, Rename folder…, Convert to virtual tag when empty, Delete folder |
| Virtual tag in the tag tree | Add note with the library root and this tag selected, Rename tag…, Convert to folder |
| Manual tag chip | Rename, Remove |
| Folder chip | Rename, Move… |
| Empty space in an expanded inline note group | Add note |

Open **Copy file path** with a click, tap, Enter or →. Use ↑ and ↓ to move between entries and Enter to select. Use the back arrow, ← or Escape to return to the original action on the note menu.

### Add note

Open **Add note** from the toolbar +, the context menu or the assigned shortcut. Use one dialog with three fields in this order.

| Field | Behaviour |
| --- | --- |
| Title | Focus this required field on open. Use the title as the Markdown filename. |
| Folder | Show a dropdown with the library root and all real folders, including empty folders. Use full relative paths with their original spelling. Exclude virtual tags and the reserved `Attachments/` tree. |
| Tags | Suggest existing tags and allow new tags, including nested paths. Enter, comma or selecting a suggestion adds a tag. Let the user remove a pending tag before creating the note. Include any valid unfinished entry when Create note is pressed. |

**Defaults.** The toolbar uses the selected folder or virtual tag when browsing that branch. From a folder row or its focused shortcut, preselect the actual directory. Ask for a specific path if more than one directory matches. From a virtual tag, start at the root and prefill the manual tag. From a note page or note row, start at the root and prefill the current tag filter if present. All notes, Earmarked notes, Recent notes and Attachments default to the root with no tags. The user can change all defaults. Keep explicit Wikilink destination paths when creating missing targets.

**Create note.** Omit the body field. Check the filename and destination again before saving. Report conflicts, missing folders and permission failures without overwriting files or losing the draft. Cancel creates nothing. Create one `.md` file in the chosen directory with an empty body. Write only the chosen manual tags to front matter. Suppress duplicates, including a tag matching the chosen folder. With no manual tags, create an empty file without YAML. Do not copy content, other metadata, earmarks or the home pin from the source note.

Open the new note immediately, reveal its folder or originating virtual tag where applicable, and put the text cursor at the start of the body. The first keystroke writes into the note. Autosave as usual.

### Delete a folder

Offer **Delete folder** in the context menu of a physical folder under **All notes**. Exclude the library root, virtual tags, the reserved Attachments tree and the note’s folder chip. Resolve ambiguous rows to an exact directory first.

- **Empty folder.** Remove it immediately without a confirmation prompt. Leave the parent intact. If notes elsewhere still use its tag, keep the corresponding virtual row.
- **Nonempty folder.** Ask for confirmation with the exact path and the number of Markdown notes physically inside it, including every subfolder. Show zero when appropriate. Report the number of subfolders and other files, including hidden and ignored files, when present. Explain that the whole folder and its contents will be removed and that deletion may sync to others. Flag a home note inside the folder. Focus Cancel by default. Escape and Cancel leave all files untouched.
- **Scope and safety.** Never use the sidebar’s tag count to decide emptiness or deletion. A note stored elsewhere with the same manual tag stays untouched. Recheck the target and its contents before removal. If the folder changed, stop and refresh the count before allowing deletion. Never follow links out of the directory. Report errors and reconcile the tree with the filesystem.
- **After deletion.** Refresh the tree, counts, navigation, search and links. Clear affected earmarks, home pins and recent entries. Keep the current note open if it survives. If the selected branch disappears, select the closest surviving ancestor or All notes. Remove unused virtual tags as usual.

### Move a note or add a tag by dragging

**Move note…** on the page or a sidebar note and **Move…** on its folder chip open the same picker. Show the current relative file path. Offer the library root and all other real folders by their original full paths, including empty and nested folders. Exclude the current location, virtual tags and the reserved `Attachments/` tree. Select a destination and choose **Move**. Cancel or Escape leaves the file in place.

Drag a note from its inline row or by its page title onto a folder or tag under **All notes**. During a drag, hovering over All notes or a collapsed parent temporarily reveals its children without losing the dragged note. Restore the selected path after drop or cancellation. Highlight the target and show the proposed action. Keep ordinary title editing, text selection, scrolling and page swipes independent of dragging. Ignore cancelled drags, unrelated targets, external files and drops across libraries.

| Drop target | Result |
| --- | --- |
| Real folder | Move only the dragged Markdown file to that directory. If the row maps to several directories, ask which exact path to use. |
| Virtual tag | Append that full manual tag to this note’s YAML tags. Create front matter only if needed. Keep its location and all other tags. |

Dropping directly performs the action. Dropping onto the current folder or an existing tag does nothing. Offer the same operations without dragging through **Move note…** and **Add tag**.

For every move, recheck the source and destination before writing. Reject a missing or unwritable destination and filename conflicts without overwriting anything. Preserve the filename, content, manual tags, other properties, home pin and earmark. Update resolved links and backlinks, the folder chip, sidebar counts, search and copied paths. Moving to the root clears the derived chip. Leave empty folders intact. Keep the current note visible, switching to All notes if it no longer matches the active filter. Moving a different sidebar note should preserve the reader’s place.

### Other note actions

**Rename…** preselects the filename without `.md`. Keep the current folder and extension. Reject empty or invalid names and collisions in that folder without overwriting a file. On confirmation, update resolved references throughout the library, preserving link labels, headings and block IDs. Add folder paths where the new name would make existing links ambiguous. Refresh titles, search, backlinks and paths. Keep the note’s tags, properties, reading position, earmark and home pin. Cancel leaves the note and its links unchanged.

**Export to PDF…** opens a save dialog with `<note title>.pdf` as the suggested filename. Export only the targeted note, including its full scrollable content, rendered formatting, title, tags, inline images and editable properties after the body. Paginate long notes and keep links readable. Omit the generated table of contents, backlinks, file dates, app controls, editing syntax and raw YAML. Confirm before replacing a PDF. Cancelling leaves files untouched.

**Copy file path** copies one plain-text path including the filename and `.md` extension. Use the actual file location and native path separators. Tags do not determine the file location. Give brief confirmation on success and offer selectable text if clipboard access fails.

| Submenu entry | Example for a library at `/home/demo/kDrive/Team/Knowledge` |
| --- | --- |
| From library folder | `Projects/Alpha/Project overview.md` |
| From system root | `/home/demo/kDrive/Team/Knowledge/Projects/Alpha/Project overview.md` |

**Show in system explorer** reveals the selected Markdown file in File Explorer on Windows, Finder on macOS or the default file manager on Linux. If the file manager cannot select the file, open its containing folder. Report a missing file without creating it.

**Delete note…** always asks for confirmation, including from the keyboard. Name the note and library, explain that deletion removes the file from every tag and can sync to colleagues, and flag a home note. Focus Cancel by default. Escape or Cancel leaves everything intact. After successful deletion, clear the note’s pin and earmark and remove it from all lists and search. Preserve the active note if possible, otherwise choose the next note, then the previous one, then the empty state. Clear a missing home reference after external deletion too.

Apply actions to the indicated page or sidebar row. Open the targeted note when an action needs an editor or the Backlinks shortcut needs to reveal its details. Outside the menu, shortcuts target the focused note row or the active page. Add note also honours a focused tag or All notes. Keep list counts and navigation current after each action.

## Settings

Open Settings over the reading desk. Keep a dedicated menu on the left and show the selected section on the right. Select and focus **General** (**Allgemein**) every time Settings opens from the toolbar or its shortcut, even after the user last visited a different section. A direct link to a section, such as Add a library or Manage properties, opens that section instead. Keep the active section highlighted. Use ↑ and ↓ to switch sections, Tab to reach the controls and Escape to close. Preserve the current reading position unless the user opens a different library or removes the active one.

| Menu item | Controls and behaviour |
| --- | --- |
| General | Choose the interface language, toggle Automatic Updates, open the GitHub repository, compare versions, read release notes and check for or install an update. These preferences apply across libraries on the device. |
| Libraries | List library names and local folder paths. Mark the active library. Add a library by choosing a folder. Open an existing library or remove it from the list after confirmation. Leave the folder, notes and attachments untouched. If the last library is removed, offer Add library. |
| Links | Choose a library, enter a name and URL, and add or remove links in its sidebar. |
| AI integration | List all libraries first, each with its own **Enable AI** switch and provider choice. Put the default provider and shared account controls below the list. Offer only Codex initially. Connect an individual subscription through browser-based OAuth. Show the signed-in account and offer sign-out. |
| Keyboard shortcuts | Find a command, select its current binding and press a new key combination. Flag competing commands before changing a binding. Allow resetting one command or all commands to their defaults. |
| MCP servers | Select a library and list its servers by name, URL and connection status. Add a server, connect it through the server’s own OAuth flow, disconnect it or remove it from that library. Allow multiple connected servers. |
| Properties | Choose a library and configure the names offered by the **+** beside **Properties**. Start with Author and Source. Add or remove names and apply changes immediately. Reject blank names, duplicates and the reserved tags key. Removing a name from this menu leaves existing values visible, editable and intact in all files. |
| Themes | Select a library, choose **Modern** or **Medieval** and select **Light** or **Dark**. Preview both themes in the selected appearance. |

Keep Codex sign-in and each server’s authorisation separate. If the user cancels sign-in or access expires, show the affected connection as disconnected and offer to reconnect. Keep notes available offline. Disconnecting a server removes it from the assistant’s available sources immediately.

The interactive mockup uses sample folder paths and simulated server connections. It simulates note locations, folder tags, conversions, moves, drag-and-drop and folder deletion. Newly created sample notes accept body text immediately and save edits in browser storage when available. In Company Library, create a note from the virtual Strategy tag and then convert Strategy to a folder with the move option checked. Only the new root note moves. The other Strategy notes stay in their folders. It permits untagged root notes and illustrates path conversion in Add library. Filesystem scanning, watching and actual YAML writes belong to the desktop app. It starts with a simulated Codex account connected. Company Library has AI off and Personal Library has AI on, so switching libraries demonstrates both states. Connect and Disconnect change the preview for the current session. Neither action starts an OAuth flow. When browser storage is available, the mockup remembers the switch and provider choice separately for each sample library. A previous device-wide opt-out keeps both libraries off until individually enabled. Library and server changes last until reload. When local browser storage is available, the two sample libraries remember new, renamed and deleted notes, earmarks, home pins, recent note order and the last selected sample library. Theme and appearance choices, tag changes, property menus, property values and shortcut changes also persist in browser storage when available. The mockup uses sample files and dates for the library-wide file browser, attachment links and inline images. It simulates opening other file types in the default application and never modifies actual Markdown files. Backlinks use the sample links and supported links in newly created notes. Copy file path uses sample locations. Show in system explorer previews the folder with the note selected. Export to PDF uses the browser print dialog with Save as PDF. Full live preview and general Wikilink editing remain app-only features. The mockup simulates file timestamps, updates Modified on content edits and builds the outline from rendered sample headings or Markdown headings in new notes. The desktop app uses the Markdown parser and actual filesystem dates.

### Sidebar links

Open **Settings → Links** (**Einstellungen → Links**). Start with the active library selected. Choosing another library here changes which links you manage while keeping the current book open. Show each saved name and full URL together with **Remove** (**Entfernen**).

Enter a **Name** and **URL** and choose **Add link** (**Link hinzufügen**). Trim surrounding whitespace. Require a nonempty name and a complete HTTP or HTTPS address without embedded credentials. Allow intranet hosts, query strings and fragments. On error, keep both entries, explain the issue and focus the affected field.

Only Settings can add or remove links. Apply changes immediately to the selected library and remember them on this device across restarts, including an empty list. To change a name or destination, remove the link and add it again. Keep user-defined names in their original language.

In the mockup, Company Library starts with example destinations for Company website, IT support and Jira. Personal Library and new libraries start empty. Links open in a new tab. The two sample libraries retain their lists when browser storage is available. Libraries added in the mockup last until reload.

### General

**Language.** Offer **System** (default), **English** and **German**. In German the three labels are **System**, **Englisch** and **Deutsch**. Show the effective language below System. Use the operating system’s interface language, including regional variants such as `de-CH` and `de-AT`. Fall back to English for unsupported languages and missing translations. Re-evaluate System at launch and on system language changes. An explicit selection overrides the system until changed.

Apply a language change immediately. Keep the open library, note, scroll position, filters, unsaved edits and settings selection. Translate all app-owned text, including menus, tooltips, shortcut descriptions, accessible names, prompts, empty states, errors and update messages. Use locale-aware plurals, dates, sizes and ordering. Keep stable internal IDs, shortcut bindings and library data unchanged. Never translate a user’s writing, filenames, paths, tags, front matter keys or values. Bundle English and German resources for offline use. Store General preferences locally on this device, outside every library.

**Automatic Updates.** Default to on for direct downloads. Check for the latest stable release in the background at startup and daily while running. If a newer compatible version is available, download and verify it automatically. Offer **Install and restart** or **Later** before applying it. Never close the app while the user is writing. Turning the toggle off stops background checks and downloads. Manual updates stay available.

**GitHub links.** Place a **GitHub repository** link beside the App updates heading. Open the project’s repository home in the default browser. Make the number under **Latest version** a link to that release’s notes on GitHub, using the exact release tag associated with the displayed version. Keep it available when automatic updates are off, when the installed version is current and when showing a cached version. Leave **Current version** and “Not checked yet” as plain text. Neither link starts an update or changes any setting.

Give both links an underline, external-link icon, keyboard focus indicator and localised accessible name. Include the version number in the release link’s tooltip and accessible name. Use **GitHub-Repository** and **Versionshinweise auf GitHub** in German.

**Update Notolith.** Display **Current version** from the installed build and **Latest version** from the last successful check, with its time. Show “Not checked yet” when unknown. Use **Check for updates** to refresh on demand and **Update now** when a newer supported release is available. Show progress and prevent duplicate requests. State when the app is up to date. If offline, retain the last known result, mark it as stale and offer Retry. Keep the installed version unchanged on failed checks, invalid signatures, missing packages or cancelled downloads. Before installation, flush edits in all windows, resolve any save failures and preserve the reading position. Confirm the new version after relaunch.

The HTML mockup uses the browser language for System. Language and automatic update preferences persist across reloads when browser storage is available. The current and latest versions and installation steps are labelled examples. The mockup makes no update requests and installs no software. Its links open in a new browser tab. The temporary repository address is `https://github.com/notolith-app/notolith`. For the example version `1.1.0`, the link opens `https://github.com/notolith-app/notolith/releases/tag/v1.1.0`. Both addresses are placeholders. Replace the repository address before publication and use the same repository for the two links and the update manifest.

### GitHub Releases and self-updates

Use the [Tauri 2 updater](https://v2.tauri.app/plugin/updater/) for direct desktop builds. The public repo can host both the code and the update files. No separate update server or GitHub account is required for downloads.

1. Build supported Windows, macOS and Linux AppImage targets in GitHub Actions from a versioned tag. Enable `bundle.createUpdaterArtifacts` and use [tauri-action](https://github.com/tauri-apps/tauri-action) to upload the updater bundles, signatures and `latest.json` to a draft release. Keep the signing private key in protected release secrets and embed only the public verification key in the app. Apply platform signing and notarisation separately.
2. Verify that the manifest includes the semantic version and a version-specific HTTPS package URL and signature for each supported OS and architecture. Test the upgrade from the prior stable build. Publish the complete release as the latest stable version. Keep drafts and prereleases out of that channel.
3. Point the updater to `https://github.com/<owner>/<repo>/releases/latest/download/latest.json` using the [latest release asset URL](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases). Use the actual public repository coordinates at build time. Only accept a newer compatible version and verify the package signature before installation. Send no note or library data. Store-managed editions use their distribution channel’s update mechanism.

### Themes by library

In the app, every new library starts with **Modern · Light**. The user can give a work library and a personal library different looks. Never infer the theme from a library’s name, contents or location. In **Settings → Themes**, start with the open library selected. Switching the library selector here changes which library is being configured and leaves the current book open.

**Mockup only.** Company Library starts with **Modern · Light** and Personal Library with **Medieval · Light** so switching libraries shows the difference. Saved choices take precedence over these presets. New libraries in the mockup use the app default.

- Present the two themes as labelled visual previews. Show the selected theme with a check mark. Show Light and Dark as a separate single-choice control. Make both groups accessible by keyboard and announce the selected options.
- Apply each choice immediately and remember the pair locally for that library. Changing the theme keeps its current light or dark appearance. Changing appearance keeps its theme. For another library, update the previews and apply the choice when that library opens. Restore the saved pair on launch and when switching libraries.
- **Toggle light and dark mode** switches only the open library between Light and Dark without opening Settings. Keep the selected theme, reading position and editor focus. Save the change exactly as in Settings, even when another library was last configured there. The shortcut also works in the attachment browser.
- Each theme defines its own typefaces, type sizes, spacing, colours and materials. Offer only theme and appearance selection. Leave individual styling controls out of Settings. Respect platform scaling and accessibility preferences.

| Theme | Light | Dark |
| --- | --- | --- |
| **Modern** | Preserve the original mockup’s warm white paper, fine centre fold and quiet sage controls. | Use graphite paper, soft ivory lettering, a shaded fold and muted green accents. |
| **Medieval** | A realistic open leather binding with brass corners, worn stacked leaves, yellowed parchment, brown ink and deep red cloth ribbons. | Keep the leather, brass, worn edges and stitching visible. Shade the leaves deep umber and use warm pale lettering with amber and copper accents. |

In Modern, use the sidebar’s system font for body text, lists and H3 through H6. Preserve heading weights and italics. Keep the serif typeface for titles, H1 and H2.

Use Cormorant Garamond Bold for Medieval titles and Lora for the body and quotations. Bundle both typefaces with the theme so the book remains readable offline. Keep texture subtle behind text and concentrate wear at the edges. Keep the binding and page numbers still as the text scrolls. Use one uninterrupted leaf for a single page and for the attachment table. Show the centre seam only between the two pages of a spread.

Apply the chosen palette to the desk, sidebar, menus, search, settings, attachment browser and viewer controls. Preserve the colours of images and PDF content. Keep normal text at a contrast ratio of at least 4.5 to 1 against the reading surface and make focus, selection, links and errors distinguishable in all four combinations. Preserve the current note, page count, filter, scroll position, edits, pin and earmarks across appearance changes. Keep theme data out of Markdown, attachments and PDF exports.

### Adding a theme in code

Register each built-in theme with a stable ID, display name, preview, local assets and styles for both appearances. Share the book layout, editor, navigation and commands across themes. The shared interface uses named colour and typography variables. A theme may supply decorative layers behind the content. Build the Settings choices from the registry so a developer can add a theme without changing the editor or the settings flow. Fall back to Modern for an unavailable theme and Light for an unknown appearance. Keep the registry independent of how themes are supplied so it can support another source later. Ship only bundled themes, with no plugin loader, marketplace or user stylesheet editor.

## Keyboard shortcuts

Give virtually every command a shortcut. Keep all controls reachable by keyboard, including individual notes, tags and checklist items. Use the same command definitions for actions, tooltips and the shortcut list in Settings. Give icon buttons accessible names and visible focus indicators. Show shortcuts for the current platform.

Apply new bindings immediately to commands, tooltips and accessibility labels. Store them locally for all libraries on this device. Allow the same combination in mutually exclusive contexts, such as the reading desk and Search. Reserve Escape for cancelling shortcut recording, dismissing the active interaction or leaving fullscreen.

### Keyboard navigation and shortcut discovery

Use **Tab** and **Shift+Tab** to move forward and backward between controls. Let users leave the note editor in either direction. A Tab keystroke must never insert a tab character or spaces in a note. Preserve existing indentation, including literal tabs in pasted or imported Markdown. In long lists and trees, use one entry point and arrow keys within the group. Keep focus visible and let users reach actions without memorising their shortcuts.

**Proposal to try in the mockup.** **F1** opens a floating, searchable shortcut reference. The keyboard button in Settings → Keyboard shortcuts opens the same reference. The final help key is still open for feedback. Keep Tab available for navigation.

- Group commands under headings and pair each action with its current localised binding. Include remapped shortcuts and distinguish actions available only in Search. Keep editing of bindings in Settings.
- Give the dialog an accessible name. Initially focus the title so screen reader users can navigate the headings and individual command pairs at their own pace. Announce the filtered result count, without automatically reading the whole list.
- Keep Tab and Shift+Tab within the dialog. Escape or Close dismisses it and restores focus to the previous control. Preserve selection and reading position.

### Default bindings

| Action | Linux and Windows | macOS |
| --- | --- | --- |
| Collapse or expand the sidebar | `Ctrl+\` | `Cmd+\` |
| Search the active library | Ctrl+F | Cmd+F |
| Replace | Ctrl+H | Cmd+Option+F |
| Toggle fullscreen | F11 | F11 |
| Open Settings on General | Ctrl+, | Cmd+, |
| Toggle light and dark mode for the current library | Alt+Shift+L | Option+Shift+L |
| Ask your library (when available) | Ctrl+K | Cmd+K |
| Open the library dropdown | Ctrl+O | Cmd+O |
| Cycle to the next library | Ctrl+Shift+O | Cmd+Shift+O |
| Show All notes, Recent notes or Earmarked notes | Alt+1, 2 or 3 | Option+1, 2 or 3 |
| Browse the library’s Attachments folder | Alt+4 | Option+4 |
| Focus folders and tags or inline note rows | Alt+T or Alt+N | Option+T or Option+N |
| Open the context menu | Shift+F10 or Menu | Shift+F10 |
| Add note | Alt+Shift+N | Option+Shift+N |
| Convert the focused virtual tag or empty folder | Alt+Shift+G | Option+Shift+G |
| Add tag to the targeted note | Alt+Shift+T | Option+Shift+T |
| Pin as home or unpin | Alt+Shift+P | Option+Shift+P |
| Toggle earmark on the targeted note | Alt+Shift+E | Option+Shift+E |
| Focus the first backlink | Alt+Shift+B | Option+Shift+B |
| Open the property picker | Alt+Shift+M | Option+Shift+M |
| Rename the focused note, tag or folder | F2 | F2 |
| Move the targeted note | Alt+Shift+V | Option+Shift+V |
| Export note to PDF | Alt+Shift+X | Option+Shift+X |
| Open the Copy file path submenu | Alt+Shift+C | Option+Shift+C |
| Show in system explorer | Alt+Shift+F | Option+Shift+F |
| Delete note with confirmation | Alt+Shift+D | Option+Shift+D |
| Previous or next note | Alt+← or Alt+→ | Option+← or Option+→ |
| Toggle the open note’s earmark | Alt+Shift+← | Option+Shift+← |
| Search everything, filenames or contents while Search is open | Alt+1, 2 or 3 | Option+1, 2 or 3 |

Use ↑ and ↓ to move through sidebar entries or search results and Enter to select. Escape closes the active panel. Focusing the library selector, folders and tags or inline notes expands the sidebar if needed. Focus tags opens All notes if necessary. Focus notes targets the first visible note or the selected branch if there are no inline notes. Keep shortcuts scoped to the active panel and preserve normal text entry, editing shortcuts and input methods. Test the defaults on all three platforms and with different keyboard layouts.

## Files and collaboration

Ordinary Markdown files and attachments are the shared record. The app opens a local folder, including one synced by kDrive or Dropbox. Reading, editing and search work offline for files available locally.

Each colleague sets up kDrive independently, then opens the synced team folder as a library in Notolith. The local path can differ from one computer to another.

Keep theme and appearance choices, sidebar links, other preferences, available property names, reading position, earmarks, home note, recent note history, AI history and a rebuildable search index in OS application data, separated by library. Store secrets in the OS credential store. Keep application data out of the library. The Attachments folder contains shared user files. A local index avoids conflicts between colleagues.

Watch for file creation, changes, moves, folder renames and deletions. Coalesce repeated events and wait for a stable file before reading it. Rescan on reopen or after missed events. Run the same discovery and folder-tag rules as on first open, including after an external editor clears the tags. Refresh the page, tag tree, counts, search and links without requiring a restart.

The watcher and indexer never write tags to disk. For user edits, save only changed content. Preserve encoding, line endings and body content. Recheck the file version immediately before an atomic save. Ignore notifications for unchanged content so sync and watcher events cannot cause repeated writes. If a file is incomplete, malformed, read-only or unavailable, keep the draft, identify the affected path and retry the check when safe. Never silently recreate a missing file or retry a conflicting write. Every scan, including the first, must leave modification times alone.

### Proposed behaviour when a note changes on disk

Notolith protects unsaved edits on this computer. kDrive or Dropbox handles synchronisation between computers. Two people can both save before either computer receives the other edit. Leave any conflict copies created by the sync client intact. Never assume that a successful local save has reached a colleague. The first release has no live co-editing, automatic merge or merge window.

Remember the contents of the last revision loaded or saved successfully, including front matter. On a stable external change and immediately before every save, including autosave, compare the file on disk and the current draft with that revision. Compare content even if timestamps match. Ignore timestamp-only changes and notifications for the app’s own writes.

| What changed | What Notolith does |
| --- | --- |
| Only the file on disk | Reload it quietly. Refresh the index and preserve the reading position and cursor where possible. |
| Only the draft | Save normally and update the remembered revision on success. |
| Both now contain the same content | Mark the note as saved without rewriting it or prompting. |
| Both changed and differ | Pause writes to this note, retain the draft and show one warning. Other notes can still save. |

**Note changed on disk** (**Datei wurde extern geändert**). Show the library-relative path and explain that the file changed outside Notolith while the user was editing it. Offer two explicit choices with their consequences. Never guess who edited the file or which version is newer.

- **Use version on disk** (**Dateiversion übernehmen**) reloads the file and leaves its contents and modification time untouched.
- **Keep my version** (**Meine Version behalten**) replaces the file on disk with the current draft. Explain that the change may sync to colleagues.
- **Cancel** (**Abbrechen**), Escape or closing the warning keeps both versions untouched. Focus Cancel initially. Keep the draft visible with **Autosave paused** and a **Resolve** action. Do not reopen the warning on every keystroke. Preserve unresolved drafts locally across navigation and restart. If a draft cannot be preserved, prevent closing it silently.

On either choice, recheck the disk revision immediately before acting. If it changed again, reassess the conflict and request a fresh choice if necessary. Before replacing either version, keep a private recovery copy of the displaced content in local application data outside the shared library. Offer to reveal that copy after resolution. If preservation or saving fails, keep the draft and the warning. On success, update the remembered revision, refresh search and resume autosave for that note. Bulk Replace continues to skip and report conflicting files.

In the mockup, use **Preview a save conflict** in the Company Library’s *Getting started* note to try the warning. The choices demonstrate the outcome without changing notes or accessing the filesystem.

## AI and external knowledge

### Optional AI

Notolith works without an AI account. A new installation has no connected provider. Skip sign-in prompts at startup. Reading, editing, searching, replacing text and browsing attachments remain available without AI.

Open **Settings → AI integration** (**Einstellungen → KI-Integration**) to see every library in one scrollable list, in the same order as the sidebar selector. Mark the active library. Show each library’s name, **Enable AI** (**KI aktivieren**) switch and **AI provider** (**KI-Anbieter**) choice together. Use a separate labelled group for each library. Keep the controls visible without a library dropdown or an extra click. On narrow screens, stack them within the group. If the list is empty, offer a link to add a library.

- **Library settings.** New libraries start with AI off. Apply changes immediately to the named library, even if it is in the background. Keep the current library, note and scroll position unchanged. Save the switch and provider choice locally by stable library identity. Changing the provider never enables AI.
- **Shared settings.** Put the default provider and account connection below the list. Each library can use the default or choose a provider explicitly. Signing in or reconnecting preserves every switch. Explain which libraries a shared account disconnect affects.
- **Privacy.** Enforce the library switch before preparing AI context and before sending any provider or MCP request. Exclude disabled libraries from assistant searches, indexing for AI, summaries, background jobs and tool access. This includes their files, names, paths and metadata. Keep ordinary local search available. When disabling AI, cancel queued work, stop active calls where possible and discard late results. Retain the library’s provider choice, connection settings and history for later use.
- **Switching libraries.** Bind each request, result and source to its originating library. Close the previous assistant view and check the destination’s switch and provider before showing the assistant. Never reuse another library’s notes, chat history or MCP context.

| Active library’s AI setting | Effective provider | Reading desk |
| --- | --- | --- |
| Off | Any | Hide Ask your library and deactivate its shortcut. |
| On | Missing, signed out or requires reconnection | Keep the assistant hidden. Offer setup or reconnection in AI integration. |
| On | Configured and signed in | Show Ask your library and enable its shortcut when the library has notes. |

A hidden button leaves no blank control or keyboard focus stop. Keep the position indicator visible. Omit unavailable assistant commands from floating shortcut help while retaining any customised binding in Settings. Connecting an MCP server alone cannot enable the assistant.

### Chat on the page

Open **Ask your library** with its button or shortcut. Use the same paper, clip and close control as **Clip to the side**. Focus the message field at the bottom. Keep it and the Send button in place while the conversation above scrolls. Enter sends, Shift+Enter inserts a line break and blank messages cannot be sent. Announce new answers and keep the source links with each answer.

In landscape, leave the current note visible and usable. Page turns and opening a source note change the left page only. In portrait or square windows, cover the single page with the chat sheet. Opening a note reveals it and puts chat away. Preserve the conversation and unsent draft for the same library when closing, resizing or replacing chat. Reopening chat restores that library’s conversation. Close chat immediately if the provider or library becomes ineligible. Clipping a note alone never sends its contents to a provider.

The mockup shows a sample exchange and uses local word matches to suggest notes for new questions. It keeps messages and drafts in memory per library until reload. It makes no AI or MCP requests.

### Providers and sources

1. **Personal first.** Start with Codex. Choose a default provider and allow per-library overrides. Each person signs in individually. Let the assistant search the active library and read relevant passages on demand. Offer the current note or the whole library as scope. Keep writes subject to explicit review.
2. **Multiple MCP servers.** Register connections locally and enable them per library. Support remote Streamable HTTP and trusted local stdio commands where permitted. Let users narrow sources for each question. The assistant chooses among enabled tools.
3. **Corporate later.** A separate MCP server can search the company website, published Docusaurus documentation and FreeScout. Enforce employee permissions on the server. Prefer current approved procedures, label historical tickets and flag conflicting or missing evidence.

Provide a short setup guide with the company MCP server URL. In Settings → MCP servers, select the team library, add the server by name and URL, then choose Connect and sign in with your company account. Colleagues can read and edit shared notes without connecting to the server.

When the assistant is available, switching libraries starts or resumes an isolated session with its own tools and history. Never mix personal and company context. Treat retrieved material as data. Make clear what may leave the device and approve provider terms before processing customer data.

## Proposed stack

| Area | Choice |
| --- | --- |
| Development | IntelliJ IDEA Ultimate, Rust plugin, JetBrains AI Assistant with Codex, Git and a public GitHub repository with an open-source licence |
| Desktop | Tauri 2 and Rust for files, native permissions and filesystem monitoring with `notify` |
| Interface | React, TypeScript, Vite, pnpm, CSS/Tailwind, Radix UI, Lucide and Zustand |
| Markdown | CodeMirror 6, remark/rehype and YAML frontmatter |
| Search | Local SQLite with FTS5, incremental updates and full rebuild |
| AI | Provider adapter, Codex App Server first, MCP connections, optional Claude and Mistral later |
| Quality and releases | Cargo tests, Vitest, Playwright for browser UI, GitHub Actions and native tests on all three systems |

### Window and Settings acceptance checks

- Add a link to a background library and verify that the current sidebar stays unchanged. Switch libraries and check the globe and name directly below Attachments. Open a link by mouse and keyboard from both a note and filtered Attachments. Verify the destination and that the current view stays intact.
- Test blank names, invalid URLs, script URLs, long names and an intranet URL with a query and fragment. Remove the last link and restart. Check that the row stays gone, the other library keeps its links and both English and German layouts work at narrow widths.

- Check the AI integration list in English and German at wide and narrow widths. Change the provider and switch of a background library. Verify that the active note, other libraries and reading position stay unchanged. Add a library and verify AI starts off.
- With Codex connected, disable AI for Company Library and enable it for Personal Library. Switch in both directions, restart, sign out and reconnect. Verify the button, shortcut and shortcut help follow each library’s switch and provider availability. Disable AI during a request and verify that queued work stops, late results stay hidden and no disabled library content reaches a provider or MCP tool.

- Test opening the dropdown from an expanded sidebar, collapsed strip and fullscreen. Cancel, then choose with Enter. Cycle through zero, one, two and three libraries, including wraparound, holding the keys down, changing shortcuts and switching from Attachments. Verify the active library, theme and announcement.
- Navigate into and out of a note with Tab and Shift+Tab and compare the Markdown before and after. In the proposed shortcut reference, check opening, filtering, remapping and focus restoration in English and German. Test heading navigation and command names with a screen reader. Check native desktop shortcuts separately from the HTML preview, where the host browser can intercept keys.

- Start with a saved legacy one-page preference. Verify two pages in landscape and no page selector in General. Open note 4, resize through square to portrait and back. Check the tag row, properties, file dates, active selection and reading position. The outline must disappear completely in square and portrait windows.
- Test a single note and an odd-length list. Step forward and back by one with buttons and keys. Confirm a single highlighted note, one ribbon, correct history and the matching details at both ends.
- Clip the open note and check both titles match. Change a task on the left and verify its read-only state on the right. Scroll the clip, turn a page, choose a sidebar note and open a search result. Verify that only the left note changes. Clip a different sidebar note and check that the left page, history and position stay put. Close the sheet and check the current note’s details and focus.
- In Personal Library, replace a clip with chat, enter a multiline message and open a source. Check the fixed composer, scrolling history and close button. Replace chat with a clip, close it and verify that the older sheet stays closed. Test rotation, a deleted reference, AI disabled mid-chat, library isolation and both languages and themes.
- Try H2 through H6 with skipped levels, repeated titles, an H1 and fenced Markdown examples. Edit, reorder and delete headings. Follow the second duplicate by keyboard and check the left page scrolls to it while the right page stays still. Check a note without headings.
- Compare dates with the filesystem before and after edits and an external reload. Test unavailable creation time and custom YAML fields named Created and Modified. Verify only the YAML values can be edited.
- Check both themes on narrow and ultrawide screens with the sidebar open, collapsed and hidden in fullscreen. Measure equal margins within the reading area and a maximum width of 840 logical pixels per page. Rotate the window in Attachments and check that the table and its filter stay intact until returning to notes.
- Open Settings with the button, switch to Libraries, close it and reopen it by keyboard. Verify that General is selected and focused. Repeat in German, then check direct links to Libraries and Properties.
- Enter fullscreen from the expanded sidebar, collapsed strip and narrow overlay. Check F11, the exit icon and Escape in the book and Attachments. Verify that no strip, backdrop or unused margin remains. Check focus, page position, file filter and sidebar restoration on exit.
- In native builds, test dragging and resizing in both views, all window controls, fullscreen from a maximised window and returning through the OS. Verify that dragging the header never intercepts a click on a control.

- Check the library selector, Settings, menus, shortcuts and messages in both languages. Use Library and Libraries in English and Bibliothek and Bibliotheken in German. Verify that the toolbar button and its shortcut collapse and expand the sidebar without changing the current library or reading position. Check that Settings has no duplicate visibility control.

- Test German (Germany, Switzerland and Austria), English and an unsupported system language. Override System, switch libraries, relaunch and return to System. Check German labels on narrow screens, in both themes, in menus, dialogs and accessibility descriptions. A note named “Settings” and a tag named “Help” must retain their original spelling.
- Open both GitHub links by mouse and keyboard in English and German. Check the repository root and the release tag for the displayed version. Verify that an unknown version has no link, a cached version still opens its own notes after a newer release appears and opening either link leaves the update state unchanged.
- Disable Automatic Updates, restart and verify there is no background request. Run a manual check. Test an up-to-date build, offline startup, an interrupted download, an invalid signature, a missing architecture and a newer signed release. Defer installation, then install after editing a note. Verify saved content, reading position, settings and the running version after restart.

### Theme acceptance checks

- Start with two unconfigured libraries. Set the personal library to Medieval · Dark while reading the company library. Confirm the company desk stays Modern · Light. Switch back and forth, restart and verify both choices. Change one setting at a time. Test keyboard selection, unavailable preferences and removal of the active library.
- Try all four combinations on a single page, a spread and the attachment table. Check long titles, links, checklists, editable tags, properties, menus, focus indicators and narrow Settings panels. Confirm that the binding stays clear of live controls and no fold crosses a single page or the table.
- Toggle appearance by shortcut twice, then remap the command and repeat in Attachments. Verify that only the current library changes and the saved appearance agrees with Settings after a restart.
- Change appearance partway through a long note. Check the reading position, sidebar and unsaved text. Compare the file contents and exported PDF before and after.

### Editor acceptance checks

- Check the toolbar + in the expanded and collapsed sidebar, F11, Escape and the fullscreen exit control. Open Add note from the toolbar, shortcut, a folder, a virtual tag and an existing note. Change the folder, add suggested and new tags, remove one, and try a duplicate. Verify that Cancel leaves no file and a collision preserves the draft.
- Create a note with no tags, then one in a subfolder with manual tags. Check the empty body, cursor placement, first typed character, autosave and reopened Markdown. Verify no folder tag is written.
- Delete an empty folder and check that no prompt appears. For a nonempty folder test nested notes, ignored files, an empty subfolder, a home note, tags shared with notes outside the folder, cancellation and a changed directory during confirmation. Verify the physical count, retained external notes, navigation and reopened library.

- Switch between an unmarked note and an earmarked note in each theme and appearance. Confirm the stripe pattern survives hover and keyboard focus. Toggle the earmark, pin the note, then remove the earmark. Check that the stripes return and the pin disappears.
- Pin the second earmark and relaunch. Check that it opens with its own details at position two. Visit each earmark exactly once. Repeat in portrait, then unpin and check the first earmark on relaunch.
- Remove a pinned note from Recent notes. Check that the note remains searchable, earmarked and pinned. Clear history with the branch open and collapsed, check the empty state and count, then switch libraries and restart. Confirm that the other library’s history is intact. Reopen a removed note and check that it appears once.
- Open 11 different notes. Verify that Recent notes shows 10 and the oldest note remains available in All notes. Reopen a listed note and verify that it moves to the top once. Check the count, switch libraries and restart. Confirm that each library retains its own 10 most recent notes.
- Remove all earmarks and restart. Verify that Recent notes opens on the newest surviving note. Test deleted and renamed targets, an empty history, an empty library, and switching between libraries with different pins and histories. Check that an explicit empty section stays open during the session.
- Start with Project overview and Getting started earmarked. Check the four built-in rows followed by any sidebar links, inline earmarks, no section headings and one + button in the toolbar above the tree. Repeat with a pinned home, no earmarks, a second library and both interface languages.
- Use a library with hundreds of nested notes and a few root notes. Select All notes, Projects, Alpha, a sibling, a different top-level tag, Recent notes, Earmarked notes and Attachments. Confirm that only the active path is open, that only the selected branch lists notes and that the file browser adds no sidebar list. Check root notes that also carry manual tags.
- Drag an earmarked note onto a nested destination by hovering over closed branches. Cancel and verify the original selection. Test creation, renaming, moves, note menus and keyboard focus on inline rows in both layouts.

- Check that folder and manual tag chips use the corresponding sidebar icons without hash prefixes. Include a root note, a nested folder and a manual tag that matches a different folder. Check the accessible labels and print preview.
- Click, right-click and tap each chip type in both layouts. Verify the two correct actions, absence of ×, keyboard access and cancellation. Remove a tag without a prompt and confirm that only the owning note changes.
- Move a note from a page, a folder chip and an off-screen sidebar row. Drag from the list and title onto nested and empty folders. Try the root in the picker. Verify paths, links, manual tags, home status, active filters and persistence. Test duplicate filenames, cancellation, ambiguous paths and vanished folders.
- Drop onto a virtual tag twice. Confirm one manual tag and no file move. Check a note without front matter, a note already in a folder, a cancelled drop and a cross-library attempt.
- Rename a manual tag and a nested branch from the sidebar and the note row. Check full-segment matches, affected counts, cancellation, F2, library isolation and persistence. Rename a folder with spaces and subfolders from both places. Verify physical paths, matching manual tags, links, search, counts and unchanged front matter. Reject collisions, traversal and reserved paths.
- Check folder and tag icons on parents and leaves. Create notes from a nested real folder, a virtual tag, an empty folder with spaces in its name and All notes. Compare the copied file paths, primary tags, duplicate filename handling and locations after reopening.
- Convert a virtual tag to a folder, leaving existing files in place. Convert the empty folder back while notes elsewhere still reference it. Repeat with no references and verify the row disappears. Check the last manual tag removal and last note deletion. Keep empty real folders visible.
- Convert Strategy with the checkbox selected. Include two root notes tagged Strategy, a root note tagged only Strategy/Research and a Strategy note in a subfolder. Expect a count of two and only those two moves. Verify the stored tags, single folder chip, links, paths and home note after reopening. Test zero eligible notes, cancellation and a file moved while the dialog is open.
- Cancel both conversions, try an occupied folder, and add an ignored file or a subfolder during confirmation. Verify that nothing is deleted. Check isolated libraries, nested tags, naming collisions and both interface languages.

- Open an existing library containing a root note without metadata, a tagged root note, nested folders with repeated spaces and Unicode names, a plain subfolder note, a note with only Author, a note with manual tags and another with a matching folder tag in second place. Verify the folder chip and counts without any writes on first open or repeat scans. Compare bytes and modification times. Add a manual tag and a property to a plain subfolder note and verify the folder tag is absent from YAML. Preserve any pre-existing manual match.
- Create a Markdown file externally while the app runs, then clear its tags, move it between folders and finally move it to the root. Check live updates, no duplicate tags and no sync loop. Verify that non-Markdown files outside Attachments are ignored, while everything under Attachments stays out of the notes and receives no front matter.
- Test a read-only file, invalid YAML, an interrupted sync and a simultaneous edit. Verify that original content survives and that processing other notes continues.
- Change a clean note externally, then repeat with unsaved body or property edits. Check quiet reload, identical edits, a timestamp-only change and divergent edits. Exercise both choices, recovery, Escape, navigation and restart. Change the file again while the warning is open and confirm a stale choice cannot overwrite it. Repeat with two computers saving offline before kDrive reconnects and verify that the app leaves conflict copies alone.

- Invoke Replace from the details page, a sidebar note and the shortcut in portrait. Check the active target and that Search still works independently. With a tag filter active, compare Current note and All notes. Verify paths, snippets, counts, keyboard focus and German labels.
- Match three files and check two. Verify Replace next changes one occurrence, Replace in 2 files leaves the third intact and Replace all includes it. Cancel confirmation, undo a batch and reopen the library. Verify titles, YAML, attachments and other libraries are intact.
- Test literal punctuation, a blank replacement, named and numbered captures, zero-width matches, invalid or slow patterns, replacement text containing the query and an external edit during review.

- In each layout and theme, check empty and wrapped tag rows before hover and during editing. Verify that the two plain **+** buttons stay visible and align at the right edge. Tab to each button and activate it. Try the Add tag shortcut on the right page and a sidebar note. On touch, check that a long press on the tag button displays its tooltip and a tap focuses the input.
- On an untagged root note, add a suggested tag, create a nested tag and try a duplicate with different capitalisation. Remove each manual tag, including the active filter. Confirm that the root note can be untagged again and that a subfolder note retains its folder tag. Verify the sidebar counts, library isolation and YAML after reopening.
- Enter two web addresses in a property with surrounding text and punctuation. Open each link, then edit the value without following a link. Verify that removing an address removes the link and that the stored text remains unchanged by detection.
- Compare a tags-only note with one containing Author, Source and an unconfigured key. Check that each has the correct properties and its own read-only file dates. Use the Properties shortcut on a closed sidebar note, choose a field and verify immediate cursor placement. Open the picker with **+** and dismiss it with Escape. Check that focus returns to **+**. Edit it, switch notes, then reopen the file. Verify that the value appears once in the YAML at the top and that the body is unchanged.
- Remove a name in Settings and verify that saved values remain. Clear the last editable property in each layout. Verify that the file dates remain directly under **Properties** without an extra heading or divider. Test escaping, existing YAML lists and external file conflicts.
- In both layouts, edit a heading and a multi-line block, move the cursor, then click outside. Verify that only the active line or block exposes syntax, the page returns to full formatting and focus changes alone leave the file unchanged.
- Open an existing Obsidian folder as a library with duplicate filenames, aliases, heading and block references, embeds and missing links. Check navigation, completion and creation of a missing note. Rename a target and reopen the files in Obsidian to verify that the links still resolve.
- Rename each visible note by clicking its title. Save with Enter, save by moving focus, cancel with Escape and try an empty name. Check that the corresponding sidebar row, file paths and incoming links update only for a successful rename.
- Check that page, details and sidebar note menus omit Backlinks and Properties. Verify that Copy file path still opens its submenu.
- Check Backlinks between the outline and Properties in landscape and just above Properties in portrait. Follow an out-of-filter source by keyboard. Check that repeated links appear once and duplicate titles show paths. Remove the last incoming link and verify that no heading, extra rule or blank space remains. Restore the link and check that the section returns.
- Test a cancelled rename and a conflicting name. Rename a pinned note, reopen the library and verify the pin and incoming links.
- Target an off-screen sidebar note in a nested folder. Compare both copied paths with the selected file in the system explorer. Export a long note with an image and properties and verify that only that note appears across the PDF pages. Check cancellation and overwrite handling.
- Browse a library with hundreds of attachments, including unlinked files and duplicate names in subfolders. Verify that switching between portrait and landscape keeps one table, that neither list appears in the sidebar, and that sorting and filtering preserve access to the correct file. Return to the same note and scroll position.
- Check the chain icons for an unlinked file and a file used by multiple notes. Reference the same file twice in one note and verify that it appears once in the menu. Jump to a note outside the current tag. Remove the last reference and check that the icon changes to a broken chain.
- Open an image, a multi-page PDF and a TXT file from both the table and a note. Verify that only the image can appear inline, a PDF embed stays a link without changing the file, and closing the viewer restores the reading position. Verify literal TXT rendering, check a CSV file in the system default app and switch libraries to verify file isolation.

## Delivery order

1. **Personal library.** Validate both reading layouts, editing, navigation, search and file safety on a test library. Resize while editing a property and test the last note in an odd-length list. Check swipes in portrait and landscape, relaunch with a pinned home note, create from a nested tag and test both cancelling and confirming deletion of the home note. Test adding and removing libraries, remapping shortcuts and restoring defaults. Exclude graph view, community plugins and custom sync.
2. **Assistant.** Verify in-app subscription sign-in separately from IDE access. Test OAuth sign-in, cancellation and reconnection with two MCP servers. Check that switching libraries isolates their sources and history. No company server required.
3. **Direct distribution.** Publish the source and build instructions under the chosen open-source licence. Use public GitHub Releases to ship a signed Windows installer, signed and notarised macOS DMG and Linux AppImage. Use the Tauri updater with signed updates. Consider DEB and RPM packages as needed.
4. **Team pilot.** Open the same team folder on two machines with different kDrive paths. Test concurrent edits, then follow the guide to connect the company MCP server. Verify permissions and check that company tools are unavailable in the personal Dropbox library. Test offboarding by revoking kDrive and company service access. Previously synced files and local indexes may remain on the device.
5. **Optional store distribution.** Consider free store editions later. Check sandboxed library access and local process support for each channel. Remote MCP should work independently of local executables.
