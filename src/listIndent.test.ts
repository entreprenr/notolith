import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { expect, it } from 'vitest'
import { indentList } from './listIndent'

function editor(doc: string, anchor: number, head = anchor) {
  return EditorState.create({ doc, selection: { anchor, head }, extensions: [markdown()] })
}

function changeIndent(state: EditorState, outdent = false) {
  const transaction = indentList(state, outdent)
  expect(transaction).toBeDefined()
  return state.update(transaction!).state
}

it.each([
  ['- Parent', '- Child', 2],
  ['+ Parent', '+ Child', 2],
  ['* Parent', '* Child', 2],
  ['- [x] Parent', '- [ ] Child', 2],
  ['1. Parent', '2. Child', 3],
  ['10) [ ] Parent', '11) [X] Child', 4],
  ['- Parent', '1. Child', 2],
  ['- Parent', '- ', 2],
] as const)('nests %s and %s using the parent marker width', (parent, child, width) => {
  const source = parent + '\n' + child
  const nested = changeIndent(editor(source, source.length))
  expect(nested.doc.toString()).toBe(parent + '\n' + ' '.repeat(width) + child)
  expect(nested.selection.main.head).toBe(source.length + width)
  const restored = changeIndent(nested, true)
  expect(restored.doc.toString()).toBe(source)
  expect(restored.selection.main.head).toBe(source.length)
})

it('moves continuations and descendants together from a continuation line', () => {
  const source = '- First\n- Second\n  continued\n  - Child\n- Third'
  const nested = changeIndent(editor(source, source.indexOf('continued')))
  expect(nested.doc.toString()).toBe('- First\n  - Second\n    continued\n    - Child\n- Third')
  expect(changeIndent(nested, true).doc.toString()).toBe(source)
})

it('moves selected siblings once and excludes a selection ending at the next line start', () => {
  const source = '- A\n- B\n  - child\n- C\n- D'
  const state = editor(source, source.indexOf('- D'), source.indexOf('B'))
  const nested = changeIndent(state)
  expect(nested.doc.toString()).toBe('- A\n  - B\n    - child\n  - C\n- D')
  expect(nested.selection.main.anchor).toBe(nested.doc.toString().indexOf('- D'))
  const restored = changeIndent(nested, true)
  expect(restored.doc.toString()).toBe(source)
  expect(restored.selection.eq(state.selection)).toBe(true)
})

it('keeps quote markers in place', () => {
  const source = '> - Parent\n> - Child'
  const nested = changeIndent(editor(source, source.length))
  expect(nested.doc.toString()).toBe('> - Parent\n>   - Child')
  expect(indentList(editor(nested.doc.toString(), 0), true)).toBeUndefined()
  expect(changeIndent(nested, true).doc.toString()).toBe(source)
})

it('moves a quoted block inside the item without changing its text', () => {
  const source = '- Parent\n- Child\n  > Quote'
  const nested = changeIndent(editor(source, source.indexOf('Child')))
  expect(nested.doc.toString()).toBe('- Parent\n  - Child\n    > Quote')
  expect(changeIndent(nested, true).doc.toString()).toBe(source)
})

it('leaves plain text, literal code, and unsupported nesting unchanged', () => {
  for (const source of ['Plain', '- First', '~~~\n- A\n- B', '    - A\n    - B']) {
    const state = editor(source, source.length)
    expect(indentList(state, false)).toBeUndefined()
    expect(indentList(state, true)).toBeUndefined()
  }
})
