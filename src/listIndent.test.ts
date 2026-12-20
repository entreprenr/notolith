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

it('closes the gap in the outer list and continues an existing nested list', () => {
  const source = '4. Parent\n   1. First\n5. Second\n6. Last\n\nSeparate\n\n8. Other'
  const nested = changeIndent(editor(source, source.indexOf('Second')))
  expect(nested.doc.toString()).toBe(
    '4. Parent\n   1. First\n   2. Second\n5. Last\n\nSeparate\n\n8. Other',
  )
  expect(changeIndent(nested, true).doc.toString()).toBe(source)
})

it('renumbers selected tasks and keeps their punctuation, descendants and selection', () => {
  const source = '10) [ ] Parent\n11) [X] Child\n    continued\n    - Note\n12) Next\n13) Last'
  const state = editor(source, source.indexOf('Next') + 4, source.indexOf('Child'))
  const nested = changeIndent(state)
  expect(nested.doc.toString()).toBe(
    '10) [ ] Parent\n    1) [X] Child\n       continued\n       - Note\n    2) Next\n11) Last',
  )
  expect(nested.selection.main.head).toBe(nested.doc.toString().indexOf('Child'))
  const restored = changeIndent(nested, true)
  expect(restored.doc.toString()).toBe(source)
  expect(restored.selection.eq(state.selection)).toBe(true)
})

it('restarts the children left below an outdented item and adjusts marker widths', () => {
  const source = '9. Parent\n   1. First\n   2. Promote\n   3. Child\n10. Last'
  const promoted = changeIndent(editor(source, source.indexOf('Promote')), true)
  expect(promoted.doc.toString()).toBe('9. Parent\n   1. First\n10. Promote\n    1. Child\n11. Last')
})

it('adjusts the indentation of later items when their numbers change width', () => {
  const source = '8. A\n9. B\n10. C\n    - Note\n    - More'
  const nested = changeIndent(editor(source, source.indexOf('B')))
  expect(nested.doc.toString()).toBe('8. A\n   1. B\n9. C\n   - Note\n   - More')
  expect(changeIndent(nested, true).doc.toString()).toBe(source)
})

it('keeps quote prefixes and independent numbering inside a moved item', () => {
  const source = '> 1. A\n> 2. B\n>    1. C\n>    2. D\n> 3. E'
  const nested = changeIndent(editor(source, source.indexOf('B')))
  expect(nested.doc.toString()).toBe('> 1. A\n>    1. B\n>       1. C\n>       2. D\n> 2. E')
  expect(changeIndent(nested, true).doc.toString()).toBe(source)
})

it('keeps a selection ending at the next marker out of the renumbered sibling', () => {
  const source = '1. First\n2. Second\n3. Third\n4. Fourth'
  const state = editor(source, source.indexOf('2.'), source.indexOf('4.'))
  const nested = changeIndent(state)
  expect(nested.doc.toString()).toBe('1. First\n   1. Second\n   2. Third\n2. Fourth')
  expect(nested.sliceDoc(nested.selection.main.from, nested.selection.main.to)).toBe(
    '1. Second\n   2. Third\n',
  )
  expect(changeIndent(nested, true).doc.toString()).toBe(source)
})

it('does not indent the first item of a separate list under the previous list', () => {
  for (const source of [
    '- First\n\n- [ ] Second',
    '1. First\n  \n- Second',
    '1. First\n\n\n2. Second',
  ]) {
    expect(indentList(editor(source, source.length), false)).toBeUndefined()
  }
})
