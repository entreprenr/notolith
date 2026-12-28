import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useState, useRef } from 'react'
import { flushSync } from 'react-dom'
import { invoke } from '@tauri-apps/api/core'
import { ChevronRight, Clock, FileText, LoaderCircle, X } from 'lucide-react'
import { Dropdown, positionDropdown } from './Dropdown'
import { arrow } from './Sidebar'
import { TagInput } from './Book'
import {
  binding,
  chord,
  emptyFolder,
  exportPdf,
  focus,
  label,
  moveNote,
  renameNote,
  run,
  shortcut,
} from './commands'
import type { PdfOptions } from './settingsStorage'
import {
  branchRenames,
  canonicalTag,
  clean,
  copyPaths,
  distinct,
  join,
  key,
  metadata,
  name,
  parent,
  parseNote,
  renamedPath,
  renamedTag,
  renameTags,
  tagMergeDestination,
  title,
  under,
  validPath,
  validTag,
  type Inventory,
  type PathRename,
  type Snapshot,
} from './model'
import {
  activeProvider,
  attachmentUsage,
  batch,
  change,
  closeWindow,
  countLabel,
  current,
  dialog,
  dismiss,
  edit,
  ensureSaved,
  errorText,
  files,
  general,
  notice,
  narrow,
  openNote,
  paths,
  perform,
  relocate,
  renameAttachment,
  resolveConflict,
  retrySave,
  select,
  sidebarSection,
  state,
  switchLibrary,
  t,
  trashAttachments,
  tree,
  useDesk,
  type Dialog,
  type PdfRequest,
} from './store'
import { Settings, Help } from './Settings'
import { Search, Replace } from './Search'
import { Viewer } from './Attachments'
import { clearChat, noteAction, selectedModel } from './assistant'
import { correctedBody, parseCorrections, type Correction } from './proofreading'
import {
  noteEditor,
  translationChanged,
  translationEdit,
  translationLanguages,
  translationSource,
  type TranslationLanguage,
} from './translation'
import { folderReferences, headings, label as noteLabel, references, retargetWikilink } from './links'

export function Heading({ text }: { text: string }) {
  return (
    <div className="line" data-tauri-drag-region="deep">
      <h2>{text}</h2>
      <button type="button" aria-label={t('Close')} onClick={dismiss}>
        <X />
      </button>
    </div>
  )
}
const folderActions = ['add', 'addFolder']
const attachmentActions: Record<string, string> = {
  renameAttachment: 'Rename attachment',
  deleteAttachment: 'Delete attachment',
  clearAttachments: 'Clear unreferenced attachments',
}

function menuActions(item: Dialog, folders: string[]) {
  if (item.section === 'files') return item.path ? Object.keys(attachmentActions) : ['clearAttachments']
  if (item.chip) return ['rename', item.directory ? 'move' : 'remove']
  if (item.tag)
    return [
      ...(folders.length ? folderActions : ['add']),
      'rename',
      ...(!folders.length || folders.some(emptyFolder) ? ['convert'] : []),
      ...(folders.length ? ['deleteFolder'] : []),
    ]
  if (item.section === 'recent') return ['clear']
  if (item.section === 'all') return folderActions
  if (!item.path) return []
  const { wide, section } = state()
  return [
    'add',
    'tag',
    ...(wide ? ['clip'] : []),
    'pin',
    'bookmark',
    'replace',
    'ai',
    'rename',
    'move',
    'export',
    'copy',
    'show',
    ...(section === 'recent' && item.origin?.closest('nav') ? ['forget'] : []),
    'delete',
  ]
}

