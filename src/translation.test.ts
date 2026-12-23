import { EditorSelection, EditorState } from '@codemirror/state'
import { history, undo, undoDepth } from '@codemirror/commands'
import { expect, test } from 'vitest'
import { parseNote } from './model'
import { translationEdit, translationSource, type TranslationRequest } from './translation'

test('translates a backwards multiline selection in editor coordinates and preserves its margins', () => {
  const note = parseNote('A.md', '\uFEFF---\r\ntags: [Test]\r\n---\r\n\r\n🌍\r\n  Hi\r\nthere!  \r\nEnd')
  let state = EditorState.create({ doc: note.body, extensions: [history()] })
  const selection = EditorSelection.range(state.doc.line(4).from, state.doc.line(2).from)
  const request: TranslationRequest = { note, selection, language: 'German' }
  expect(translationSource(request)).toBe('  Hi\r\nthere!  \r\n')
  const answer = '```json\n' + JSON.stringify({ translation: ' Hallo\r\n$&!\n' }) + '\n```'
  const change = translationEdit(request, answer)!
  state = state.update(change).state
  expect(state.doc.toString()).toBe('🌍\n  Hallo\n$&!  \nEnd')
  expect(undoDepth(state)).toBe(1)
  undo({ state, dispatch: (transaction) => (state = transaction.state) })
  expect(state.doc.toString()).toBe('🌍\n  Hi\nthere!  \nEnd')
})

const request: TranslationRequest = { note: parseNote('A.md', 'Hello\n'), language: 'English' }

test('skips an unchanged translation without adding an undo step', () => {
  expect(translationEdit(request, '{"translation":"Hello"}')).toBeUndefined()
})

test.each([
  'incomplete',
  '{"translation":"unfinished',
  'null',
  '[]',
  '{"translation":42}',
  '{"translation":"   "}',
  '{"translation":"Hi","extra":true}',
  '{"translation":"---\\ntags: [Other]\\n---\\nHi"}',
])('rejects unsafe or malformed translation replies: %s', (reply) => {
  expect(() => translationEdit(request, reply)).toThrow(/invalid translation/)
})
