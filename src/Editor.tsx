import { boundCommand, chord } from './commands'
import { formatMarkdown, isFormattingCommand } from './formatting'
import { pasteLinks } from './paste'
import { indentList, offsetChanges, type ListItem } from './listIndent'
import { startTaskDrag } from './taskDrag'
import { withBody } from './noteText'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BlockType,
  EditorView,
  Decoration,
  WidgetType,
  RectangleMarker,
  highlightActiveLine,
  keymap,
  layer,
  type DecorationSet,
} from '@codemirror/view'
import {
  Compartment,
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  Text as EditorText,
  type StateCommand,
  type Range as DecorationRange,
  Transaction,
} from '@codemirror/state'
import {
  commonmarkLanguage,
  deleteMarkupBackward,
  insertNewlineContinueMarkup,
  markdown,
  markdownLanguage,
} from '@codemirror/lang-markdown'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import {
  cursorLineEnd,
  cursorLineStart,
  defaultKeymap,
  history,
  historyKeymap,
  isolateHistory,
  selectLineEnd,
  selectLineStart,
} from '@codemirror/commands'
import {
  autocompletion,
  completionKeymap,
  closeCompletion,
  currentCompletions,
  type CompletionContext,
  type Completion,
} from '@codemirror/autocomplete'
import { current, edit, files, lang, paths, state, t } from './store'
import { type Note, name, title } from './model'
import { headings, resolve, shortest, type Link } from './links'
import { addLinkedNote, noteBlocks, renderMarkdown, validNoteTarget } from './markdown'
import { highlightSource, languageSuggestions } from './codeHighlight'

function completeLanguage(context: CompletionContext) {
  const line = context.state.doc.lineAt(context.pos)
  if (context.pos !== line.to) return null
  const match = /^ {0,3}`{3,}[ \t]*([^\s`]+)$/.exec(line.text)
  if (!match || syntaxTree(context.state).resolveInner(context.pos, -1).name !== 'CodeInfo') return null
  const options = languageSuggestions(match[1]).map<Completion>(({ label, value }) => ({
    label,
    detail: label.toLowerCase() === value.toLowerCase() ? undefined : value,
    apply(view, _completion, from) {
      closeCodeFence(view, { from, value })
    },
  }))
  if (!options.length) return null
  return { from: context.pos - match[1].length, options, filter: false }
}