function Menu({ item }: { item: Dialog }) {
  const { prefs, assistantAction, root } = useDesk()
  const { path = '', tag = '', chip, kind, position } = item
  const [submenu, setSubmenu] = useState(
    kind === 'copy' ? 'copy' : kind === 'languages' ? 'translate' : '',
  )
  const [fallback, setFallback] = useState('')
  const [target] = useState(() => {
    if (!path || item.section === 'files') return
    const note = current(path)
    if (!note) return
    const editor = noteEditor(path)
    const range = editor?.hasFocus ? editor.state.selection.main : undefined
    return { note, selection: range?.empty ? undefined : range }
  })
  const translateLabel = target?.selection ? 'Translate selection' : 'Translate note'
  const menu = useRef<HTMLDivElement>(null)
  const returnTo = useRef('')
  const pointerMenu = useRef(item.openedByPointer)
  useLayoutEffect(() => {
    if (kind === 'property') return
    const element = menu.current!
    function place() {
      const { width, height } = element.getBoundingClientRect()
      const left = position?.x ?? (innerWidth - width) / 2
      const top = position?.y ?? (innerHeight - height) / 2
      element.style.left = Math.max(8, Math.min(left, innerWidth - width - 8)) + 'px'
      element.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px'
    }
    const observer = new ResizeObserver(place)
    observer.observe(element)
    window.addEventListener('resize', place)
    const previous = returnTo.current
    returnTo.current = ''
    const first = previous ? `[data-action="${previous}"]` : 'button:not(:disabled, [data-back])'
    if (pointerMenu.current) element.focus()
    else element.querySelector<HTMLElement>(first)?.focus()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [submenu, kind, position])
  const folders = tree().get(key(tag))?.folders ?? []
  const actions = submenu === 'ai' ? ['proofread', 'translate'] : menuActions(item, folders)
  const isFolder = chip ? !!item.directory : folders.length > 0
  const names: Record<string, string> = {
    ...attachmentActions,
    ai: 'AI actions',
    proofread: 'Proofread…',
    translate: translateLabel,
    addFolder: 'Add folder',
    clip: 'Clip to the side',
    pin: prefs.home === path ? 'Unpin from home' : 'Pin as home',
    bookmark:
      prefs.home === path
        ? 'Remove bookmark and unpin'
        : prefs.bookmarks.includes(path)
          ? 'Remove bookmark'
          : 'Add bookmark',
    rename: !tag ? 'Rename note…' : isFolder ? 'Rename folder…' : 'Rename tag…',
    remove: 'Remove tag',
    deleteFolder: 'Delete folder',
    forget: 'Remove from recent notes',
    clear: 'Clear recent notes',
    convert: folders.length ? 'Convert to virtual tag' : 'Convert to folder',
  }
  const { relative, absolute } = copyPaths(root, path, navigator.platform.startsWith('Win'))
  async function copyPath(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      dismiss()
      notice('Copied')
    } catch {
      setFallback(value)
    }
  }
  function back() {
    pointerMenu.current = false
    returnTo.current = submenu
    setSubmenu(submenu === 'translate' ? 'ai' : '')
  }
  function translate(language: TranslationLanguage) {
    if (!target || assistantAction) return
    dismiss()
    void run('translate', { path, origin: item.origin, translation: { ...target, language } })
  }
  return (
    <div
      id="actions"
      ref={menu}
      role="menu"
      tabIndex={-1}
      onKeyDown={(event) => {
        arrow(event)
        if (submenu && kind === 'menu' && ['Escape', 'ArrowLeft'].includes(event.key)) {
          event.preventDefault()
          return back()
        }
        const button = event.target as HTMLElement
        if (event.key === 'ArrowRight' && button.matches('[aria-haspopup="menu"]')) {
          event.preventDefault()
          return button.click()
        }
        if (
          submenu === 'translate' &&
          !event.nativeEvent.isComposing &&
          !event.ctrlKey &&
          !event.metaKey
        ) {
          const digit = event.code.match(/^(?:Digit|Numpad)([1-5])$/)?.[1] ?? event.key
          const language = translationLanguages[Number(digit) - 1]
          if (language) {
            event.preventDefault()
            if (!event.repeat) translate(language)
          }
        }
      }}
    >
      <strong title={item.section === 'files' ? path : undefined}>
        {submenu === 'translate'
          ? t(translateLabel)
          : tag ||
            (item.section === 'files' || kind === 'references' ? path : title(path)) ||
            label(item.section ?? '')}
      </strong>
      {submenu && kind === 'menu' && (
        <button data-back onClick={back}>
          ← {t(submenu === 'translate' ? 'Back to AI actions' : 'Back to note actions')}
        </button>
      )}
      {submenu === 'translate' ? (
        translationLanguages.map((language, index) => (
          <button
            key={language}
            role="menuitem"
            disabled={!!assistantAction}
            onClick={() => translate(language)}
          >
            {t(language)}
            <kbd>{index + 1}</kbd>
          </button>
        ))
      ) : submenu === 'copy' ? (
        <>
          {[
            ['From library folder', relative],
            ['From system root', absolute],
          ].map(([text, value]) => (
            <button key={text} data-path onClick={() => void copyPath(value)}>
              <span>
                {t(text)}
                <small>{value}</small>
              </span>
            </button>
          ))}
          {fallback && <input readOnly value={fallback} onFocus={(event) => event.target.select()} />}
        </>
      ) : kind === 'references' ? (
        item.paths?.length ? (
          item.paths.map((source) => (
            <button
              key={source}
              onClick={() => {
                dismiss()
                openNote(source)
              }}
            >
              {noteLabel(source, paths())}
            </button>
          ))
        ) : (
          <p>{t('No notes link to this attachment.')}</p>
        )
      ) : kind === 'property' ? (
        <>
          {prefs.properties.map((field) => (
            <button
              key={field}
              onClick={() => {
                dismiss()
                requestAnimationFrame(() =>
                  window.dispatchEvent(new CustomEvent('property', { detail: field })),
                )
              }}
            >
              {field}
              {Object.hasOwn(current(path)!.properties, field) && ' ✓'}
            </button>
          ))}
          <button
            onClick={() => {
              dismiss()
              dialog('settings', { tab: 'Properties' })
            }}
          >
            {t('Manage properties…')}
          </button>
        </>
      ) : (
        actions.map((id) => {
          const nested = id === 'copy' || id === 'ai' || id === 'translate'
          return (
            <button
              role="menuitem"
              key={id}
              data-action={id}
              aria-haspopup={nested ? 'menu' : undefined}
              disabled={
                (id === 'clear' && !prefs.recent.length) ||
                (id === 'clearAttachments' && !attachmentUsage().unused.length) ||
                ((id === 'ai' || submenu === 'ai') && !!assistantAction)
              }
              onClick={(event) => {
                if (nested) {
                  pointerMenu.current = event.detail > 0
                  return setSubmenu(id)
                }
                dismiss()
                void run(id, item)
              }}
            >
              {names[id] ? t(names[id]) : label(id)}
              {id === 'renameAttachment' && shortcut('rename') && <kbd>{shortcut('rename')}</kbd>}
              {shortcut(id) && <kbd>{shortcut(id)}</kbd>}
              {nested && <ChevronRight />}
            </button>
          )
        })
      )}
    </div>
  )
}
function eligibleRoots(tag: string) {
  return state().notes.filter(
    (note) => !parent(note.path) && note.manual.some((value) => key(value) === key(tag)),
  )
}
async function createFolder(directory: string, value: string) {
  const child = value.trim()
  const path = join(directory, child)
  if (!child || child.includes('/') || child.startsWith('.') || !validPath(path) || !validTag(path))
    throw Error(t('Invalid name'))
  if (tree().has(key(path))) throw Error(t('Already exists'))
  await perform(async () => {
    await change(path, { kind: 'createFolder' })
  })
  select('#' + path)
}

