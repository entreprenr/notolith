import { isolateHistory } from '@codemirror/commands'
import { markdownLanguage } from '@codemirror/lang-markdown'
import { EditorState, type Text, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { indentList, listItemAt, offsetChanges, type ListItem } from './listIndent'

function taskText(doc: Text, from: number, to: number, shift: number) {
  const text = doc.sliceString(from, to)
  if (!shift) return text
  const quote = /^(?:[ \t]*> ?)*/.exec(doc.lineAt(from).text)![0]
  return text.replace(/\n(.+)/g, (original, line: string) => {
    if (!line.startsWith(quote)) return original
    const body = line.slice(quote.length)
    if (!body.trim()) return original
    const indent = /^[ \t]*/.exec(body)![0]
    const adjusted = shift > 0 ? ' '.repeat(shift) + body : body.slice(Math.min(-shift, indent.length))
    return '\n' + quote + adjusted
  })
}

function reorder(state: EditorState, siblings: ListItem[], start: number, end: number) {
  // Keep numbered markers in place and adjust child indentation when a marker changes width.
  const slots = siblings.slice(Math.min(start, end), Math.max(start, end) + 1).map((item) => {
    const from = item.getChild('ListMark')!.to
    return { from, to: item.to, column: from - state.doc.lineAt(from).from }
  })
  const order = slots.slice()
  if (start < end) order.push(order.shift()!)
  else order.unshift(order.pop()!)

  const changes = state.changes(
    slots.map(({ from, to, column }, index) => {
      const item = order[index]
      const insert = taskText(state.doc, item.from, item.to, column - item.column)
      return { from, to, insert }
    }),
  )
  return { changes, selection: { anchor: changes.mapPos(siblings[end].from) } }
}

type TaskMove = { outdent: number; index: number; indent: number }

export function moveTask(source: string, item: ListItem, destination: TaskMove) {
  let state = EditorState.create({
    doc: source,
    selection: { anchor: item.from },
    extensions: [markdownLanguage],
  })
  let changes = state.changes([])
  function apply(spec: TransactionSpec) {
    const transaction = state.update(spec)
    changes = changes.compose(transaction.changes)
    state = transaction.state
  }

  function position(index: number | 'last') {
    const current = changes.empty ? item : listItemAt(state, state.selection.main.head)
    if (!current) return false
    const siblings = current.parent!.getChildren('ListItem')
    const start = siblings.findIndex((sibling) => sibling.from === current.from)
    const end = index === 'last' ? siblings.length - 1 : index
    if (start < 0 || !siblings[end]) return false
    if (start !== end) apply(reorder(state, siblings, start, end))
    return true
  }

  for (let step = 0; step < destination.outdent; step++) {
    // Promote the last child so later siblings stay with their original parent.
    if (!position('last')) return
    const outdent = indentList(state, true)
    if (!outdent) return
    apply(outdent)
  }
  if (!position(destination.index)) return
  for (let step = 0; step < destination.indent; step++) {
    const indent = indentList(state, false)
    if (!indent) return
    apply(indent)
  }
  return changes
}

type ListLevel = { list: HTMLElement; remaining: Element[]; positions: number[]; origin: number }

function measureLists(row: HTMLLIElement, top: number) {
  const lists: ListLevel[] = []
  for (let item: HTMLElement | null = row; item?.matches('li');) {
    const list: HTMLElement = item.parentElement!
    const remaining = Array.from(list.children)
    const positions = remaining.map((element) => element.getBoundingClientRect().top - top)
    const index = remaining.indexOf(item)
    const nested = lists.at(-1)
    // A promoted task belongs just after its parent until the pointer reaches another row.
    if (nested) positions.splice(index + 1, 0, nested.list.getBoundingClientRect().top - top)
    else remaining.splice(index, 1)
    lists.push({ list, remaining, positions, origin: nested ? index + 1 : index })
    item = list.parentElement
  }
  return lists
}

function dragTarget(lists: ListLevel[], current: TaskMove, y: number, horizontal: number): TaskMove {
  const minimum = Math.max(0, -horizontal)
  let outdent = Math.max(current.outdent, minimum)
  for (;;) {
    const level = lists[outdent]
    const index = Math.max(
      0,
      level.positions.findLastIndex((position) => position <= y),
    )
    // Moving right after a reorder nests at the new row. Only retrace the original
    // branch when the pointer has returned to that parent's position.
    if (outdent === minimum || index !== level.origin)
      return { outdent, index, indent: horizontal + outdent }
    outdent--
  }
}

function taskPlacement(row: HTMLLIElement) {
  const list = row.parentElement!
  const next = row.nextSibling
  let addedList: HTMLElement | undefined
  let label: HTMLElement | undefined

  function insert(target: HTMLElement, before: Node | null) {
    if (row.parentElement !== target || row.nextSibling !== before) target.insertBefore(row, before)
    list.hidden = !list.childElementCount
    addedList?.remove()
    if (label) label.replaceWith(...label.childNodes)
    addedList = label = undefined
  }

  function addList(parent: Element) {
    if (parent.querySelector(':scope > input:checked')) {
      label = document.createElement('span')
      label.className = 'taskLabel'
      label.append(...parent.childNodes)
      parent.append(label)
    }
    addedList = document.createElement(list.localName)
    parent.append(addedList)
    return addedList
  }

  function place(level: ListLevel, { index, indent }: TaskMove) {
    insert(level.list, level.remaining[index] ?? null)
    let depth = 0
    let target: Element = level.list
    let parent = row.previousElementSibling
    while (depth < indent && parent) {
      const children = parent.lastElementChild
      target = children?.matches(list.localName) ? children : addList(parent)
      parent = target.lastElementChild
      depth++
    }
    if (depth) target.append(row)
    return depth
  }

  return { place, restore: () => insert(list, next) }
}

export function startTaskDrag(
  event: PointerEvent,
  view: EditorView,
  block: HTMLElement,
  source: string,
  item: ListItem,
) {
  if (event.button !== 0 || !event.isPrimary) return
  const row = (event.currentTarget as HTMLElement).closest('li')
  const list = row?.parentElement
  if (!row || !list) return
  const rows = Array.from(list.children)
  const start = rows.indexOf(row)
  const siblings = item.parent!.getChildren('ListItem')
  if (rows.length !== siblings.length || siblings[start].from !== item.from) return

  event.preventDefault()
  const controller = new AbortController()
  const { signal } = controller
  const { pointerId, clientX, clientY } = event
  const placement = taskPlacement(row)
  const paper = list.closest('.paper.reading')
  let lists: ListLevel[] | undefined
  let levelWidth = 0
  let destination: TaskMove = { outdent: 0, index: start, indent: 0 }
  let indent = 0
  let frame = 0

  const move = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId || !block.isConnected) return
    const top = block.getBoundingClientRect().top
    const distance = pointer.clientX - clientX
    if (!lists) {
      if (Math.hypot(distance, pointer.clientY - clientY) < 4) return
      block.setPointerCapture(pointerId)
      block.classList.add('taskDrag')
      // Measure once so moving a tall item cannot change the target under a stationary pointer.
      lists = measureLists(row, top)
      levelWidth = Math.max(16, row.getBoundingClientRect().left - list.getBoundingClientRect().left)
    }
    const y = pointer.clientY - top
    const horizontal = Math.max(1 - lists.length, Math.round(distance / levelWidth))
    const target = dragTarget(lists, destination, y, horizontal)
    const level = lists[target.outdent]
    if (
      target.index !== destination.index ||
      target.outdent !== destination.outdent ||
      target.indent !== destination.indent
    ) {
      destination = target
      indent = placement.place(level, target)
    }

    cancelAnimationFrame(frame)
    if (!paper) return
    const bounds = paper.getBoundingClientRect()
    const step = pointer.clientY < bounds.top + 28 ? -6 : pointer.clientY > bounds.bottom - 28 ? 6 : 0
    if (!step || (step < 0 ? target.index === 0 : target.index === level.remaining.length)) return
    frame = requestAnimationFrame(() => {
      const previous = paper.scrollTop
      paper.scrollTop += step
      if (paper.scrollTop !== previous) move(pointer)
    })
  }

  const reset = () => {
    controller.abort()
    cancelAnimationFrame(frame)
    block.classList.remove('taskDrag')
    placement.restore()
  }

  const finish = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId) return
    reset()
    if (!view.contentDOM.contains(block)) return
    if (destination.index === start && !destination.outdent && !indent) return
    const changes = moveTask(source, item, { ...destination, indent })
    if (!changes || changes.empty) return
    view.dispatch({
      changes: offsetChanges(changes, view.posAtDOM(block)),
      annotations: isolateHistory.of('full'),
    })
  }

  const cancel = (key: KeyboardEvent) => {
    if (key.key !== 'Escape') return
    key.preventDefault()
    reset()
  }
  window.addEventListener('pointermove', move, { signal })
  window.addEventListener('pointerup', finish, { signal })
  window.addEventListener('pointercancel', reset, { signal })
  window.addEventListener('blur', reset, { signal })
  window.addEventListener('keydown', cancel, { signal, capture: true })
}
