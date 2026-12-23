import { isolateHistory } from '@codemirror/commands'
import { type SelectionRange, EditorSelection, Prec } from '@codemirror/state'
import { EditorView, ViewPlugin } from '@codemirror/view'
import { attachmentLink, webLink } from './links'
import { image } from './markdown'
import { webAddress } from './model'
import { type FileDrop, type FileSource, files, importFiles, mac, notice, state } from './store'

function revealImage(view: EditorView, caret: number) {
  const line = view.contentDOM.querySelector('.cm-activeLine')
  const images = line?.previousElementSibling?.querySelectorAll('img')
  const preview = images?.[images.length - 1]
  if (!preview) return

  const reveal = () => {
    const selection = view.state.selection.main
    if (!view.hasFocus || !selection.empty || selection.head !== caret || !preview.isConnected) return
    preview.scrollIntoView({ block: 'nearest' })
    view.dispatch({ scrollIntoView: true })
  }
  if (preview.naturalHeight) reveal()
  else preview.addEventListener('load', reveal, { once: true })
}

function insertLink(view: EditorView, range: SelectionRange, text: string, nextLine = false) {
  const reuseBreak = nextLine && view.state.sliceDoc(range.to, range.to + 1) === '\n'
  const insert = view.state.toText(nextLine && !reuseBreak ? text + '\n' : text)
  const atCaret = view.state.selection.main.eq(range)
  const anchor = range.from + insert.length + (reuseBreak ? 1 : 0)
  const scrollIntoView = atCaret && view.hasFocus
  view.dispatch({
    changes: { from: range.from, to: range.to, insert },
    selection: atCaret ? { anchor } : undefined,
    scrollIntoView,
    userEvent: 'input.paste',
    annotations: isolateHistory.of('full'),
  })
  if (nextLine && scrollIntoView) requestAnimationFrame(() => revealImage(view, anchor))
}

type Point = { x: number; y: number }

function fileDrops(view: EditorView, drop: (point: Point, files: File[] | number) => void) {
  const body = view.dom.parentElement!
  const paper = body.closest<HTMLElement>('.paper.reading') ?? body
  const caret = document.createElement('div')
  caret.className = 'fileDropCaret'
  const hideCaret = () => caret.remove()

  function accepts(event: Event) {
    return (
      !view.state.readOnly &&
      !state().dialogs.length &&
      (event.target === paper || body.contains(event.target as Node))
    )
  }

  function dragOver(event: DragEvent) {
    const data = event.dataTransfer
    if (!data || !accepts(event)) return hideCaret()
    if (!data.types.includes('Files') && !data.types.includes('text/uri-list')) return
    data.dropEffect = 'copy'
    event.preventDefault()
    const range = document.caretRangeFromPoint?.(event.x, event.y)
    const text = range && view.contentDOM.contains(range.startContainer) && range.getBoundingClientRect()
    const bounds = text && text.height ? text : view.coordsAtPos(view.posAtCoords(event, false))
    if (!bounds) return hideCaret()
    caret.style.left = bounds.left + 'px'
    caret.style.top = bounds.top + 'px'
    caret.style.height = bounds.bottom - bounds.top + 'px'
    if (!caret.isConnected) document.body.append(caret)
  }

  function browserDrop(event: DragEvent) {
    hideCaret()
    const files = event.dataTransfer?.files
    if (!files?.length || !accepts(event)) return
    event.preventDefault()
    drop(event, [...files])
  }

  function nativeDrop(event: Event) {
    hideCaret()
    if (!accepts(event)) return
    const point = (event as CustomEvent<FileDrop>).detail
    drop(point, point.selection)
    event.preventDefault()
  }

  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  paper.addEventListener('dragover', dragOver, options)
  paper.addEventListener('dragleave', hideCaret, options)
  paper.addEventListener('drop', browserDrop, options)
  paper.addEventListener('attachment-drop', nativeDrop, options)
  return {
    destroy() {
      controller.abort()
      hideCaret()
    },
  }
}

export function pasteLinks(source: string, pointerPosition: (view: EditorView, point: Point) => number) {
  const pending = new Set<{ range: SelectionRange }>()

  async function insertFiles(view: EditorView, input: FileSource, fallback = '') {
    const target = { range: view.state.selection.main }
    const selected = view.state.sliceDoc(target.range.from, target.range.to)
    const root = state().root
    pending.add(target)
    try {
      const paths = await importFiles(source, input)
      if (!view.dom.isConnected || state().root !== root) return
      if (!paths) {
        if (fallback) insertLink(view, target.range, fallback)
        return
      }
      const inventory = files()
      const links = paths.map((path) => attachmentLink(path, source, inventory, selected, image(path)))
      if (links.length) insertLink(view, target.range, links.join('\n'), image(paths[paths.length - 1]))
    } finally {
      pending.delete(target)
    }
  }

  function drop(view: EditorView, point: Point, dropped: File[] | number) {
    const position = pointerPosition(view, point)
    const selection = view.state.selection.main
    if (
      view.root.activeElement !== view.contentDOM ||
      position < selection.from ||
      position > selection.to
    )
      view.dispatch({ selection: { anchor: position } })
    view.focus()
    void insertFiles(view, { drop: dropped }).catch(notice)
  }

  return [
    ViewPlugin.define((view) => fileDrops(view, (point, files) => drop(view, point, files))),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) return
      for (const target of pending) {
        const { from, to } = target.range
        if (from !== to && update.changes.touchesRange(from, to))
          target.range = EditorSelection.cursor(update.changes.mapPos(from, -1))
        else target.range = target.range.map(update.changes)
      }
    }),
    Prec.high(
      EditorView.domEventHandlers({
        paste(event, view) {
          const data = event.clipboardData
          if (!data || view.state.readOnly || state().dialogs.length) return false
          const uri = data.getData('text/uri-list')
          const text = data.getData('text/plain') || uri
          const nativeFiles = data.types.includes('text/uri-list') && (!uri || /^file:/i.test(uri))
          if (data.files.length || !data.types.length || nativeFiles) {
            void insertFiles(view, { clipboard: [...data.files], moveFiles: false }, text).catch(notice)
            return true
          }
          const range = view.state.selection.main
          const url = text.trim()
          if (range.empty || !webAddress(url)) return false
          insertLink(view, range, webLink(url, view.state.sliceDoc(range.from, range.to)))
          return true
        },
        keydown(event, view) {
          const move = mac && event.metaKey && event.altKey && !event.shiftKey && event.code === 'KeyV'
          if (!move || view.state.readOnly || state().dialogs.length) return false
          if (!event.repeat) void insertFiles(view, { clipboard: [], moveFiles: true }).catch(notice)
          return true
        },
      }),
    ),
  ]
}