function destination(tag: string) {
  let directory = ''
  let prefix = ''
  for (const part of tag.split('/')) {
    prefix = join(prefix, part)
    const folders = tree().get(key(prefix))?.folders ?? []
    if (folders.length > 1) return ''
    directory = folders[0] ?? join(directory, part)
  }
  return directory
}
async function convert(tag: string, directory: string, move: boolean, eligible: string[]) {
  if (!validPath(directory)) throw Error(t('Invalid path'))
  await perform(async () => {
    const snapshot = await invoke<Snapshot>('scan', { root: state().root, activate: false })
    if (move) {
      const latest = Object.entries(snapshot.notes)
        .filter(
          ([path, file]) =>
            !parent(path) && parseNote(path, file.text).manual.some((value) => key(value) === key(tag)),
        )
        .map(([path]) => path)
      if (
        eligible.length !== latest.length ||
        eligible.some(
          (path) => !latest.includes(path) || snapshot.notes[path].text !== current(path)?.text,
        )
      )
        throw Error(t('File changed on disk'))
      for (const path of eligible) ensureSaved(path)
    }
    await change(directory, { kind: 'directory' })
    if (move)
      for (const path of eligible) {
        const target = join(directory, path)
        await relocate(new Map([[path, target]]), () =>
          change(path, { kind: 'move', before: current(path)!.text, destination: target }),
        )
      }
  })
}
function tagChanges(renames: PathRename[]) {
  return state()
    .notes.map((note) => ({
      path: note.path,
      before: note.text,
      after: renameTags(note, renames),
    }))
    .filter(({ before, after }) => before !== after)
}

async function saveTagChanges(changes: ReturnType<typeof tagChanges>) {
  const result = await batch(changes)
  if (result.skipped.length) throw Error(t('Skipped') + ' ' + result.skipped.join(', '))
}
function folderRevisions(directory: string) {
  const { folders } = state().snapshot
  const revisions = new Map<string, string>()
  for (let path = directory; path; path = parent(path)) {
    if (folders[path]) revisions.set(path, folders[path].revision)
  }
  return revisions
}

type FolderCheck = { source: string; destination: string; visible: string }
type MergePreview =
  | { kind: 'folder'; check: FolderCheck }
  | { kind: 'tag'; destination: string; changes: ReturnType<typeof tagChanges> }

async function previewFolderMerge(
  root: string,
  from: string,
  to: string,
  visible: string,
): Promise<FolderCheck> {
  const inventory = (path: string) => invoke<Inventory>('deletion_inventory', { root, path })
  const [source, destination] = await Promise.all([inventory(from), inventory(to)])
  return { source: source.revision, destination: destination.revision, visible }
}

