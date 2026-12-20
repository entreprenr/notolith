import { ensureSyntaxTree } from '@codemirror/language'
import { isolateHistory } from '@codemirror/commands'
import type { EditorState, TransactionSpec } from '@codemirror/state'

function listItemAt(state: EditorState, position: number) {
  const line = state.doc.lineAt(position)
  if (!line.text.trim()) return
  const tree = ensureSyntaxTree(state, line.to)
  for (let node = tree?.resolve(line.to, -1); node; node = node.parent ?? undefined) {
    if (node.name === 'FencedCode' || node.name === 'CodeBlock') return
    if (node.name === 'ListItem') return node
  }
}

type ListItem = NonNullable<ReturnType<typeof listItemAt>>

function previousItem(item: ListItem) {
  let previous = item.prevSibling
  while (previous?.name === 'QuoteMark') previous = previous.prevSibling
  if (!previous) previous = item.parent?.prevSibling?.lastChild ?? null
  return previous?.name === 'ListItem' ? previous : null
}

function markerColumns(state: EditorState, item: ListItem) {
  const marker = item.getChild('ListMark')!
  const line = state.doc.lineAt(marker.from)
  const spacing = line.text.slice(marker.to - line.from).match(/^[ \t]*/)![0].length
  const quote = /^(?:[ \t]*> ?)*/.exec(line.text)![0]
  return {
    quote,
    start: marker.from - line.from,
    content: marker.to - line.from + (spacing > 0 && spacing <= 4 ? spacing : 1),
  }
}

function indentationChange(state: EditorState, item: ListItem, outdent: boolean) {
  const { start, quote } = markerColumns(state, item)
  if (outdent) {
    const parent = item.parent?.parent
    const target = parent?.name === 'ListItem' ? markerColumns(state, parent).start : quote.length
    return { quote, amount: Math.min(0, target - start) }
  }
  const previous = previousItem(item)
  const target = previous ? markerColumns(state, previous).content : start
  return { quote, amount: Math.max(0, target - start) }
}

export function indentList(state: EditorState, outdent: boolean): TransactionSpec | undefined {
  const { doc, selection } = state
  const { from, to } = selection.main
  const first = listItemAt(state, from)
  if (!first || selection.ranges.length !== 1) return
  const lastLine = doc.lineAt(to > from && doc.lineAt(to).from === to ? to - 1 : to)
  let last = first
  while (doc.lineAt(last.to).number < lastLine.number) {
    let next = last.nextSibling
    while (next?.name === 'QuoteMark') next = next.nextSibling
    if (next?.name !== 'ListItem') return
    last = next
  }

  const { quote, amount } = indentationChange(state, first, outdent)
  if (!amount) return
  const changes = []
  const firstLine = doc.lineAt(first.from)
  const end = doc.lineAt(last.to).number
  for (let number = firstLine.number; number <= end; number++) {
    const line = doc.line(number)
    if (!line.text.trim() || !line.text.startsWith(quote)) continue
    const indent = /^[ \t]*/.exec(line.text.slice(quote.length))![0]
    const marker = line.from + quote.length + indent.length
    if (amount > 0) changes.push({ from: marker, insert: ' '.repeat(amount) })
    else if (indent) changes.push({ from: marker - Math.min(-amount, indent.length), to: marker })
  }
  if (!changes.length) return

  const changeSet = state.changes(changes)
  return {
    changes: changeSet,
    selection: selection.map(changeSet, 1),
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  }
}
