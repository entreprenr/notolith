import { ensureSyntaxTree } from '@codemirror/language'
import { isolateHistory } from '@codemirror/commands'
import type { ChangeSet, ChangeSpec, EditorState, TransactionSpec } from '@codemirror/state'

export function offsetChanges(changes: ChangeSet, offset: number) {
  const result: ChangeSpec[] = []
  changes.iterChanges((from, to, _newFrom, _newTo, insert) => {
    result.push({ from: offset + from, to: offset + to, insert })
  })
  return result
}

export function listItemAt(state: EditorState, position: number) {
  const line = state.doc.lineAt(position)
  if (!line.text.trim()) return
  const tree = ensureSyntaxTree(state, line.to)
  for (let node = tree?.resolve(line.to, -1); node; node = node.parent ?? undefined) {
    if (node.name === 'FencedCode' || node.name === 'CodeBlock') return
    if (node.name === 'ListItem') return node
  }
}

export type ListItem = NonNullable<ReturnType<typeof listItemAt>>

function previousItem(item: ListItem) {
  let previous = item.prevSibling
  while (previous?.name === 'QuoteMark') previous = previous.prevSibling
  if (!previous) previous = item.parent?.prevSibling?.lastChild ?? null
  return previous?.name === 'ListItem' ? previous : null
}

function markerColumns(state: EditorState, item: ListItem, newNumber?: number) {
  const marker = item.getChild('ListMark')!
  const line = state.doc.lineAt(marker.from)
  const spacing = line.text.slice(marker.to - line.from).match(/^[ \t]*/)![0].length
  const quote = /^(?:[ \t]*> ?)*/.exec(line.text)![0]
  const start = marker.from - line.from
  const width = newNumber === undefined ? marker.to - marker.from : String(newNumber).length + 1
  return {
    quote,
    start,
    content: start + width + (spacing > 0 && spacing <= 4 ? spacing : 1),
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
  if (previous && state.doc.lineAt(previous.to).number + 1 < state.doc.lineAt(item.from).number)
    return { quote, amount: 0 }
  const target = previous ? markerColumns(state, previous).content : start
  return { quote, amount: Math.max(0, target - start) }
}

function itemNumber(state: EditorState, item: ListItem) {
  const marker = item.getChild('ListMark')!
  return Number(state.sliceDoc(marker.from, marker.to - 1))
}

function nextChildNumber(state: EditorState, parent: ListItem) {
  const list = parent.lastChild
  if (list?.name !== 'OrderedList') return 1
  const children = list.getChildren('ListItem')
  return itemNumber(state, children[0]) + children.length
}

function renumber(
  state: EditorState,
  first: ListItem,
  last: ListItem,
  outdent: boolean,
  shiftLines: (start: number, end: number, amount: number) => void,
) {
  const list = first.parent!
  if (list.name !== 'OrderedList') return []
  const parent = list.parent
  const siblings = list.getChildren('ListItem')
  const start = siblings.findIndex((item) => item.from === first.from)
  const end = siblings.findIndex((item) => item.from === last.from) + 1
  const moved = siblings.slice(start, end)
  const following = siblings.slice(end)
  const changes: { from: number; to: number; insert: string }[] = []

  function numberItems(items: ListItem[], next: number) {
    for (const item of items) {
      const marker = item.getChild('ListMark')!
      const insert = String(next++)
      const original = state.sliceDoc(marker.from, marker.to - 1)
      if (insert === original) continue
      changes.push({ from: marker.from, to: marker.to - 1, insert })
      const firstLine = state.doc.lineAt(marker.from).number
      const lastLine = state.doc.lineAt(item.to).number
      shiftLines(firstLine + 1, lastLine, insert.length - original.length)
    }
  }

  if (!outdent) {
    numberItems(moved, nextChildNumber(state, previousItem(first)!))
    numberItems(following, itemNumber(state, siblings[0]) + start)
    return changes
  }

  if (parent?.name !== 'ListItem') return []
  const outer = parent.parent
  const items = outer?.name === 'OrderedList' ? outer.getChildren('ListItem') : []
  const index = items.findIndex((item) => item.from === parent.from) + 1
  const next = index ? itemNumber(state, items[0]) + index : 1
  numberItems([...moved, ...items.slice(index)], next)

  if (following.length) {
    // Siblings below the selection become children of the last promoted item.
    numberItems(following, nextChildNumber(state, last))
    const promoted = markerColumns(state, last, next + moved.length - 1)
    const childColumn = markerColumns(state, parent).start + promoted.content - promoted.start
    const offset = childColumn - markerColumns(state, following[0]).start
    shiftLines(state.doc.lineAt(following[0].from).number, state.doc.lineAt(list.to).number, offset)
  }
  return changes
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
  const shifts = new Map<number, number>()
  function shiftLines(start: number, end: number, width: number) {
    if (!width) return
    for (let line = start; line <= end; line++) shifts.set(line, (shifts.get(line) ?? 0) + width)
  }
  shiftLines(doc.lineAt(first.from).number, doc.lineAt(last.to).number, amount)
  const numbers = renumber(state, first, last, outdent, shiftLines)
  const changes = []
  for (const [number, amount] of shifts) {
    const line = doc.line(number)
    if (!line.text.trim() || !line.text.startsWith(quote)) continue
    const indent = /^[ \t]*/.exec(line.text.slice(quote.length))![0]
    const marker = line.from + quote.length + indent.length
    if (amount > 0) changes.push({ from: marker, insert: ' '.repeat(amount) })
    else if (indent) changes.push({ from: marker - Math.min(-amount, indent.length), to: marker })
  }
  if (!changes.length) return

  const changeSet = state.changes([...changes, ...numbers])
  return {
    changes: changeSet,
    selection: selection.map(changeSet, 1),
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  }
}