function prepareWikilinkUpdate({ source, link, offset }: NonNullable<Dialog['wikilink']>, path: string) {
  if (/[#\]]/.test(title(path))) throw Error(t('Invalid name'))
  const text = retargetWikilink(source, link, offset, path, files())
  if (text === undefined || current(source.path)?.text !== source.text)
    throw Error(t('File changed on disk'))
  if (text === source.text) return
  ensureSaved(source.path)
  return { path: source.path, text }
}

function ReviewPaths({ paths }: { paths: string[] }) {
  return (
    <ul className="reviewPaths">
      {paths.map((path) => (
        <li key={path}>{path}</li>
      ))}
    </ul>
  )
}

function Action({ item, heading }: { item: Dialog; heading: string }) {
  const { kind, path = '', tag = '', directory = '', wikilink } = item
  const { snapshot, prefs, root, section, notes, dialogs, paused } = useDesk()
  const referringNotes = useMemo(() => {
    if (kind !== 'delete' && kind !== 'deleteFolder') return []
    const sources = directory
      ? folderReferences(directory, notes, files())
      : references(path, notes, files())
    return sources.map((note) => note.path)
  }, [kind, directory, path, notes, snapshot.attachments])
  const [value, setValue] = useState(() => {
    if (wikilink) return title(wikilink.link.path)
    if (kind === 'rename') return title(path)
    if (kind === 'branch') return directory || tag
    return ''
  })
  const [folder, setFolder] = useState(
    kind === 'move'
      ? (item.paths?.[0] ?? (parent(path) ? '' : (Object.keys(snapshot.folders)[0] ?? '')))
      : kind === 'add' && item.directory === undefined
        ? '?'
        : directory,
  )
  const [tags, setTags] = useState(kind === 'add' && tag ? [tag] : ([] as string[]))
  const [input, setInput] = useState(''),
    [adding, setAdding] = useState(false)
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [move, setMove] = useState(false)
  const [merge, setMerge] = useState<MergePreview>()
  const cancel = useRef<HTMLButtonElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (kind !== 'branch' || busy) return
    if (merge) cancel.current?.focus()
    else nameField.current?.focus()
  }, [kind, merge, busy])
  const [revisions, setRevisions] = useState(() => folderRevisions(directory))
  const [inventory, setInventory] = useState<Inventory | undefined>(
    kind === 'deleteFolder' ? undefined : snapshot.folders[directory],
  )
  useEffect(() => {
    if (kind !== 'deleteFolder' || inventory) return
    let cancelled = false
    invoke<Inventory>('deletion_inventory', { root, path: directory })
      .then((result) => {
        if (!cancelled) setInventory(result)
      })
      .catch((error) => {
        if (!cancelled) setError(errorText(error))
      })
    return () => {
      cancelled = true
    }
  }, [kind, inventory, root, directory])
  const [eligible] = useState(() => eligibleRoots(tag).map((note) => note.path))
  const [initial] = useState(current(path)?.text)
  const [revision, setRevision] = useState(snapshot.notes[path]?.text)
  const conflict = paused[path] === 'conflict'
  useEffect(() => {
    if (kind === 'conflict' && !conflict && !busy && dialogs.at(-1) === item) dismiss()
  }, [kind, conflict, busy, dialogs, item])
  const danger = ['clearChat', 'deleteFolder', 'delete', 'conflict', 'convert'].includes(kind)
  const mergeTitle = directory ? 'Merge folders?' : 'Merge tags?'
  const formTitle = merge ? t(mergeTitle) : kind === 'clearChat' ? t('Clear chat?') : heading
  const submitText: Record<string, string> = {
    clearChat: 'Clear chat',
    add: 'Create note',
    addFolder: 'Create',
    move: 'Move',
    rename: 'Rename',
    branch: merge ? (directory ? 'Merge folders' : 'Merge tags') : 'Rename',
    delete: 'Move to trash',
    deleteFolder: 'Move to trash',
  }
  const target = destination(tag)
  const directories =
    item.paths ??
    ['', ...Object.keys(snapshot.folders)].filter((value) => kind !== 'move' || value !== parent(path))
  const branchPath = directory || tag
  const next = merge?.kind === 'tag' ? merge.destination : directory ? value : clean(value)
  const renames = kind === 'branch' ? branchRenames(branchPath, next) : []
  const affected = renames.at(-1)?.from ?? branchPath
  const destinationBranch = renames.at(-1)?.to ?? next
  const count = useMemo(() => {
    if (kind !== 'branch') return 0
    if (directory) return tree().get(key(affected))?.notes.length ?? 0
    if (merge?.kind === 'tag') return merge.changes.length
    return notes.filter((note) => note.manual.some((value) => under(value, affected))).length
  }, [kind, directory, affected, merge, notes, snapshot.folders])
  async function apply() {
    if (kind === 'clearChat') return clearChat()
    if (kind === 'addFolder') return createFolder(directory, value)
    if (kind === 'add') {
      if (!value.trim() || value.includes('/') || !validPath(value.trim() + '.md') || folder === '?')
        throw Error(t('Invalid name'))
      const pending = canonicalTag(tree(), input)
      const prefixOnly =
        pending.endsWith('/') &&
        (tree().has(key(pending.slice(0, -1))) || tags.some((tag) => key(tag + '/') === key(pending)))
      const final = distinct(prefixOnly ? tags : [...tags, pending]).filter(
        (value) => key(value) !== key(folder),
      )
      if (final.some((tag) => !validTag(tag))) throw Error(t('Invalid tag'))
      const path = join(folder, value.trim() + '.md')
      await perform(async () => {
        const update = wikilink && prepareWikilinkUpdate(wikilink, path)
        await change(path, {
          kind: 'create',
          text: final.length ? metadata('', 'tags', final) : '',
          parents: false,
        })
        if (update) edit(update.path, update.text)
      })
      const branch = folder || (tag && final.includes(tag) ? tag : '')
      openNote(path, branch ? '#' + branch : 'all')
      requestAnimationFrame(() => focus('.cm-content'))
    }
    if (kind === 'move') {
      if (folder === parent(path)) throw Error(t('Missing destination'))
      await moveNote(path, join(folder, name(path)))
    }
    if (kind === 'rename') await renameNote(path, value)
    if (kind === 'delete')
      await perform(async () => {
        ensureSaved(path)
        await change(path, { kind: 'delete', before: initial })
      })
    if (inventory && (kind === 'deleteFolder' || (kind === 'convert' && directory)))
      await perform(async () => {
        for (const path of Object.keys(state().drafts))
          if (path.startsWith(directory + '/')) ensureSaved(path)
        await change(
          directory,
          kind === 'convert'
            ? { kind: 'removeEmpty' }
            : { kind: 'deleteDirectory', revision: inventory.revision },
        )
      })
    if (kind === 'convert' && !directory) await convert(tag, target, move, eligible)
    if (kind === 'branch') {
      if (
        (directory && !validPath(next)) ||
        !validTag(next) ||
        next === branchPath ||
        key(next).startsWith(key(branchPath) + '/')
      )
        throw Error(t('Invalid path'))
      if (directory) {
        const sourceRevision = revisions.get(affected)
        if (!sourceRevision || name(next).startsWith('.')) throw Error(t('Invalid path'))
        if (key(affected).startsWith(key(destinationBranch) + '/')) throw Error(t('Invalid path'))
        for (const { from, to } of renames) {
          const target = from === affected ? to : join(parent(from), name(to))
          if (key(target) === key(from) || !tree().has(key(target))) continue
          if (from !== affected || !Object.hasOwn(snapshot.folders, target))
            throw Error(t('Already exists'))
          if (!merge) {
            const check = await previewFolderMerge(root, from, target, snapshot.folders[target].revision)
            setMerge({ kind: 'folder', check })
            return 'confirm' as const
          }
        }
        const mapping = new Map<string, string>()
        for (const path of paths()) {
          const destination = renamedPath(path, renames)
          if (path !== destination) mapping.set(path, destination)
        }
        await perform(() =>
          relocate(
            mapping,
            () =>
              change(directory, {
                kind: 'moveDirectory',
                revision: sourceRevision,
                merge: merge?.kind === 'folder' ? merge.check : undefined,
                destination: next,
              }),
            renames,
          ),
        )
      } else if (merge?.kind === 'tag') {
        await saveTagChanges(merge.changes)
      } else {
        const destination = tagMergeDestination(tree(), tag, next)
        if (destination) {
          setMerge({
            kind: 'tag',
            destination,
            changes: tagChanges(branchRenames(tag, destination)),
          })
          return 'confirm' as const
        }
        await saveTagChanges(tagChanges(renames))
      }
      if (section.startsWith('#')) {
        const renamed = renamedTag(section, renames)
        if (renamed !== section) {
          const branch = tree().get(key(renamed))
          select(branch ? '#' + branch.path : renamed, state().active)
        }
      }
    }
  }
  async function submit(operation: () => Promise<void | 'confirm'>) {
    if (busy || (kind === 'deleteFolder' && !inventory)) return
    setBusy(true)
    try {
      if ((await operation()) === 'confirm') {
        setError('')
        setBusy(false)
        return
      }
      dismiss()
      if (kind === 'clearChat') focus('.composer textarea')
      if (kind === 'addFolder') focus('nav [data-tag].on')
    } catch (error) {
      setError(errorText(error))
      setRevision(state().snapshot.notes[path]?.text)
      setMerge(undefined)
      setRevisions(folderRevisions(directory))
      setInventory(kind === 'deleteFolder' ? undefined : state().snapshot.folders[directory])
      setBusy(false)
    }
  }
  return (
    <form
      id="noteForm"
      onSubmit={(event) => {
        event.preventDefault()
        if (kind !== 'conflict') void submit(apply)
      }}
    >
      <Heading text={formTitle} />
      {!merge && ['add', 'addFolder', 'branch', 'rename'].includes(kind) && (
        <label>
          {t(kind === 'addFolder' || kind === 'branch' ? 'Name' : 'Title')}
          <input
            ref={nameField}
            data-initial
            required
            readOnly={busy}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onFocus={(event) => event.target.setSelectionRange(value.lastIndexOf('/') + 1, value.length)}
          />
        </label>
      )}
      {kind === 'addFolder' && <p>{join(directory, value.trim()) || t('Library root')}</p>}
      {kind === 'move' && <p>{path}</p>}
      {['add', 'move'].includes(kind) && (
        <label>
          {t('Folder')}
          <Dropdown
            aria-label={t('Folder')}
            data-initial={kind === 'move' ? 'yes' : undefined}
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          >
            {folder === '?' && (
              <option disabled value="?">
                —
              </option>
            )}
            {directories.map((path) => (
              <option value={path} key={path}>
                {path || t('Library root')}
              </option>
            ))}
          </Dropdown>
        </label>
      )}
      {kind === 'add' && (
        <>
          <label>{t('Tags')}</label>
          <div className="tagItems">
            {tags.map((tag) => (
              <button
                className="tagChip"
                type="button"
                key={tag}
                onClick={() => setTags(tags.filter((item) => item !== tag))}
              >
                {tag}
                <X />
              </button>
            ))}
            {adding ? (
              <TagInput
                value={input}
                setValue={setInput}
                existing={tags}
                folder={folder === '?' ? '' : folder}
                commit={(tag) => setTags([...tags, tag])}
                cancel={() => setAdding(false)}
              />
            ) : (
              <input aria-label={t('Tags')} value={input} readOnly onFocus={() => setAdding(true)} />
            )}
          </div>
        </>
      )}
      {kind === 'branch' && (
        <p>
          {renames
            .filter(({ from }) => from !== branchPath)
            .reverse()
            .map(({ from, to }) => (
              <span key={from}>
                {from} → {to}
                <br />
              </span>
            ))}
          {branchPath} → {next} · {countLabel(count, 'note', 'notes')}
        </p>
      )}
      {merge?.kind === 'tag' && (
        <p>
          {t(
            'Merge matching tags and their child tags? Each note will keep one copy of each matching tag.',
          )}
        </p>
      )}
      {merge?.kind === 'folder' && (
        <p>
          {t(
            'Move all contents, including hidden items, into the existing folder? Matching subfolders will be combined. If a file would be overwritten, the merge will stop.',
          )}
        </p>
      )}
      {kind === 'convert' &&
        (directory ? (
          <p>
            {directory} ·{' '}
            {t(
              tree().get(key(tag))?.notes.length
                ? 'The tag will remain.'
                : 'No notes use this tag, so it will disappear.',
            )}
          </p>
        ) : (
          <>
            <p>
              {target} → #{tag}
            </p>
            <label>
              <input
                type="checkbox"
                checked={move}
                disabled={!eligible.length}
                onChange={(event) => setMove(event.target.checked)}
              />
              {t('Move matching notes from the library root')} ({eligible.length})
            </label>
            <p>{t('Notes in subfolders stay where they are.')}</p>
          </>
        ))}
      {kind === 'clearChat' && (
        <p>
          {t(
            'This deletes only the {provider} chat for this library on this device and stops any pending reply.',
          ).replace('{provider}', activeProvider(state()))}
        </p>
      )}
      {kind === 'deleteFolder' && inventory && (
        <p>
          {directory} · {countLabel(inventory.notes, 'note', 'notes')} ·{' '}
          {countLabel(inventory.folders, 'folder', 'folders')} ·{' '}
          {countLabel(inventory.others, 'other file', 'other files')}
        </p>
      )}
      {['delete', 'deleteFolder'].includes(kind) && (
        <p id="deletionDescription">
          {name(root)} / {directory || path}
          <br />
          {(directory ? prefs.home.startsWith(directory + '/') : prefs.home === path) && (
            <strong>{t('Home note')} · </strong>
          )}
          {t(
            directory
              ? 'Move this folder and all its contents to the trash?'
              : 'Move this note to the trash?',
          )}{' '}
          {t('The deletion may sync to other devices.')}
          {referringNotes.length > 0 && (
            <>
              <br />
              {t(
                directory
                  ? 'Deleting this folder will break links in these notes.'
                  : 'Deleting this note will break links in these notes.',
              )}
            </>
          )}
        </p>
      )}
      {referringNotes.length > 0 && <ReviewPaths paths={referringNotes} />}
      {kind === 'conflict' && conflict && (
        <>
          <p>
            {path} · {t('Autosave paused')}
          </p>
          <p>
            {t(
              state().drafts[path]?.review
                ? 'Choose between your unsaved draft and the restored note on disk.'
                : 'The file changed outside Notolith. Keeping your draft may sync to colleagues.',
            )}
          </p>
          {revision !== undefined &&
            ['Use version on disk', 'Keep my version'].map((text, index) => (
              <button
                type="button"
                key={text}
                disabled={busy}
                onClick={() => submit(() => resolveConflict(path, revision, !!index))}
              >
                {t(text)}
              </button>
            ))}
        </>
      )}
      <div role="alert">{error}</div>
      <div className="buttons" onMouseDown={adding ? (event) => event.preventDefault() : undefined}>
        <button
          ref={cancel}
          data-initial={danger ? 'yes' : undefined}
          type="button"
          disabled={busy}
          onClick={() => (merge ? setMerge(undefined) : dismiss())}
        >
          {t('Cancel')}
        </button>
        {kind !== 'conflict' && (
          <button className="ask" disabled={busy || (kind === 'deleteFolder' && !inventory)}>
            {kind === 'convert' ? heading : t(submitText[kind])}
          </button>
        )}
      </div>
    </form>
  )
}
function AttachmentAction({ item }: { item: Dialog }) {
  const { kind, path = '', paths = [], revision } = item
  const rename = kind === 'renameAttachment'
  const [value, setValue] = useState(name(path))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stale = useDesk((desk) => desk.snapshot.revision !== revision)
  async function submit() {
    if (busy || stale) return
    setBusy(true)
    try {
      if (rename) await renameAttachment(path, value, revision!)
      else await trashAttachments(path ? [path] : paths, revision!)
      if (state().dialogs.at(-1) === item) dismiss()
    } catch (error) {
      if (!state().dialogs.includes(item)) return notice(error)
      setError(errorText(error))
      setBusy(false)
    }
  }
  return (
    <form
      id="attachmentAction"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <Heading text={t(attachmentActions[kind])} />
      {rename ? (
        <>
          <label>
            {t('Name')}
            <input
              data-initial
              required
              readOnly={busy}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onFocus={(event) => {
                const extension = value.lastIndexOf('.')
                event.target.setSelectionRange(0, extension > 0 ? extension : value.length)
              }}
            />
          </label>
          <p id="attachmentDescription">{t('Links to this attachment will be updated in all notes.')}</p>
        </>
      ) : (
        <>
          {path ? (
            <p id="attachmentDescription">
              <strong>{path}</strong>
              <br />
              {t('Deleting this attachment will break links in these notes.')}
            </p>
          ) : (
            <p id="attachmentDescription">
              {t('Move all unreferenced attachments in this library to the trash?')}
            </p>
          )}
          <ReviewPaths paths={paths} />
        </>
      )}
      <div role="alert">
        {error || (stale && !busy && t('Library changed. Review the attachments again.'))}
      </div>
      <div className="buttons">
        <button
          type="button"
          data-initial={rename ? undefined : 'yes'}
          disabled={busy}
          onClick={dismiss}
        >
          {t('Cancel')}
        </button>
        <button type="submit" className={rename ? 'ask' : 'ask danger'} disabled={busy || stale}>
          {t(rename ? 'Rename' : 'Move to trash')}
        </button>
      </div>
    </form>
  )
}
function UnsavedNotes({ item }: { item: Dialog }) {
  const { dialogs, drafts, paused } = useDesk()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const closing = item.leaving === 'close'
  const paths = Object.keys(item.leaving ? drafts : paused)
  useEffect(() => {
    if (!paths.length && dialogs.at(-1) === item) dismiss()
  }, [paths.length, dialogs, item])

  async function attempt(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Heading text={t('Unsaved notes')} />
      <p id="saveWarning">
        {t('Notolith could not save these notes. Check file access and try again.')}
      </p>
      <ul>
        {paths.map((path, index) => {
          const conflict = paused[path] === 'conflict'
          const reason = conflict ? 'File changed on disk' : paused[path]
          return (
            <li key={path}>
              <div className="copyable">
                <strong id={'unsaved-' + index}>{path}</strong>
                {reason && <small>{t(reason.replace(path + ': ', ''))}</small>}
              </div>
              <button
                disabled={busy}
                aria-describedby={'unsaved-' + index}
                onClick={() =>
                  conflict ? dialog('conflict', { path }) : void attempt(() => retrySave(path))
                }
              >
                {t(conflict ? 'Resolve' : 'Retry')}
              </button>
            </li>
          )
        })}
      </ul>
      {closing && (
        <p>
          {t('If you keep drafts on this device, Notolith will try again when you reopen this library.')}
        </p>
      )}
      <div role="alert">{error}</div>
      <div className="buttons">
        {closing && (
          <button disabled={busy} onClick={() => void attempt(() => closeWindow(true))}>
            {t('Close and keep drafts')}
          </button>
        )}
        <button className="ask" data-initial disabled={busy} onClick={dismiss}>
          {t('Keep editing')}
        </button>
      </div>
    </>
  )
}
function anchorPropertyMenu(dialog: HTMLDialogElement) {
  const menu = dialog.querySelector<HTMLElement>('#actions')!
  function position() {
    const button = document.querySelector<HTMLElement>('.addField')
    if (!button) return
    button.scrollIntoView({ block: 'nearest' })
    positionDropdown(button, menu, innerHeight, { align: 'right' })
  }
  position()
  window.addEventListener('resize', position)
  return () => window.removeEventListener('resize', position)
}