function completions(context: CompletionContext) {
  const match = context.matchBefore(/\[\[[^\]\n]*/)
  if (!match) return null
  const typed = match.text.slice(2)
  const global = typed.startsWith('##') || typed.startsWith('^^')
  const blocks = typed.includes('#^') || typed.startsWith('^^')
  const options: Completion[] = []
  const target = typed.split('#')[0]
  const link = {
    offset: 0,
    path: target,
    wiki: true,
    raw: match.text,
    embed: false,
    label: '',
    anchors: [],
    start: 2,
    end: 2 + target.length,
  }
  const source = state().active
  const notePath = resolve(link, source, files())
  if (global || typed.includes('#')) {
    for (const note of state().notes) {
      if (!global && note.path !== notePath) continue
      const reference = global ? shortest(note.path, paths()) : target
      if (blocks) {
        for (const line of note.body
          .split(/\r?\n/)
          .filter((value) => value.trim() && !value.startsWith('```'))) {
          const existing = line.match(/\^([\w-]+)$/)?.[1]
          options.push({
            label: line,
            detail: note.path,
            apply(view, _completion, from, to) {
              const id = existing ?? crypto.randomUUID().slice(0, 8)
              const insertion = reference + '#^' + id + ']]'
              const offset = note.body.indexOf(line) + line.length
              if (!existing && note.path !== state().active)
                edit(
                  note.path,
                  note.prefix + note.body.slice(0, offset) + ' ^' + id + note.body.slice(offset),
                )
              const changes = [{ from, to, insert: insertion }]
              if (!existing && note.path === state().active) {
                const position = note.body.slice(0, offset).replaceAll('\r\n', '\n').length
                changes.push({ from: position, to: position, insert: ' ^' + id })
              }
              view.dispatch({ changes })
            },
          })
        }
      } else
        for (const heading of headings(note.body))
          options.push({
            label: heading.text,
            detail: note.path,
            apply: reference + '#' + heading.text + ']]',
          })
    }
  } else {
    for (const note of state().notes) {
      const reference = shortest(note.path, paths())
      options.push({ label: title(note.path), detail: note.path, apply: reference + ']]' })
      for (const alias of note.aliases)
        options.push({ label: alias, detail: note.path, apply: reference + '|' + alias + ']]' })
    }
    for (const path of Object.keys(state().snapshot.attachments))
      options.push({ label: name(path), detail: path, apply: path + ']]' })
  }
  const filter = typed
    .split(/#\^?|\^\^/)
    .at(-1)!
    .toLowerCase()
  const matches = options.filter(
    (item) => item.label.toLowerCase().includes(filter) || item.detail?.toLowerCase().includes(filter),
  )
  if (!matches.length && !notePath && !global && typed === target && validNoteTarget(target)) {
    matches.push({
      label: t('Create note'),
      apply(view, _completion, from) {
        closeCompletion(view)
        addLinkedNote(link, source, from - 2, () => {
          if (view.dom.isConnected) view.focus()
        })
      },
    })
  }
  return { from: match.from + 2, options: matches, filter: false }
}

const codeOpening = /^ {0,3}(`{3,}|~{3,})/

function hasUnclosedFence(source: string) {
  const opening = codeOpening.exec(source)
  if (!opening) return false
  const closing = /\n {0,3}(`{3,}|~{3,})[ \t]*\n*$/.exec(source)
  return !closing?.[1].startsWith(opening[1])
}

function needsClosingFence(state: EditorState, from: number) {
  const marker = ensureSyntaxTree(state, from + 1)?.resolveInner(from, 1)
  if (marker?.name !== 'CodeMark' || marker.parent?.from !== from) return false
  const closing = marker.parent.lastChild
  if (closing?.name !== 'CodeMark' || closing.from === from) return true

  // A new opener can make the parser borrow a fence from a later block.
  // Pair bare fences up to the next explicit opener. Only a spare one can close this block.
  const openingWidth = marker.to - marker.from
  let unpairedWidth = 0
  for (const text of state.doc.iterLines(state.doc.lineAt(from).number + 1)) {
    const fence = /^ {0,3}(`{3,})([^`]*)$/.exec(text)
    if (!fence || fence[1].length < Math.max(openingWidth, unpairedWidth)) continue
    if (fence[2].trim()) break
    unpairedWidth = unpairedWidth ? 0 : fence[1].length
  }
  return unpairedWidth === 0
}

function closeCodeFence(view: EditorView, completion?: { from: number; value: string }) {
  const { doc, selection } = view.state
  const cursor = selection.main
  const line = doc.lineAt(cursor.head)
  if (!cursor.empty || selection.ranges.length !== 1 || cursor.head !== line.to) return false
  const opening = /^( {0,3})(`{3,})[^`]*$/.exec(line.text)
  if (!opening) return false

  const [, indent, fence] = opening
  const needsClosing = needsClosingFence(view.state, line.from + indent.length)
  if (!needsClosing && !completion) return false
  const from = completion?.from ?? line.to
  const language = completion?.value ?? ''
  const newline = '\n' + indent
  const insert = needsClosing ? language + newline + newline + fence : language
  view.dispatch({
    changes: { from, to: line.to, insert },
    selection: { anchor: from + language.length + (needsClosing ? newline.length : 0) },
    scrollIntoView: true,
    userEvent: completion ? 'input.complete' : 'input.type',
  })
  return true
}

function exitEmptyQuote(view: EditorView) {
  const { state } = view
  const cursor = state.selection.main
  const line = state.doc.lineAt(cursor.head)
  if (!cursor.empty || state.selection.ranges.length !== 1 || cursor.head !== line.to) return false
  if (!/^ {0,3}(?:>[ \t]*)+$/.test(line.text)) return false
  const marker = line.from + line.text.indexOf('>')
  if (ensureSyntaxTree(state, marker + 1)?.resolveInner(marker, 1).name !== 'QuoteMark') return false

  view.dispatch({
    changes: { from: line.from, to: line.to, insert: '\n' },
    selection: { anchor: line.from + 1 },
    scrollIntoView: true,
    userEvent: 'input.type',
  })
  return true
}

function leaveEditor(view: EditorView) {
  if (currentCompletions(view.state).length) return closeCompletion(view)
  view.contentDOM.blur()
  return true
}

