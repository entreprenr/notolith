import { markdownLanguage } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { expect, it } from 'vitest'
import { listItemAt } from './listIndent'
import { moveTask } from './taskDrag'

function drag(source: string, name: string, index: number, { outdent = 0, indent = 0 } = {}) {
  const state = EditorState.create({ doc: source, extensions: [markdownLanguage] })
  const item = listItemAt(state, source.indexOf(name))!
  return moveTask(source, item, { index, outdent, indent })!.apply(state.doc).toString()
}

it('keeps paragraphs, blank lines, trailing spaces and nested lists with the moved task', () => {
  const task = '* [X] Parent  \n\n  Detail\n  * [ ] Child\n    * Note  '
  const others = '* [ ] First\n* [x] Second'
  expect(drag(others + '\n' + task, 'Parent', 0)).toBe(task + '\n' + others)
})

it('preserves numbering and adjusts child indentation across a wider marker', () => {
  const before = '9) [x] Parent\n   - Child\n10) [ ] Other\n    continued\n11) [ ] Last'
  const after = '9) [ ] Other\n   continued\n10) [x] Parent\n    - Child\n11) [ ] Last'
  expect(drag(before, 'Parent', 1)).toBe(after)
  expect(drag(after, 'Parent', 0)).toBe(before)
})

it('reorders and nests a numbered task under a parent with children in one drag', () => {
  const source = '8. [ ] Move\n   - Detail\n9. [X] Parent\n   1. [ ] Existing\n10. [ ] Last'
  const nested = '8. [X] Parent\n   1. [ ] Existing\n   2. [ ] Move\n      - Detail\n9. [ ] Last'
  expect(drag(source, 'Move', 1, { indent: 1 })).toBe(nested)
})

it('promotes a task and its children while leaving siblings with the original parent', () => {
  const source = '- [ ] Parent\n  - [X] Move\n    - Detail\n  - [ ] Stay\n- [ ] Next'
  const promoted = '- [ ] Parent\n  - [ ] Stay\n- [X] Move\n  - Detail\n- [ ] Next'
  expect(drag(source, 'Move', 1, { outdent: 1 })).toBe(promoted)
})

it('moves a child to another parent at the same depth and renumbers both lists', () => {
  const source =
    '1. [ ] New\n   1. [ ] Existing\n2. [ ] Old\n   1. [x] Move\n      - Detail\n   2. [ ] Stay'
  const moved =
    '1. [ ] New\n   1. [ ] Existing\n   2. [x] Move\n      - Detail\n2. [ ] Old\n   1. [ ] Stay'
  expect(drag(source, 'Move', 1, { outdent: 1, indent: 1 })).toBe(moved)
})

it('moves across several levels without disturbing quote markers or sibling tasks', () => {
  const source = '> - [ ] First\n>   - [ ] Second\n> - [ ] Move\n>   continued'
  const nested = '> - [ ] First\n>   - [ ] Second\n>     - [ ] Move\n>       continued'
  expect(drag(source, 'Move', 1, { indent: 2 })).toBe(nested)
  expect(drag(nested, 'Move', 1, { outdent: 2 })).toBe(source)
})