function anchorSearch(dialog: HTMLDialogElement) {
  const results = dialog.querySelector<HTMLElement>('#results')!
  function position() {
    dialog.style.top = ''
    dialog.style.bottom = ''
    results.style.height = getComputedStyle(results).maxHeight
    const top = dialog.getBoundingClientRect().top
    results.style.height = ''
    dialog.style.top = top + 'px'
    dialog.style.bottom = 'auto'
  }
  position()
  window.addEventListener('resize', position)
  return () => window.removeEventListener('resize', position)
}

const pdfFields: [keyof PdfOptions, string][] = [
  ['title', 'Show note title'],
  ['folderAndTags', 'Show folder and tags'],
  ['tableOfContents', 'Show table of contents'],
  ['properties', 'Show properties'],
  ['pageNumbers', 'Show page numbers'],
]

function PdfExport({ request, cancel }: { request: PdfRequest; cancel: () => void }) {
  const options = useDesk().general.pdf
  const [busy, setBusy] = useState(false)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const hasHeadings = useMemo(() => headings(request.note.body).length > 0, [request.note])
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        cancelButton.current?.focus()
        void exportPdf(request, { ...options, tableOfContents: hasHeadings && options.tableOfContents })
      }}
    >
      <h2 data-tauri-drag-region="deep">{t('Export to PDF')}</h2>
      {pdfFields.map(([key, label]) => {
        const unavailable = key === 'tableOfContents' && !hasHeadings
        return (
          <label key={key}>
            <input
              type="checkbox"
              checked={!unavailable && options[key]}
              disabled={busy || unavailable}
              onChange={(event) => general({ pdf: { ...options, [key]: event.target.checked } })}
            />
            {t(label)}
          </label>
        )
      })}
      <div className="buttons">
        {busy && (
          <span role="status" aria-label={t('Exporting PDF…')}>
            <LoaderCircle className="spinner" aria-hidden="true" />
          </span>
        )}
        <button ref={cancelButton} type="button" onClick={cancel}>
          {t('Cancel')}
        </button>
        <button className="ask" data-initial disabled={busy}>
          {t('Export to PDF')}
        </button>
      </div>
    </form>
  )
}

