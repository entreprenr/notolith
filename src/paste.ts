import { isolateHistory } from '@codemirror/commands'
import { type SelectionRange, EditorSelection, Prec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { attachmentTarget, linkLabel, webLink } from './links'
import { image } from './markdown'
import { webAddress } from './model'
import { files, mac, notice, pasteFiles, state } from './store'

function insertLink(view: EditorView, range: SelectionRange, text: string) {
  const insert = view.state.toText(text)
  const atCaret = view.state.selection.main.eq(range)
  view.dispatch({
    changes: { from: range.from, to: range.to, insert },
    selection: atCaret ? { anchor: range.from + insert.length } : undefined,
    scrollIntoView: atCaret && view.hasFocus,
    userEvent: 'input.paste',
    annotations: isolateHistory.of('full'),
  })
}

export function pasteLinks(source: string) {
  const pending = new Set<{ range: SelectionRange }>()

  async function paste(view: EditorView, clipboardFiles: File[], moveFiles: boolean, fallback = '') {
    const target = { range: view.state.selection.main }
    const selected = view.state.sliceDoc(target.range.from, target.range.to)
    const root = state().root
    pending.add(target)
    try {
      const paths = await pasteFiles(source, clipboardFiles, moveFiles)
      if (!view.dom.isConnected || state().root !== root) return
      if (!paths) {
        if (fallback) insertLink(view, target.range, fallback)
        return
      }
      const inventory = files()
      const links = paths.map((path) => {
        const reference = attachmentTarget(path, source, inventory)
        const embed = image(path)
        const label = selected ? '|' + linkLabel(selected, embed) : ''
        return (embed ? '!' : '') + '[[' + reference + label + ']]'
      })
      if (links.length) insertLink(view, target.range, links.join('\n'))
    } finally {
      pending.delete(target)
    }
  }

  return [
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
            void paste(view, [...data.files], false, text).catch(notice)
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
          if (!event.repeat) void paste(view, [], true).catch(notice)
          return true
        },
      }),
    ),
  ]
}
