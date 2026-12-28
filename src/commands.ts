import { getCurrentWindow } from '@tauri-apps/api/window'
import { invoke } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import {
  activeProvider,
  change,
  current,
  dialog,
  dismiss,
  edit,
  general,
  keepVisible,
  mac,
  bookmark,
  membership,
  narrow,
  native,
  notice,
  openNote,
  patch,
  perform,
  preference,
  relocate,
  reviewAttachments,
  select,
  sidebarSection,
  state,
  switchLibrary,
  t,
  trashAttachments,
  tree,
  turn,
  type Dialog,
  type PdfRequest,
} from './store'
import { clean, join, key, metadata, name, parent, title, validPath, webAddress } from './model'
import { isFormattingCommand } from './formatting'
import { pageZoom, type PdfOptions } from './settingsStorage'

export const commands: Record<string, [string, string]> = {
  sidebar: ['Toggle sidebar', 'Ctrl+§'],
  cycleNotes: ['Cycle through recent notes', 'Ctrl+Tab'],
  search: ['Search', 'Ctrl+F'],
  replace: ['Replace', mac ? 'Ctrl+Alt+F' : 'Ctrl+H'],
  fullscreen: ['Toggle fullscreen', 'F11'],
  zoomIn: ['Zoom in', 'Ctrl++'],
  zoomOut: ['Zoom out', 'Ctrl+-'],
  resetZoom: ['Reset zoom', 'Ctrl+0'],
  settings: ['Settings', 'Ctrl+Alt+S'],
  theme: ['Toggle light and dark mode', 'Alt+Shift+L'],
  chat: ['Ask your library', 'Ctrl+K'],
  proofread: ['AI proofreading', 'Alt+Shift+S'],
  translate: ['AI translation', 'Alt+Shift+T'],
  libraries: ['Switch library', 'Ctrl+O'],
  cycle: ['Next library', 'Ctrl+Shift+O'],
  bookmarks: ['Bookmarks', 'Alt+1'],
  recent: ['Recent notes', 'Alt+2'],
  all: ['All notes', 'Alt+3'],
  files: ['Attachments', 'Alt+4'],
  menu: ['Open context menu', 'Shift+F10'],
  add: ['Add note', 'Ctrl+N'],
  editor: ['Toggle note editing', 'Ctrl+E'],
  tag: ['Add tag', 'Ctrl+Shift+T'],
  pin: ['Pin as home', 'Ctrl+Shift+H'],
  bookmark: ['Add bookmark', 'Ctrl+Shift+B'],
  property: ['Add property', 'Ctrl+Shift+P'],
  rename: ['Rename…', 'F2'],
  move: ['Move note…', 'Ctrl+Shift+M'],
  export: ['Export to PDF…', 'Ctrl+P'],
  copy: ['Copy file path', 'Alt+Shift+C'],
  show: ['Show in system explorer', 'Alt+Shift+F'],
  delete: ['Delete note…', 'Alt+Shift+D'],
  previous: ['Previous', 'Alt+←'],
  next: ['Next', 'Alt+→'],
  help: ['Keyboard shortcuts', 'F1'],
  bold: ['Bold', 'Ctrl+B'],
  italic: ['Italic', 'Ctrl+I'],
  strikethrough: ['Strikethrough', 'Ctrl+Shift+X'],
  checkboxList: ['Insert checkbox list', 'Ctrl+Shift+L'],
  inlineCode: ['Insert inline code', 'Ctrl+Shift+I'],
  codeBlock: ['Insert code block', 'Ctrl+Shift+C'],
  mode0: ['Everything', 'Alt+1'],
  mode1: ['Filenames', 'Alt+2'],
  mode2: ['Contents', 'Alt+3'],
}
export function shortcutGroup(id: string) {
  if (id.startsWith('mode')) return 'Search'
  if (id === 'editor' || isFormattingCommand(id)) return 'Note editor'
  return 'Reading desk'
}
export const binding = (id: string) => state().general.bindings[id] ?? commands[id]?.[1] ?? ''
const readingArrows: Record<string, string> = { previous: '←', next: '→' }
export function boundCommand(key: string) {
  return Object.keys(commands).find((id) => !id.startsWith('mode') && binding(id) === key)
}
export function shortcut(id: string, includeAlternates = true) {
  if (!commands[id]) return ''
  const keys = binding(id)
  const primary =
    mac && keys !== 'Ctrl+Tab' && keys !== 'Ctrl+§'
      ? keys.replace('Ctrl', 'Cmd').replace('Alt', 'Option')
      : keys
  const arrow = readingArrows[id]
  if (!includeAlternates || !arrow || boundCommand(arrow)) return primary
  return primary + ' / ' + arrow
}
export const label = (id: string) => t(commands[id]?.[0] ?? id)
export const hint = (id: string, text = label(id)) => ({
  title: text + ' (' + shortcut(id) + ')',
  'aria-label': text,
})
export const eligible = () =>
  !!(
    state().accounts[activeProvider(state())] &&
    state().prefs.ai &&
    (state().notes.length ||
      Object.keys(state().snapshot.attachments).length ||
      state().prefs.servers.some((server) => server.enabled))
  )