function applyTranslation(item: Dialog, answer: string) {
  if (state().dialogs.at(-1) !== item) throw Error('Cancelled')
  const translation = item.translation!
  const { path, body } = translation.note
  const change = translationEdit(translation, answer)
  const { active, files, wide, clip, closed } = state()
  if (active !== path || files || (!wide && clip === 'chat') || (narrow.matches && !closed)) {
    const section = item.origin?.closest('nav') ? sidebarSection() : undefined
    flushSync(() => openNote(path, section))
  }
  const editor = noteEditor(path)
  if (!editor || editor.state.doc.toString() !== body.replaceAll('\r\n', '\n'))
    throw Error(translationChanged)
  if (change) editor.dispatch(change)
  dismiss()
  focus('.noteBody .cm-content')
}

function NoteAction({ item }: { item: Dialog }) {
  const { translation } = item
  const [{ note, root, provider, model }] = useState(() => {
    const provider = activeProvider(state())
    return {
      note: translation?.note ?? current(item.path)!,
      root: state().root,
      provider,
      model: selectedModel(provider),
    }
  })
  const { path } = note
  const [corrections, setCorrections] = useState<Correction[]>()
  const [applied, setApplied] = useState(new Set<Correction>())
  const [expected, setExpected] = useState(note.text)
  const [error, setError] = useState('')

  function changed(desk: ReturnType<typeof state>) {
    return (
      desk.root !== root ||
      desk.notes.find((item) => item.path === path)?.text !== expected ||
      desk.paused[path] === 'conflict'
    )
  }
  const stale = useDesk(changed)
  useEffect(() => {
    if (stale)
      return setError(translation ? translationChanged : 'The note changed. Run proofreading again.')
    if (error) return
    if (note.invalid) return setError('Invalid YAML')
    const body = translation ? translationSource(translation) : note.body
    if (!body.trim()) return translation ? setError('No text to translate.') : setCorrections([])
    const controller = new AbortController()
    const { signal } = controller
    void noteAction(body, signal, translation?.language)
      .then((answer) => {
        if (signal.aborted || changed(state())) return
        if (!translation) return setCorrections(parseCorrections(answer, body))
        applyTranslation(item, answer)
      })
      .catch((reason) => {
        if (!signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
      })
    return () => controller.abort()
  }, [item, note, stale, error, translation])

  function apply(single?: Correction) {
    if (!corrections || changed(state())) return
    const selected = single
      ? corrections.filter((item) => item === single || applied.has(item))
      : corrections
    const text = note.prefix + correctedBody(note.body, selected)
    edit(path, text)
    if (selected.length === corrections.length) return dismiss()
    setExpected(text)
    setApplied(new Set(selected))
  }

  return (
    <>
      <Heading text={label(item.kind)} />
      <small>{[path, provider, model].filter(Boolean).join(' · ')}</small>
      {error ? (
        <p role="alert">{t(error)}</p>
      ) : !corrections ? (
        <p role="status">
          <LoaderCircle className="spinner" />
          {translation
            ? t('Translating to {language}…').replace('{language}', t(translation.language))
            : t('Proofreading…')}
        </p>
      ) : !corrections.length ? (
        <p role="status">{t('No corrections suggested.')}</p>
      ) : (
        <div className="corrections copyable">
          <table>
            <thead>
              <tr>
                <th>{t('Original')}</th>
                <th>{t('Correction')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {corrections.map((item) => (
                <tr key={item.start}>
                  <td>{item.from}</td>
                  <td>{item.to || <em>{t('Delete')}</em>}</td>
                  <td>
                    <button disabled={applied.has(item)} onClick={() => apply(item)}>
                      {t(applied.has(item) ? 'Applied' : 'Apply')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="buttons">
        <button data-initial onClick={dismiss}>
          {t('Cancel')}
        </button>
        {!error && !!corrections?.length && (
          <button className="ask" onClick={() => apply()}>
            {t('Apply all')}
          </button>
        )}
      </div>
    </>
  )
}

function NoteSwitcher({ item }: { item: Dialog }) {
  const paths = item.paths!
  const { active, files } = state()
  const [index, setIndex] = useState(!files && paths[0] === active && paths.length > 1 ? 1 : 0)
  const selected = useRef<HTMLButtonElement>(null)

  function choose(path?: string) {
    dismiss()
    if (!path || (!files && path === active)) return
    openNote(path)
    focus('.noteTitle')
  }

  const release = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === item.releaseKey) choose(paths[index])
  })
  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest' })
  }, [index])
  useLayoutEffect(() => {
    window.addEventListener('keyup', release)
    window.addEventListener('blur', dismiss)
    return () => {
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', dismiss)
    }
  }, [])

  return (
    <>
      <h2>
        <Clock />
        {label('recent')}
        <kbd>{shortcut(item.kind)}</kbd>
      </h2>
      <div
        role="listbox"
        aria-label={label('recent')}
        aria-activedescendant={paths.length ? 'recent-' + index : undefined}
        tabIndex={0}
        data-initial
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            return dismiss()
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            return choose(paths[index])
          }
          const cycle = chord(event.nativeEvent) === binding(item.kind)
          if (!cycle && !['Tab', 'ArrowDown', 'ArrowUp'].includes(event.key)) return
          event.preventDefault()
          const step = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1
          if (paths.length) setIndex((index) => (index + step + paths.length) % paths.length)
        }}
      >
        {!paths.length && <div className="treeEmpty">{t('No recent notes')}</div>}
        {paths.map((path, position) => (
          <button
            key={path}
            id={'recent-' + position}
            ref={position === index ? selected : undefined}
            role="option"
            aria-selected={position === index}
            tabIndex={-1}
            title={path}
            onClick={() => choose(path)}
          >
            <FileText />
            <span>{title(path)}</span>
            {parent(path) && <span className="count">{parent(path)}</span>}
          </button>
        ))}
      </div>
    </>
  )
}

