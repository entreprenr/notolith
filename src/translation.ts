import { isolateHistory } from '@codemirror/commands'
import type { SelectionRange, TransactionSpec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { Note } from './model'

export const translationLanguages = ['English', 'German', 'French', 'Italian', 'Rumantsch'] as const
export type TranslationLanguage = (typeof translationLanguages)[number]
export type TranslationRequest = {
  note: Note
  selection?: SelectionRange
  language: TranslationLanguage
}

export function noteEditor(path: string) {
  const content = document.querySelector<HTMLElement>('.noteBody .cm-content')
  if (content?.closest<HTMLElement>('[data-path]')?.dataset.path !== path) return
  return EditorView.findFromDOM(content)
}

export function translationSource({ note, selection }: TranslationRequest) {
  if (!selection) return note.body
  return note.body
    .replaceAll('\r\n', '\n')
    .slice(selection.from, selection.to)
    .replaceAll('\n', note.newline)
}

const invalid = 'The AI returned an invalid translation.'
export const translationChanged = 'The note changed. Run translation again.'

function parseTranslation(answer: string) {
  const json = answer.trim().replace(/^```(?:json)?\s*\n([\s\S]*)\n```$/i, '$1')
  let result
  try {
    result = JSON.parse(json)
  } catch {
    throw Error(invalid)
  }
  if (typeof result?.translation !== 'string' || Object.keys(result).length !== 1) throw Error(invalid)
  const text = result.translation.trim().replace(/\r\n?/g, '\n')
  if (!text || text.includes('\0')) throw Error(invalid)
  return text
}

export function translationEdit(
  { note, selection }: TranslationRequest,
  answer: string,
): TransactionSpec | undefined {
  const body = note.body.replaceAll('\r\n', '\n')
  const { from, to } = selection ?? { from: 0, to: body.length }
  const source = body.slice(from, to)
  const translated = parseTranslation(answer)
  const insert = source.replace(source.trim(), () => translated)
  if (insert === source) return
  if (!note.prefix.trim() && /^---[ \t]*\n/.test(body.slice(0, from) + insert + body.slice(to)))
    throw Error(invalid)
  return {
    changes: { from, to, insert },
    selection: selection ? { anchor: from, head: from + insert.length } : { anchor: 0 },
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  }
}
