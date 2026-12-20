import { markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState, TransactionSpec } from '@codemirror/state'

const markers = {
  bold: ['**', '__'],
  italic: ['*', '_'],
  strikethrough: ['~~'],
  checkboxList: ['[ ] '],
  inlineCode: ['`'],
  codeBlock: ['```'],
}
type Format = keyof typeof markers

export function isFormattingCommand(command: string): command is Format {
  return Object.hasOwn(markers, command)
}

function backticks(text: string, minimum: number) {
  let width = minimum
  for (const match of text.matchAll(/`+/g)) width = Math.max(width, match[0].length + 1)
  return '`'.repeat(width)
}

function replace(
  state: EditorState,
  from: number,
  to: number,
  text: string,
  opening = '',
  closing = opening,
): TransactionSpec {
  const start = from + opening.length
  const end = start + text.length
  return {
    changes: { from, to, insert: opening + text + closing },
    selection:
      state.selection.main.anchor > state.selection.main.head
        ? { anchor: end, head: start }
        : { anchor: start, head: end },
    scrollIntoView: true,
    userEvent: 'input.format',
  }
}

function selectionEnd(state: EditorState) {
  const { from, to } = state.selection.main
  return to > from && state.doc.lineAt(to).from === to ? to - 1 : to
}

function checkboxList(state: EditorState): TransactionSpec {
  const { doc, selection } = state
  const first = doc.lineAt(selection.main.from)
  const last = doc.lineAt(selectionEnd(state))
  const changes = []
  for (let number = first.number; number <= last.number; number++) {
    const line = doc.line(number)
    const text = line.text.trimStart()
    if (!text && first.number !== last.number) continue
    const bullet = /^(?:[-+*]|\d+[.)])(?:[ \t]+|$)/.exec(text)?.[0] ?? ''
    if (bullet && /^\[[ xX]\](?:\s|$)/.test(text.slice(bullet.length))) continue
    const from = line.to - text.length + bullet.length
    let prefix = '- '
    if (bullet) prefix = bullet.trimEnd() === bullet ? ' ' : ''
    changes.push({ from, insert: prefix + markers.checkboxList[0] })
  }
  const changeSet = state.changes(changes)
  return {
    changes: changeSet,
    selection: selection.map(changeSet, 1),
    scrollIntoView: true,
    userEvent: 'input.format',
  }
}

function codeBlock(state: EditorState) {
  const { doc } = state
  const { from } = state.selection.main
  const to = selectionEnd(state)
  const first = doc.lineAt(from)
  const last = doc.lineAt(to)
  let block = ensureSyntaxTree(state, to)?.resolve(from, 1)
  while (block && block.name !== 'FencedCode') block = block.parent ?? undefined
  if (block && block.lastChild?.name === 'CodeMark') {
    const start = doc.lineAt(block.from).to + 1
    const end = doc.lineAt(block.to).from - 1
    if (start <= end && ((from === start && to === end) || (from === block.from && to === block.to)))
      return replace(state, block.from, block.to, state.sliceDoc(start, end))
  }

  const text = state.sliceDoc(from, to)
  const fence = backticks(text, markers.codeBlock[0].length)
  const opening = (from === first.from ? '' : '\n') + fence + '\n'
  const closing = '\n' + fence + (to === last.to ? '' : '\n')
  return replace(state, from, to, text, opening, closing)
}

function matchesMarker(source: string, marker: string) {
  if (!source.startsWith(marker)) return false
  if (marker !== '*' && marker !== '_') return true
  return !source.startsWith(marker.repeat(2)) || source.startsWith(marker.repeat(3))
}

function selectedMarkerWidth(text: string, command: Format) {
  if (!markers[command].some((marker) => matchesMarker(text, marker))) return
  const span = markdownLanguage.parser.parse(text).topNode.firstChild?.firstChild
  if (!span || span.from !== 0 || span.to !== text.length) return
  if (command === 'inlineCode' && span.name === 'InlineCode') return span.firstChild!.to
  if (command === 'bold' && span.name === 'Emphasis') {
    const nested = span.getChild('StrongEmphasis')
    if (nested?.from === 1 && nested.to === text.length - 1) return 2
  }
  if (command === 'bold' && span.name === 'StrongEmphasis') return 2
  if (command === 'italic' && span.name === 'Emphasis') return 1
  if (command === 'strikethrough' && span.name === 'Strikethrough') return 2
}

export function formatMarkdown(state: EditorState, command: Format): TransactionSpec {
  if (command === 'checkboxList') return checkboxList(state)
  if (command === 'codeBlock') return codeBlock(state)
  const selection = state.selection.main
  const selected = state.sliceDoc(selection.from, selection.to)
  const text = selected.trim() || selected
  const from = selection.from + selected.indexOf(text)
  const to = from + text.length
  const before = state.sliceDoc(state.doc.lineAt(from).from, from)
  const after = state.sliceDoc(to, state.doc.lineAt(to).to)
  const alternatives = command === 'inlineCode' ? [backticks(text, 1)] : markers[command]
  const padding = command === 'inlineCode' && (text.startsWith('`') || text.endsWith('`')) ? ' ' : ''
  for (const marker of alternatives) {
    const opening = marker + padding
    const closing = padding + marker
    if (!matchesMarker(after, closing)) continue
    if (before.endsWith(opening)) return replace(state, from - opening.length, to + closing.length, text)
    if (selection.empty && before.includes(marker))
      return { selection: { anchor: to + closing.length }, scrollIntoView: true }
  }
  const width = selectedMarkerWidth(text, command)
  if (width) return replace(state, from, to, text.slice(width, -width))
  return replace(state, from, to, text, alternatives[0] + padding, padding + alternatives[0])
}
