import { LanguageDescription, syntaxTree } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { StateEffect, type Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { highlightCode, highlightTree, tagHighlighter, tags } from '@lezer/highlight'

const colors = tagHighlighter([
  { tag: [tags.keyword, tags.tagName], class: 'codeKeyword' },
  { tag: [tags.string, tags.regexp], class: 'codeString' },
  { tag: [tags.number, tags.bool, tags.atom], class: 'codeValue' },
  {
    tag: [tags.typeName, tags.className, tags.function(tags.variableName), tags.propertyName],
    class: 'codeName',
  },
  { tag: tags.comment, class: 'codeComment' },
])

const fenceLanguages = languages.map((language) => ({
  language,
  tag: language.name.toLowerCase().replaceAll(' ', '-'),
  aliases: [...language.alias, ...language.extensions].filter((name) => !name.includes(' ')),
}))

function codeLanguage(info: string) {
  const name = info.trim().split(/\s+/, 1)[0].toLowerCase()
  if (!name) return
  return (
    LanguageDescription.matchLanguageName(languages, name, false) ??
    languages.find((language) => language.extensions.includes(name)) ??
    fenceLanguages.find((entry) => entry.tag === name)?.language
  )
}

export function languageSuggestions(prefix: string) {
  const typed = prefix.toLowerCase()
  const matches = []
  for (const { language, tag, aliases } of fenceLanguages) {
    const match = tag.startsWith(typed)
      ? tag
      : aliases.find((name) => name.startsWith(typed) && codeLanguage(name) === language)
    if (!match) continue
    const value = match === typed ? prefix : match
    const priority = match === typed ? 0 : match === tag ? 1 : 2
    matches.push({ label: language.name, value, priority })
  }
  return matches.sort((a, b) => a.priority - b.priority || a.label.localeCompare(b.label))
}

export async function highlightPreview(element: HTMLElement, info: string) {
  const language = codeLanguage(info)
  if (!language) return
  const support = await language.load().catch(() => null)
  if (!support || !element.isConnected) return
  const code = element.textContent
  const fragment = document.createDocumentFragment()
  highlightCode(
    code,
    support.language.parser.parse(code),
    colors,
    (text, style) => {
      if (!style) return fragment.append(text)
      const token = document.createElement('span')
      token.className = style
      token.textContent = text
      fragment.append(token)
    },
    () => fragment.append('\n'),
  )
  element.replaceChildren(fragment)
}

const languageLoaded = StateEffect.define<null>()

export const highlightSource = ViewPlugin.fromClass(
  class {
    decorations = Decoration.none
    private pending = new Set<LanguageDescription>()
    private destroyed = false

    constructor(view: EditorView) {
      this.build(view)
    }

    update(update: ViewUpdate) {
      if (
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state) ||
        update.transactions.some((transaction) =>
          transaction.effects.some((effect) => effect.is(languageLoaded)),
        )
      )
        this.build(update.view)
    }

    private build(view: EditorView) {
      const marks: Range<Decoration>[] = []
      const { state } = view
      syntaxTree(state).iterate({
        ...view.viewport,
        enter: (node) => {
          if (node.name !== 'FencedCode') return
          const info = node.node.getChild('CodeInfo')
          if (!info || !view.visibleRanges.some((range) => range.from < node.to && range.to > node.from))
            return false
          const textNodes = node.node.getChildren('CodeText')
          if (!textNodes.length) return false
          const language = codeLanguage(state.sliceDoc(info.from, info.to))
          if (!language) return false
          if (!language.support) {
            void this.load(view, language)
            return false
          }
          for (const text of textNodes) {
            const tree = language.support.language.parser.parse(state.sliceDoc(text.from, text.to))
            highlightTree(tree, colors, (from, to, style) => {
              marks.push(Decoration.mark({ class: style }).range(text.from + from, text.from + to))
            })
          }
          return false
        },
      })
      this.decorations = Decoration.set(marks)
    }

    private async load(view: EditorView, language: LanguageDescription) {
      if (this.pending.has(language)) return
      this.pending.add(language)
      const support = await language.load().catch(() => null)
      this.pending.delete(language)
      if (support && !this.destroyed) view.dispatch({ effects: languageLoaded.of(null) })
    }

    destroy() {
      this.destroyed = true
    }
  },
  { decorations: (plugin) => plugin.decorations },
)