export const focus = (selector: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus())
export const external = (url: string) => {
  if (webAddress(url)) void openUrl(url).catch(notice)
}
export function selectableButton(action: () => void) {
  return {
    onMouseDown(event: React.MouseEvent) {
      const selection = window.getSelection()
      if (event.button === 0 && !event.shiftKey && selection?.containsNode(event.currentTarget, true))
        selection.removeAllRanges()
    },
    onClick(event: React.MouseEvent) {
      const selection = window.getSelection()
      const selected = selection?.type === 'Range' && selection.containsNode(event.currentTarget, true)
      if (event.detail === 0 || !selected) action()
    },
  }
}
export function target(element: Element | null): Partial<Dialog> {
  const row = element?.closest<HTMLElement>('[data-path],[data-tag],[data-section]')
  if (!row) return {}
  const { path, tag, directory, section, chip } = row.dataset
  return {
    path,
    tag,
    directory,
    section,
    chip: !!chip,
    origin:
      element?.closest<HTMLElement>('button,input,[contenteditable]') ??
      row.querySelector<HTMLElement>('[data-file]') ??
      row,
  }
}
export function context(element: Element, trigger?: Pick<Dialog, 'openedByPointer' | 'position'>) {
  const options = target(element)
  if (!options.path && !options.tag && !options.section) return
  const rect = element.getBoundingClientRect()
  dialog('menu', {
    ...options,
    position: { x: rect.left, y: rect.bottom },
    ...trigger,
  })
}
export function toggleSidebar() {
  if (state().full) void fullscreen()
  patch({ closed: !state().closed })
}
export async function fullscreen() {
  const full = !state().full
  if (native) await getCurrentWindow().setFullscreen(full)
  patch({ full })
  if (full && !state().dialogs.length) focus('#exitFullscreen')
}
export function tagNote(path: string, tag: string, remove = false) {
  const note = current(path)!
  if (!remove && note.tags.some((value) => key(value) === key(tag))) return
  const tags = remove
    ? note.manual.filter((value) => key(value) !== key(tag))
    : [...note.manual, clean(tag)]
  edit(path, metadata(note.text, 'tags', tags))
  keepVisible()
}
export function moveNote(path: string, destination: string) {
  if (path === destination) return Promise.resolve()
  if (!validPath(destination)) return Promise.reject(t('Invalid path'))
  const before = current(path)!.text
  return perform(() =>
    relocate(new Map([[path, destination]]), () => change(path, { kind: 'move', before, destination })),
  )
}
export async function renameNote(path: string, value: string) {
  if (!value.trim() || value.includes('/') || !validPath(value.trim() + '.md'))
    throw Error(t('Invalid name'))
  await moveNote(path, join(parent(path), value.trim() + path.slice(-3)))
}
async function focusSection(section: string) {
  if (state().full) await fullscreen()
  patch({ closed: false })
  select(section)
  focus(`nav [data-section="${section}"]`)
}
function waitForDialogPaint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  )
}
export async function exportPdf(request: PdfRequest, options: PdfOptions) {
  const { note, controller } = request
  const { signal } = controller
  const { prefs } = state()
  let bytes: number[]
  try {
    await waitForDialogPaint()
    signal.throwIfAborted()
    const { preparePdf } = await import('./export')
    bytes = await preparePdf(note, prefs.properties, options, signal)
    signal.throwIfAborted()
  } catch (error) {
    if (!signal.aborted) notice(error)
    return
  } finally {
    if (!signal.aborted) {
      const { dialogs } = state()
      if (dialogs.at(-1)?.pdf === request) dismiss()
      else patch({ dialogs: dialogs.filter((item) => item.pdf !== request) })
    }
  }
  try {
    const saved = await invoke<{ directory: string | null; opened: boolean } | null>('export_pdf', {
      name: title(note.path) + '.pdf',
      bytes,
      directory: state().general.pdfDirectory,
    })
    if (!saved) return
    if (saved.directory && saved.directory !== state().general.pdfDirectory)
      general({ pdfDirectory: saved.directory })
    if (!saved.opened) notice('PDF saved, but the viewer and file manager could not be opened.')
  } catch (error) {
    notice(error)
  }
}
async function attachmentAction(id: string, { path, origin }: Partial<Dialog>) {
  const { revision, references, unused, attachments } = await reviewAttachments()
  if (id === 'clearAttachments') {
    if (unused.length) dialog(id, { paths: unused, origin, revision })
    return
  }
  if (!path || !attachments[path]) throw Error('Missing file')
  if (id === 'rename' || id === 'renameAttachment')
    return dialog('renameAttachment', { path, origin, revision })
  const sources = references.get(path)
  if (!sources) return trashAttachments([path], revision)
  dialog('deleteAttachment', { path, paths: sources.map((note) => note.path), origin, revision })
}
export function run(id: string, options: Partial<Dialog> = {}) {
  const { root, roots, prefs, active, files } = state()
  const path = options.path || (!files ? active : '')
  const tag = options.tag
  if (id === 'previous' || id === 'next') {
    if (!files) turn(id === 'next' ? 1 : -1)
    return
  }
  if (id === 'sidebar') return toggleSidebar()
  if (id === 'zoomIn' || id === 'zoomOut' || id === 'resetZoom') {
    if (files) return
    const { zoom } = state().general
    const step = id === 'zoomIn' ? pageZoom.step : -pageZoom.step
    const next = id === 'resetZoom' ? pageZoom.initial : zoom + step
    const level = Math.max(pageZoom.minimum, Math.min(pageZoom.maximum, next))
    if (level !== zoom) general({ zoom: level })
    return
  }
  if (id === 'fullscreen') return fullscreen()
  if (id === 'settings' || id === 'help') return dialog(id)
  if (id === 'theme') return preference({ mode: prefs.mode === 'dark' ? 'light' : 'dark' })
  if (id === 'cycle')
    return roots.length < 2
      ? notice('No other library available.')
      : switchLibrary(roots[(roots.indexOf(root) + 1) % roots.length])
  if (id === 'libraries') {
    if (!roots.length) return dialog('settings', { tab: 'Libraries' })
    if (state().full) void fullscreen()
    patch({ closed: false })
    return dialog('libraries')
  }
  if (!root) return
  if (id === 'editor') {
    if (!active || files || (!state().wide && state().clip === 'chat')) return
    const editor = document.querySelector<HTMLElement>('.noteBody .cm-content:focus')
    if (editor) return editor.blur()
    if (narrow.matches) patch({ closed: true })
    return focus('.noteBody .cm-content')
  }
  if (id === 'search') return dialog(id)
  if (id === 'chat' && eligible() && !files) return patch({ clip: 'chat' })
  if (['bookmarks', 'recent', 'all'].includes(id)) return focusSection(id)
  if (id === 'files') return patch({ files: true })
  if (
    options.section === 'files' &&
    (id === 'clearAttachments' ||
      (options.path && ['renameAttachment', 'deleteAttachment', 'rename'].includes(id)))
  )
    return attachmentAction(id, options).catch(notice)
  if (id === 'clear') return membership('recent', [])
  if (id === 'forget')
    return membership(
      'recent',
      prefs.recent.filter((value) => value !== path),
    )
  if (id === 'addFolder' && options.section === 'all') return dialog(id)
  if (id === 'add') {
    const section = sidebarSection()
    const selected =
      tag ?? (options.section === 'all' || files ? '' : section.startsWith('#') ? section.slice(1) : '')
    const branch = tree().get(key(selected))
    const folders = branch?.folders ?? []
    return dialog('add', {
      tag: options.path || !folders.length ? (branch?.path ?? selected) : '',
      directory: options.path ? '' : folders.length > 1 ? undefined : (folders[0] ?? ''),
    })
  }
  if (tag) {
    const folders = tree().get(key(tag))?.folders ?? []
    const directory =
      options.directory ?? (!options.chip && folders.length === 1 ? folders[0] : undefined)
    if (id === 'remove') return tagNote(path, tag, true)
    if (id === 'move') return dialog('move', { path })
    if (['addFolder', 'convert', 'deleteFolder', 'rename'].includes(id)) {
      if (!options.chip && !directory && folders.length > 1)
        return dialog('choose', { paths: folders, tag, tab: id })
      if (id === 'addFolder' && (!directory || !folders.includes(directory))) return
      if (id === 'deleteFolder' && !directory) return
      if (id === 'convert' && directory && !emptyFolder(directory)) return
      if (id === 'deleteFolder' && directory && emptyFolder(directory))
        return perform(async () => {
          await change(directory, { kind: 'removeEmpty' })
        })
      return dialog(id === 'rename' ? 'branch' : id, { tag, directory })
    }
  }
  if (!path || !current(path)) return
  if (id === 'proofread' || id === 'translate') {
    const desk = state()
    if (desk.assistantAction) return
    const origin = options.origin ?? (document.activeElement as HTMLElement)
    if (!eligible() || (activeProvider(desk) === 'Ollama' && !desk.general.ollamaModel))
      return dialog('settings', { tab: 'AI integration', origin })
    if (id === 'translate' && !options.translation) return dialog('languages', { path, origin })
    return dialog(id, { path, origin, translation: options.translation })
  }
  if (id === 'pin' || id === 'bookmark') return bookmark(path, id === 'pin')
  if (id === 'clip' && state().wide) return patch({ clip: path })
  if (id === 'property' || id === 'tag') {
    if (files) return
    if (active !== path) openNote(path, options.origin?.closest('nav') ? sidebarSection() : undefined)
    patch({ clip: '' })
    if (id === 'tag')
      return requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.addTag')?.click())
  }
  if (id === 'show') return invoke('show_file', { root, path, open: false })
  if (id === 'export')
    return dialog('export', {
      origin: options.origin ?? (document.activeElement as HTMLElement),
      pdf: { note: current(path)!, controller: new AbortController() },
    })
  if (['delete', 'rename', 'move', 'copy', 'property', 'replace'].includes(id))
    return dialog(id, {
      path,
      openedByPointer: options.openedByPointer,
      origin: options.origin ?? (document.activeElement as HTMLElement),
    })
}
export function emptyFolder(directory: string) {
  const info = state().snapshot.folders[directory]
  return info && !(info.notes + info.others + info.folders)
}
export function chord(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    if (event.key === '+' || event.key === '=') return 'Ctrl++'
    if (event.key === '-' || event.key === '0' || event.key === '§') return 'Ctrl+' + event.key
  }
  const special: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ' ': 'Space' }
  const letter = event.altKey
    ? (event.code.match(/^(?:Key|Digit)([A-Z0-9])$/)?.[1] ?? event.key)
    : event.key
  const key = special[letter] ?? (letter.length === 1 ? letter.toUpperCase() : letter)
  return [
    event.ctrlKey || event.metaKey ? 'Ctrl' : '',
    event.altKey ? 'Alt' : '',
    event.shiftKey ? 'Shift' : '',
    key,
  ]
    .filter(Boolean)
    .join('+')
}
function releaseKey(event: KeyboardEvent) {
  if (event.ctrlKey) return 'Control'
  if (event.metaKey) return 'Meta'
  if (event.altKey) return 'Alt'
  if (event.shiftKey) return 'Shift'
  return event.key
}
export function shortcuts(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return
  const element = event.target as HTMLElement
  const key = chord(event)
  const modal = state().dialogs.at(-1)
  if (modal && (modal.kind !== 'viewer' || key !== binding('fullscreen'))) return
  if (event.key === 'Escape') {
    if (element.matches('input,textarea,[contenteditable]')) {
      element.blur()
      return
    }
    if (state().clip) {
      patch({ clip: '' })
      focus('.noteTitle')
    } else if (state().full) void fullscreen()
    return
  }
  let id = event.key === 'ContextMenu' ? 'menu' : boundCommand(key)
  if (
    !id &&
    !state().files &&
    !element.isContentEditable &&
    !element.closest('input, textarea, select')
  ) {
    id = Object.keys(readingArrows).find((command) => readingArrows[command] === key)
  }
  if (!id || isFormattingCommand(id)) return
  if (
    id === 'editor' &&
    !element.matches('.noteBody .cm-content') &&
    (element.isContentEditable || element.closest('input, textarea, select[aria-expanded="true"]'))
  )
    return
  event.preventDefault()
  if (event.repeat) return
  if (id === 'cycleNotes') {
    if (state().root) dialog(id, { paths: state().prefs.recent, releaseKey: releaseKey(event) })
    return
  }
  if (id === 'menu') context(element)
  else void run(id, target(element))
}
export function drag(event: React.DragEvent, path: string) {
  event.dataTransfer.effectAllowed = 'copyMove'
  event.dataTransfer.setData('application/x-notolith', JSON.stringify([state().root, path]))
}
export function drop(event: React.DragEvent, tag: string) {
  event.preventDefault()
  const raw = event.dataTransfer.getData('application/x-notolith')
  if (!raw) return
  const [root, path] = JSON.parse(raw)
  return dropNote(root, path, tag)
}
export function dropNote(root: string, path: string, tag: string) {
  if (root !== state().root || !current(path)) return
  const branch = tree().get(key(tag))
  if (!branch) return
  const folders = branch.folders
  if (!folders.length) return tagNote(path, branch.path)
  if (folders.length > 1) return dialog('move', { path, paths: folders })
  return moveNote(path, join(folders[0], name(path)))
}