function separateListRange(state: EditorState) {
  const { doc, selection } = state
  const line = doc.lineAt(selection.main.from)
  let node = syntaxTree(state).resolve(line.to, -1)
  while (node.parent && !node.parent.type.isTop) node = node.parent
  if (node.name !== 'BulletList' && node.name !== 'OrderedList') return
  let from = node.from
  let to = node.to
  const items = node.getChildren('ListItem')
  for (let index = 1; index < items.length; index++) {
    const previous = items[index - 1]
    const next = items[index]
    if (doc.lineAt(next.from).number <= doc.lineAt(previous.to).number + 1) continue
    if (next.from <= line.from) from = next.from
    else {
      to = previous.to
      break
    }
  }
  if (line.to <= to && (from !== node.from || to !== node.to)) return { from, to }
}

// CodeMirror's Markdown commands otherwise continue and renumber across blank lines.
function listCommand(command: StateCommand) {
  return (view: EditorView) => {
    const range = separateListRange(view.state)
    if (!range) return command(view)
    const { from, to } = range
    const { anchor, head, to: end } = view.state.selection.main
    if (end > to) return false
    const state = EditorState.create({
      doc: view.state.doc.slice(from, to),
      selection: { anchor: anchor - from, head: head - from },
      extensions: [commonmarkLanguage],
    })
    return command({
      state,
      dispatch(transaction) {
        const { anchor, head } = transaction.newSelection.main
        view.dispatch({
          changes: offsetChanges(transaction.changes, from),
          selection: { anchor: from + anchor, head: from + head },
          userEvent: transaction.annotation(Transaction.userEvent),
          annotations: isolateHistory.of('full'),
          scrollIntoView: true,
        })
      },
    })
  }
}

function changeListIndent(outdent: boolean) {
  return listCommand(({ state, dispatch }) => {
    const transaction = indentList(state, outdent)
    if (transaction) dispatch(state.update(transaction))
    return true
  })
}

function moveToLineStart(view: EditorView) {
  const { state } = view
  const cursor = state.selection.main
  const line = state.doc.lineAt(cursor.head)
  const quote = /^([ \t]*)(?:>[ \t]*)+/.exec(line.text)
  const prefix = quote ?? /^([ \t]*)(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\](?:[ \t]+|$))?/.exec(line.text)
  if (!prefix || state.selection.ranges.length > 1) return cursorLineStart(view)
  const marker = line.from + prefix[1].length
  const start = line.from + prefix[0].length
  const markerType = quote ? 'QuoteMark' : 'ListMark'
  if (
    cursor.head === start ||
    ensureSyntaxTree(state, marker + 1)?.resolveInner(marker, 1).name !== markerType
  )
    return cursorLineStart(view)
  view.dispatch({ selection: { anchor: start }, scrollIntoView: true, userEvent: 'select' })
  return true
}

function moveSourceLine(direction: -1 | 1, extend = false) {
  return (view: EditorView) => {
    const { doc, selection } = view.state
    const cursor = selection.main
    if (!extend && !cursor.empty) return false

    const line = doc.lineAt(cursor.head)
    const targetNumber = line.number + direction
    if (targetNumber < 1 || targetNumber > doc.lines) return false

    const target = doc.line(targetNumber)
    if (extend && cursor.head === line.from && cursor.anchor === doc.lineAt(cursor.anchor).from) {
      view.dispatch({
        selection: { anchor: cursor.anchor, head: target.from },
        scrollIntoView: true,
        userEvent: 'select',
      })
      return true
    }

    const moved = view.moveVertically(cursor, direction === 1)
    const movedLine = doc.lineAt(moved.head)
    if (movedLine.number === line.number && moved.head !== cursor.head) return false
    if (movedLine.number === targetNumber && view.lineBlockAt(moved.head).type === BlockType.Text)
      return false

    const edge = direction === 1 ? target.from : target.to
    const left = view.contentDOM.getBoundingClientRect().left
    const column =
      cursor.goalColumn ?? moved.goalColumn ?? (view.coordsAtPos(cursor.head)?.left ?? left) - left
    function select(head: number, assoc = 0) {
      const range = extend
        ? EditorSelection.range(cursor.anchor, head, column, undefined, assoc)
        : EditorSelection.cursor(head, assoc, undefined, column)
      view.dispatch({
        selection: EditorSelection.create([range]),
        scrollIntoView: true,
        userEvent: 'select',
      })
    }

    // Reveal the source before measuring the first or last visual row of the destination.
    select(edge)
    const row = view.coordsAtPos(edge)
    if (row && target.length) {
      const position = view.posAndSideAtCoords({
        x: left + column,
        y: (row.top + row.bottom) / 2,
      })
      if (position && position.pos !== edge && position.pos >= target.from && position.pos <= target.to)
        select(position.pos, position.assoc)
    }
    return true
  }
}

