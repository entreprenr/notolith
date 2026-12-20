import { history, undo } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { expect, it } from 'vitest'
import { formatMarkdown } from './formatting'

function editor(doc: string, anchor = 0, head = doc.length) {
  return EditorState.create({ doc, selection: { anchor, head }, extensions: [markdown(), history()] })
}

function toggle(state: EditorState, command: Parameters<typeof formatMarkdown>[1]) {
  return state.update(formatMarkdown(state, command)).state
}

it('preserves backward selections and combines italic with bold', () => {
  const bold = toggle(editor(' word ', 6, 0), 'bold')
  expect(bold.doc.toString()).toBe(' **word** ')
  expect(bold.selection.main).toMatchObject({ anchor: 7, head: 3 })
  const both = toggle(bold, 'italic')
  expect(both.doc.toString()).toBe(' ***word*** ')
  expect(toggle(both, 'bold').doc.toString()).toBe(' *word* ')
  expect(toggle(both, 'italic').doc.toString()).toBe(' **word** ')
})

it('removes selected Markdown including delimiters', () => {
  expect(toggle(editor('__word__'), 'bold').doc.toString()).toBe('word')
  expect(toggle(editor('_word_'), 'italic').doc.toString()).toBe('word')
  expect(toggle(editor('~~word~~'), 'strikethrough').doc.toString()).toBe('word')
  expect(toggle(editor('`word`'), 'inlineCode').doc.toString()).toBe('word')
})

it('uses longer delimiters for literal backticks', () => {
  const code = toggle(editor('a`b'), 'inlineCode')
  expect(code.doc.toString()).toBe('``a`b``')
  expect(toggle(code, 'inlineCode').doc.toString()).toBe('a`b')
  const literal = toggle(editor('`name'), 'inlineCode')
  expect(literal.doc.toString()).toBe('`` `name ``')
  expect(toggle(literal, 'inlineCode').doc.toString()).toBe('`name')
  const block = toggle(editor('a\n```\nb'), 'codeBlock')
  expect(block.doc.toString()).toBe('````\na\n```\nb\n````')
  expect(toggle(block, 'codeBlock').doc.toString()).toBe('a\n```\nb')
})

it('removes empty pairs and places the caret inside a new block', () => {
  for (const command of ['bold', 'italic', 'inlineCode', 'strikethrough', 'codeBlock'] as const) {
    const formatted = toggle(editor(''), command)
    expect(formatted.selection.main.head).toBe(formatted.doc.length / 2)
    expect(toggle(formatted, command).doc.toString()).toBe('')
  }
})

it('keeps surrounding prose outside the fences and undoes the edit in one step', () => {
  const original = editor('before word after', 7, 11)
  const state = toggle(original, 'codeBlock')
  expect(state.doc.toString()).toBe('before \n```\nword\n```\n after')
  expect(
    undo({
      state,
      dispatch(transaction) {
        expect(transaction.state.doc.eq(original.doc)).toBe(true)
        expect(transaction.state.selection.eq(original.selection)).toBe(true)
      },
    }),
  ).toBe(true)
})

it('starts a checklist with the caret ready for the first task', () => {
  for (const prefix of ['', '  ', 'Before\n']) {
    const start = editor(prefix, prefix.length)
    const task = toggle(start, 'checkboxList')
    expect(task.doc.toString()).toBe(prefix + '- [ ] ')
    expect(task.selection.main.empty).toBe(true)
    expect(task.selection.main.head).toBe(task.doc.length)
  }
})

it('adds a checkbox to the current line without moving the caret within its text', () => {
  const state = toggle(editor('Before\nBuy milk', 11, 11), 'checkboxList')
  expect(state.doc.toString()).toBe('Before\n- [ ] Buy milk')
  expect(state.sliceDoc(state.selection.main.head)).toBe('milk')
})

it('converts selected lines once, preserving indentation, bullets and completed tasks', () => {
  const source = 'First\n  + Subtask\n\n10) Next\n- [X] Done\nAfter'
  const original = editor(source, source.indexOf('After'), 0)
  const tasks = toggle(original, 'checkboxList')
  expect(tasks.doc.toString()).toBe('- [ ] First\n  + [ ] Subtask\n\n10) [ ] Next\n- [X] Done\nAfter')
  expect(tasks.selection.main.anchor).toBe(tasks.doc.toString().indexOf('After'))
  expect(tasks.selection.main.head).toBe(6)
  expect(toggle(tasks, 'checkboxList').doc.eq(tasks.doc)).toBe(true)
  expect(
    undo({
      state: tasks,
      dispatch: (transaction) => {
        expect(transaction.state.doc.eq(original.doc)).toBe(true)
        expect(transaction.state.selection.eq(original.selection)).toBe(true)
      },
    }),
  ).toBe(true)
})