function Modal({ item }: { item: Dialog }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { kind } = item
  function cancel() {
    item.pdf?.controller.abort()
    dismiss()
  }
  const menu = ['menu', 'copy', 'languages', 'property', 'references'].includes(kind)
  const attachmentAction = Object.hasOwn(attachmentActions, kind)
  const descriptions: Record<string, string> = {
    delete: 'deletionDescription',
    deleteFolder: 'deletionDescription',
    unsaved: 'saveWarning',
  }
  const titles: Record<string, string> = {
    ...attachmentActions,
    addFolder: 'Add folder',
    branch: item.directory ? 'Rename folder…' : 'Rename tag…',
    rename: 'Rename note…',
    choose: 'Choose a folder',
    clearChat: 'Clear chat',
    conflict: 'Note changed on disk',
    convert: item.directory ? 'Convert to virtual tag' : 'Convert to folder',
    deleteFolder: 'Delete folder',
    export: 'Export to PDF',
    languages: 'AI translation',
    references: 'Backlinks',
    unsaved: 'Unsaved notes',
    viewer: 'Attachment viewer',
  }
  const heading = (titles[kind] ? t(titles[kind]) : label(kind)).replace(/(?:…|\.{3})$/, '')
  const ids: Record<string, string> = {
    add: 'addNote',
    cycleNotes: 'noteSwitcher',
    export: 'pdfExport',
    proofread: 'proofreading',
    translate: 'translation',
    settings: 'preferences',
    viewer: 'fileViewer',
    replace: 'replaceDesk',
    help: 'shortcutHelp',
    unsaved: 'unsavedNotes',
  }
  useLayoutEffect(() => {
    const element = ref.current!
    element.showModal()
    const stopPositioning =
      kind === 'search'
        ? anchorSearch(element)
        : kind === 'property'
          ? anchorPropertyMenu(element)
          : undefined
    const initial = menu
      ? item.openedByPointer
        ? '#actions'
        : 'button:not(:disabled)'
      : '[data-initial]'
    element.querySelector<HTMLElement>(initial)?.focus()
    return () => {
      stopPositioning?.()
      element.close()
    }
  }, [])
  return (
    <dialog
      data-tauri-drag-region={menu ? undefined : true}
      aria-label={heading}
      role={kind === 'unsaved' ? 'alertdialog' : undefined}
      aria-describedby={attachmentAction ? 'attachmentDescription' : descriptions[kind]}
      className={menu ? 'popup' : ''}
      id={ids[kind]}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        cancel()
      }}
      onClick={(event) => {
        if (menu && event.target === event.currentTarget) dismiss()
      }}
    >
      {menu ? (
        <Menu item={item} />
      ) : attachmentAction ? (
        <AttachmentAction item={item} />
      ) : kind === 'cycleNotes' ? (
        <NoteSwitcher item={item} />
      ) : kind === 'export' ? (
        <PdfExport request={item.pdf!} cancel={cancel} />
      ) : kind === 'proofread' || kind === 'translate' ? (
        <NoteAction item={item} />
      ) : kind === 'unsaved' ? (
        <UnsavedNotes item={item} />
      ) : kind === 'settings' ? (
        <Settings initial={item.tab} />
      ) : kind === 'help' ? (
        <Help />
      ) : kind === 'search' ? (
        <Search />
      ) : kind === 'replace' ? (
        <Replace path={item.path!} />
      ) : kind === 'viewer' ? (
        <Viewer item={item} />
      ) : kind === 'libraries' || kind === 'choose' ? (
        <div onKeyDown={(event) => arrow(event)}>
          {(item.paths ?? state().roots).map((path) => (
            <button
              key={path}
              className="result"
              data-initial={state().root === path ? 'yes' : undefined}
              onClick={() => {
                dismiss()
                if (kind === 'libraries') void switchLibrary(path)
                else void run(item.tab!, { tag: item.tag, directory: path })
              }}
            >
              {kind === 'libraries' ? name(path) : path}
            </button>
          ))}
        </div>
      ) : (
        <Action item={item} heading={heading} />
      )}
    </dialog>
  )
}
export function Dialogs() {
  return useDesk().dialogs.map((item, index) => <Modal key={index + item.kind} item={item} />)
}