function sourceBlockStart(source: string, block: HTMLElement, target: Element) {
  if (target.parentElement === block) return 0
  const elements = Array.from(block.querySelectorAll(target.tagName)).filter(
    (element) => element.closest('.rendered') === block,
  )
  const names = target.matches('li') ? ['ListItem'] : ['FencedCode', 'CodeBlock']
  const starts: number[] = []
  markdownLanguage.parser.parse(source).iterate({
    enter(node) {
      if (names.includes(node.name)) starts.push(node.from)
    },
  })
  return starts[elements.indexOf(target)] ?? 0
}

function codeOffset(source: string, block: HTMLElement, code: HTMLElement, prefix: string) {
  const doc = EditorText.of(source.split('\n'))
  const opening = doc.lineAt(sourceBlockStart(source, block, code))
  const fenced = /^(?:`{3,}|~{3,})/.test(opening.text.trimStart())
  const rows = prefix.split('\n')
  const number = opening.number + Number(fenced) + rows.length - 1
  if (number > doc.lines) return doc.length
  const line = doc.line(number)
  const rendered = code.textContent.split('\n')[rows.length - 1] ?? ''
  const indentation = Math.max(0, line.text.length - rendered.length)
  return Math.min(line.to, line.from + indentation + rows.at(-1)!.length)
}

function textOffset(source: string, start: number, prefix: Range) {
  const doc = EditorText.of(source.split('\n'))
  let number = doc.lineAt(start).number
  for (const separator of prefix.cloneContents().querySelectorAll('br, p + p')) {
    number++
    if (separator.matches('p')) while (number < doc.lines && !doc.line(number).text.trim()) number++
  }
  const line = doc.line(Math.min(number, doc.lines))
  const node = prefix.endContainer
  const column = node instanceof Text ? line.text.indexOf(node.data) : -1
  if (column >= 0) return line.from + column + prefix.endOffset
  return Math.min(line.to, line.from + prefix.toString().length)
}

function previewOffset(source: string, block: HTMLElement, range: Range) {
  const node = range.startContainer
  const element = node instanceof Element ? node : node.parentElement
  const code = element?.closest('pre')
  const item = element?.closest('li')
  const prefix = document.createRange()
  prefix.selectNodeContents(code ?? item ?? block)
  prefix.setEnd(node, range.startOffset)
  if (code) return codeOffset(source, block, code, prefix.toString())
  if (item) return textOffset(source, sourceBlockStart(source, block, item), prefix)
  if (block.firstElementChild?.matches('p, blockquote')) return textOffset(source, 0, prefix)
  const first = source.indexOf(block.textContent.trim().slice(0, 5))
  return prefix.toString().length + Math.max(0, first)
}

function preserveQuoteLines(block: HTMLElement, source: string) {
  const quote = block.firstElementChild
  if (!quote?.matches('blockquote') || quote.querySelector(':scope > :not(p)')) return

  // Markdown folds empty quote lines into paragraph breaks, but each occupies a source row.
  let paragraph = quote.firstElementChild
  let inParagraph = false
  for (const line of source.split('\n')) {
    if (/^ {0,3}>[ \t]*$/.test(line)) {
      quote.insertBefore(document.createElement('p'), paragraph)
      inParagraph = false
    } else if (!inParagraph) {
      paragraph = paragraph?.nextElementSibling ?? null
      inParagraph = true
    }
  }
}

function alignCodePreview(block: HTMLElement, source: string) {
  if (!codeOpening.test(source)) return
  const preview = block.querySelector(':scope > pre')
  const code = preview?.querySelector('code')
  if (!preview || !code) return
  const start = source.indexOf('\n') + 1
  const unfinished = hasUnclosedFence(source)
  const end = unfinished ? source.length : source.lastIndexOf('\n') + 1
  preview.classList.add('fencedCode')
  preview.setAttribute('data-opening', start ? source.slice(0, start - 1) : source)
  if (!unfinished) preview.setAttribute('data-closing', source.slice(end))

  // Keep the indentation and trailing blank lines that Markdown normally trims.
  const body = start ? source.slice(start, end) + (unfinished ? '\n' : '') : ''
  if (code.textContent !== body) code.textContent = body
}

function addRemoveTaskButton(input: HTMLInputElement, lineEnd: number, remove: () => void) {
  const label = input.parentElement!
  const nested = label.querySelector(':scope > :is(ul, ol, blockquote, pre, table, hr)')
  const last = nested ? nested.previousSibling : label.lastChild
  if (last instanceof Text) {
    last.data = last.data.trimEnd()
    if (!last.data) last.remove()
  }

  const wrapper = document.createElement('span')
  wrapper.className = 'taskAction'
  label.insertBefore(wrapper, nested)
  const previous = wrapper.previousSibling
  if (previous instanceof Element && previous.matches('.link')) wrapper.append(previous)

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'removeTask'
  button.dataset.lineEnd = String(lineEnd)
  button.title = t('Remove task')
  button.setAttribute('aria-label', button.title)
  button.onclick = remove
  wrapper.append(button)
}

function removeTask(view: EditorView, start: number, end: number) {
  const { doc } = view.state
  const first = doc.lineAt(start)
  const last = doc.lineAt(end)
  let from = first.from
  let to = last.to
  if (to < doc.length) to++
  else if (from > 0) from--
  view.dispatch({ changes: { from, to }, annotations: isolateHistory.of('full') })
}

function enableTasks(view: EditorView, block: HTMLElement, source: string) {
  const inputs = Array.from(block.querySelectorAll('input')).filter(
    (input) => input.closest('.rendered') === block,
  )
  if (!inputs.length) return
  const tasks: { item: ListItem; marker: number; lineEnd: number }[] = []
  markdownLanguage.parser.parse(source).iterate({
    enter(node) {
      if (node.name !== 'ListItem') return
      const item = node.node
      const task = item.getChild('Task')
      const marker = task?.getChild('TaskMarker')
      if (task && marker) tasks.push({ item, marker: marker.from + 1, lineEnd: task.to })
    },
  })
  if (tasks.length !== inputs.length) return
  inputs.forEach((input, index) => {
    const { item, marker, lineEnd } = tasks[index]
    input.disabled = false
    input.onpointerdown = (event) => startTaskDrag(event, view, block, source, item)
    input.onchange = () => {
      const from = view.posAtDOM(block) + marker
      view.dispatch({ changes: { from, to: from + 1, insert: input.checked ? 'x' : ' ' } })
    }
    if (input.checked)
      addRemoveTaskButton(input, lineEnd, () => {
        const start = view.posAtDOM(block)
        removeTask(view, start + item.from, start + item.to)
      })
  })
}

export const editMargin = 12

function enableLinkEditing(
  view: EditorView,
  button: HTMLButtonElement,
  link: Link,
  source: string,
  offset: () => number,
) {
  const image = button.firstElementChild instanceof HTMLImageElement
  if (image) button.classList.add('editableImage')
  else markLinkEdges(button, link, source)

  button.onmousedown = (event) => {
    if (event.button !== 0) return
    const besideImage = image && event.target === button
    if (!besideImage && !event.ctrlKey && !event.metaKey && !event.altKey) return
    event.preventDefault()
    event.stopPropagation()
    const start = offset()
    const closing = link.wiki ? ']]' : source[link.start - 1] === '<' ? '>)' : ')'
    const end = link.offset + link.raw.length - closing.length
    view.dispatch({
      selection: { anchor: start + link.start, head: start + end },
      userEvent: 'select.pointer',
      scrollIntoView: true,
    })
    view.focus()
  }
}

function markLinkEdges(button: HTMLButtonElement, link: Link, source: string) {
  button.dataset.linkStart = String(link.offset)
  if (link.offset === 0 || source[link.offset - 1] === '\n') button.classList.add('leadingLink')
  const end = link.offset + link.raw.length
  const trailing = /^[ \t]*(?=\n|$)/.exec(source.slice(end))
  if (trailing) button.dataset.lineEnd = String(end + trailing[0].length)
}

function linkEdge(button: HTMLElement, x: number, y: number) {
  const { linkStart, lineEnd } = button.dataset
  if (linkStart === undefined) return
  const bounds = button.getBoundingClientRect()
  if (y < bounds.top || y > bounds.bottom) return
  if (x <= bounds.left && x >= Math.floor(bounds.left - editMargin)) return Number(linkStart)
  if (lineEnd !== undefined && x >= Math.floor(bounds.right)) return Number(lineEnd)
}

class Preview extends WidgetType {
  constructor(
    readonly source: string,
    readonly path: string,
    readonly revision: number,
  ) {
    super()
  }
  eq(other: Preview) {
    return this.source === other.source && this.revision === other.revision
  }
  ignoreEvent(event: Event) {
    if (event.type !== 'mousedown') return true
    const control = (event.target as Element).closest<HTMLElement>('button,a,input')
    if (!control) return false
    const { x, y } = event as MouseEvent
    return linkEdge(control, x, y) === undefined
  }
  toDOM(view: EditorView) {
    const offset = (): number => view.posAtDOM(block)
    const block = renderMarkdown(this.source, this.path, {
      offset,
      onLink: (button, link) => enableLinkEditing(view, button, link, this.source, offset),
    })
    enableTasks(view, block, this.source)
    alignCodePreview(block, this.source)
    preserveQuoteLines(block, this.source)
    block.tabIndex = -1
    return block
  }
}

function checkedTaskEnd(target: Element, x: number, y: number) {
  const item = target.closest('li')
  if (!item) return
  const button = item.querySelector<HTMLElement>('.removeTask')
  if (!button || button.closest('li') !== item) return
  const bounds = button.getBoundingClientRect()
  const textEnd = bounds.left - parseFloat(getComputedStyle(button).marginInlineStart)
  const center = bounds.top + bounds.height / 2
  const height = parseFloat(getComputedStyle(item).lineHeight)
  if (x >= Math.floor(textEnd) && Math.abs(y - center) <= height / 2)
    return Number(button.dataset.lineEnd)
}

function pointerPosition(view: EditorView, { x, y }: { x: number; y: number }) {
  const target = document.elementFromPoint(x, y)
  const block = target?.closest<HTMLElement>('.cm-content > .rendered')
  if (target && block && view.contentDOM.contains(block)) {
    const start = view.posAtDOM(block)
    const taskEnd = checkedTaskEnd(target, x, y)
    if (taskEnd !== undefined) return start + taskEnd
    for (const link of block.querySelectorAll<HTMLElement>('[data-link-start]')) {
      const edge = linkEdge(link, x, y)
      if (edge !== undefined) return start + edge
    }
    const preview = view.lineBlockAt(start).widget
    const range = document.caretRangeFromPoint?.(x, y)
    if (preview instanceof Preview && range && block.contains(range.startContainer)) {
      const offset = previewOffset(preview.source, block, range)
      return start + Math.min(offset, preview.source.length)
    }
  }
  return view.posAtCoords({ x, y }, false)
}

function clickRange(state: EditorState, position: number, count: number) {
  if (count >= 3) {
    const line = state.doc.lineAt(position)
    return EditorSelection.range(line.from, line.to)
  }
  if (count === 2) return state.wordAt(position) ?? EditorSelection.cursor(position)
  return EditorSelection.cursor(position)
}

const previewSelection = EditorView.mouseSelectionStyle.of((view, event) => {
  if (event.button !== 0) return null
  if ((event.target as Element).closest('.rendered')) event.preventDefault()
  const selection = view.state.selection.main
  const position = event.detail > 1 ? selection.from : pointerPosition(view, event)
  let start = clickRange(view.state, position, event.detail)
  let anchor = selection.anchor
  let dragging = false
  return {
    get(current, extend) {
      if (Math.hypot(current.clientX - event.clientX, current.clientY - event.clientY) >= 4)
        dragging = true
      const end = dragging ? clickRange(view.state, pointerPosition(view, current), event.detail) : start
      if (extend) return EditorSelection.single(anchor, end.head)
      return end.from < start.from
        ? EditorSelection.single(start.to, end.from)
        : EditorSelection.single(start.from, end.to)
    },
    update(update) {
      start = start.map(update.changes)
      anchor = update.changes.mapPos(anchor)
    },
  }
})

const selectionCaret = layer({
  class: 'selectionCaretLayer',
  above: true,
  update: (update) => update.selectionSet || update.docChanged || update.focusChanged,
  markers(view) {
    const selection = view.state.selection.main
    if (selection.empty || !view.hasFocus) return []
    const head = EditorSelection.cursor(selection.head, selection.assoc)
    return RectangleMarker.forRange(view, 'selectionCaret', head)
  },
})

const editorLabels = new Compartment()
const focusChange = StateEffect.define<boolean>(),
  refresh = StateEffect.define<null>()
function editsActiveLine(transaction: Transaction) {
  const { doc, selection } = transaction.startState
  const before = doc.lineAt(selection.main.head)
  const after = transaction.newDoc.lineAt(transaction.newSelection.main.head)
  if (before.number !== after.number || doc.lines !== transaction.newDoc.lines) return false
  let inside = true
  transaction.changes.iterChangedRanges((from, to) => {
    if (from < before.from || to > before.to) inside = false
  })
  const rule = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
  if (rule.test(before.text) !== rule.test(after.text)) return false
  const marker = /^\s*(?:#{1,6}(?=\s|$)|[-+*]|> ?|\d+[.)]|`+|~+|=+)/
  return inside && before.text.match(marker)?.[0] === after.text.match(marker)?.[0]
}

function previews(path: string) {
  let focused = false,
    revision = 0
  function build(state: EditorState) {
    const decorations: DecorationRange<Decoration>[] = []
    const source = state.doc.toString()
    const selection = state.selection.main
    const firstLine = state.doc.lineAt(selection.from)
    const lastLine = state.doc.lineAt(selection.to)
    let offset = 0
    function preview(from: number, to: number) {
      if (from >= to) return
      const body = source.slice(from, to)
      if (!body.trim()) return
      decorations.push(
        Decoration.replace({ widget: new Preview(body, path, revision), block: true }).range(from, to),
      )
    }
    // Marked needs a newline to recognize a fence immediately after a paragraph at EOF.
    const last = state.doc.line(state.doc.lines)
    const markdown = codeOpening.test(last.text) ? source + '\n' : source
    for (const token of noteBlocks(markdown)) {
      const start = offset
      offset = Math.min(source.length, offset + token.raw.length)
      let end =
        token.type === 'code' && offset === source.length && hasUnclosedFence(token.raw)
          ? offset
          : start + token.raw.replace(/\n+$/, '').length
      // Marked can leave trailing spaces outside a list. CodeMirror would give them a separate row.
      if (token.type === 'list') {
        while (source[end] === ' ' || source[end] === '\t') end++
      }
      if (!focused || firstLine.from > end || lastLine.to < start) preview(start, end)
      else if (token.type === 'hr') {
        decorations.push(Decoration.line({ class: 'sourceRule' }).range(start))
      } else if (token.type === 'heading') {
        const heading = Decoration.line({ class: 'source-h' + token.depth })
        for (let position = start; position <= end; position = state.doc.lineAt(position).to + 1)
          decorations.push(heading.range(position))
      } else if (token.type === 'code' && codeOpening.test(token.raw)) {
        for (let position = start; position <= end;) {
          const line = state.doc.lineAt(position)
          let style = 'sourceCode'
          if (position === start) style += ' codeStart'
          if (line.to === end) style += ' codeEnd'
          decorations.push(Decoration.line({ class: style }).range(position))
          position = line.to + 1
        }
      } else if (token.type === 'paragraph') {
        preview(start, firstLine.from - 1)
        preview(lastLine.to + 1, end)
      }
    }
    return Decoration.set(decorations)
  }
  return StateField.define<DecorationSet>({
    create: build,
    update(value, transaction) {
      const { doc, selection } = transaction.startState
      const pointerFocus = !focused && transaction.isUserEvent('select.pointer')
      if (pointerFocus) focused = true
      let changed =
        pointerFocus ||
        transaction.docChanged ||
        (transaction.selection &&
          (doc.lineAt(selection.main.head).number !==
            doc.lineAt(transaction.selection.main.head).number ||
            doc.lineAt(selection.main.anchor).number !==
              doc.lineAt(transaction.selection.main.anchor).number))
      for (const effect of transaction.effects) {
        if (effect.is(focusChange)) {
          focused = effect.value
          changed = true
        }
        if (effect.is(refresh)) {
          revision++
          changed = true
        }
      }
      if (
        focused &&
        transaction.docChanged &&
        !transaction.effects.length &&
        editsActiveLine(transaction)
      )
        return value.map(transaction.changes)
      return changed ? build(transaction.state) : value
    },
    provide: (field) => EditorView.decorations.from(field),
  })
}
export function Editor({ note }: { note: Note }) {
  const language = lang()
  const labels = useMemo(
    () => [
      EditorView.contentAttributes.of({ 'aria-label': t('Note') }),
      EditorState.phrases.of({ Completions: t('Completions') }),
    ],
    [language],
  )
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const dependencies = useRef(new Map<string, string>())
  const attachmentPaths = Object.keys(state().snapshot.attachments).join('\n')
  useLayoutEffect(() => {
    let receiving = false
    const view = new EditorView({
      parent: host.current!,
      doc: note.body.replaceAll('\r\n', '\n'),
      extensions: [
        EditorView.lineWrapping,
        Prec.highest(keymap.of([{ key: 'Escape', run: leaveEditor }])),
        Prec.high(
          keymap.of([
            { key: 'Enter', run: exitEmptyQuote },
            { key: 'Enter', run: listCommand(insertNewlineContinueMarkup) },
            { key: 'Backspace', run: listCommand(deleteMarkupBackward) },
          ]),
        ),
        markdown({ addKeymap: false }),
        history(),
        pasteLinks(note.path, pointerPosition),
        previews(note.path),
        highlightSource,
        previewSelection,
        selectionCaret,
        highlightActiveLine(),
        editorLabels.of(labels),
        autocompletion({
          override: [completeLanguage, completions],
          activateOnTypingDelay: 80,
          icons: false,
        }),
        Prec.high(
          EditorView.domEventHandlers({
            keydown(event, view) {
              if (event.isComposing || event.defaultPrevented || state().dialogs.length) return false
              const command = boundCommand(chord(event))
              if (!command || !isFormattingCommand(command)) return false
              if (!event.repeat) view.dispatch(formatMarkdown(view.state, command))
              return true
            },
          }),
        ),
        keymap.of([
          ...completionKeymap,
          { key: 'Enter', run: closeCodeFence },
          {
            key: 'Tab',
            run: changeListIndent(false),
            shift: changeListIndent(true),
            preventDefault: true,
          },
          { key: 'Home', run: moveToLineStart, shift: selectLineStart, preventDefault: true },
          { key: 'End', run: cursorLineEnd, shift: selectLineEnd, preventDefault: true },
          { key: 'ArrowUp', run: moveSourceLine(-1), shift: moveSourceLine(-1, true) },
          { key: 'ArrowDown', run: moveSourceLine(1), shift: moveSourceLine(1, true) },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.inputHandler.of((view, from, to, text) => {
          if (text !== '[' || from === to) return false
          view.dispatch({
            changes: { from, to, insert: '[[' + view.state.sliceDoc(from, to) + ']]' },
            selection: { anchor: to + 4 },
          })
          return true
        }),
        EditorView.focusChangeEffect.of((_, focused) => focusChange.of(focused)),
        EditorView.domEventObservers({
          focus(_, view) {
            // Flush CodeMirror's delayed focus change before a keystroke can replace a preview widget.
            queueMicrotask(() => {
              if (view.hasFocus) view.update([])
            })
          },
        }),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged || receiving) return
          const latest = current(note.path)
          if (latest)
            edit(
              note.path,
              withBody(latest.prefix, update.state.doc.toString().replaceAll('\n', latest.newline)),
            )
        }),
      ],
    })
    editor.current = view
    function heading(event: Event) {
      const offset = (event as CustomEvent).detail
      view.contentDOM.blur()
      view.dispatch({
        effects: EditorView.scrollIntoView(Math.min(offset, view.state.doc.length), { y: 'start' }),
      })
      requestAnimationFrame(() => {
        const target = [...view.contentDOM.querySelectorAll<HTMLElement>(':scope > .rendered')].find(
          (block) => view.posAtDOM(block) === offset,
        )
        target?.focus({ preventScroll: true })
        target?.scrollIntoView({ block: 'start' })
      })
    }
    const update = () => {
      const body = current(note.path)?.body.replaceAll('\r\n', '\n')
      if (body !== undefined && body !== view.state.doc.toString()) {
        receiving = true
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: body },
          selection: { anchor: Math.min(view.state.selection.main.head, body.length) },
        })
        receiving = false
      }
    }
    window.addEventListener('heading', heading)
    host.current!.addEventListener('sync', update)
    return () => {
      window.removeEventListener('heading', heading)
      host.current?.removeEventListener('sync', update)
      view.destroy()
    }
  }, [note.path])
  useLayoutEffect(() => {
    const view = editor.current
    if (view && editorLabels.get(view.state) !== labels)
      view.dispatch({ effects: [editorLabels.reconfigure(labels), refresh.of(null)] })
  }, [labels])
  useLayoutEffect(() => {
    host.current?.dispatchEvent(new Event('sync'))
  }, [note.body])
  useLayoutEffect(() => {
    const others = state().notes.filter((other) => other.path !== note.path)
    const changed =
      others.length !== dependencies.current.size ||
      others.some((other) => dependencies.current.get(other.path) !== other.text)
    if (changed) {
      dependencies.current = new Map(others.map((other) => [other.path, other.text]))
      editor.current?.dispatch({ effects: refresh.of(null) })
    }
  }, [state().notes])
  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: refresh.of(null) })
  }, [attachmentPaths])
  return <div ref={host} className="prose noteBody" />
}
