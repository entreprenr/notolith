import { Marked, type Token } from 'marked'
import DOMPurify from 'dompurify'
import { invoke } from '@tauri-apps/api/core'
import { anchorRange, displayLabel, links, resolve, type Link } from './links'
import { current, dialog, files, notice, openNote, state, t } from './store'
import { parent, validPath, webAddress, key } from './model'
import { external } from './commands'
import { highlightPreview } from './codeHighlight'

export function image(path: string) {
  return /\.(png|gif|jpe?g|webp|avif|bmp|svg)$/i.test(path)
}
export function openFile(path: string, page = 1) {
  if (image(path) || /\.(txt|pdf)$/i.test(path)) dialog('viewer', { path, page })
  else void invoke('show_file', { root: state().root, path, open: true }).catch(notice)
}
export async function loadImage(element: HTMLImageElement, path: string, imageLifetime?: AbortSignal) {
  const bytes = await invoke<ArrayBuffer>('attachment', { root: state().root, path })
  if (imageLifetime?.aborted) return
  const type = path.split('.').at(-1)!.toLowerCase().replace('jpg', 'jpeg').replace('svg', 'svg+xml')
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/' + type }))
  const release = () => URL.revokeObjectURL(url)
  if (imageLifetime) imageLifetime.addEventListener('abort', release, { once: true })
  else element.onload = element.onerror = release
  element.src = url
}
export function validNoteTarget(path: string) {
  return validPath(path) && (!/\.[^.\/]+$/.test(path) || /\.md$/i.test(path))
}

export function addLinkedNote(link: Link, source: string, offset: number, restoreFocus?: () => void) {
  const note = current(source)
  if (!note) return notice('Missing file')
  dialog('add', {
    directory: parent(source),
    restoreFocus,
    wikilink: { source: note, link, offset },
  })
}

async function follow(link: Link, source: string, offset: number) {
  if (webAddress(link.path))
    return external(link.path + (link.anchors.length ? '#' + link.anchors.join('#') : ''))
  const path = resolve(link, source, files())
  if (!path) {
    const suffix = key(link.path.replace(/\.md$/i, ''))
    if (files().some((file) => key(file.replace(/\.md$/i, '')).endsWith('/' + suffix)))
      return notice('Ambiguous path')
    if (!link.wiki || !validNoteTarget(link.path)) return notice('Missing file')
    return addLinkedNote(link, source, offset)
  }
  const note = current(path)
  if (!note) return openFile(path, Number(link.anchors[0]?.replace('page=', '')) || 1)
  openNote(path)
  if (link.anchors.length) {
    const range = anchorRange(note.body, link.anchors)
    if (range) jump(range.from)
    else notice('Missing heading or block')
  }
}
export function jump(offset: number) {
  requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('heading', { detail: offset })))
}
type RenderOptions = {
  visited: string[]
  offset: () => number
  imageLifetime?: AbortSignal
  onLink?: (button: HTMLButtonElement, link: Link) => void
}

function renderLink(
  link: Link,
  source: string,
  { visited, offset, imageLifetime, onLink }: RenderOptions,
) {
  const path = resolve(link, source, files())
  const note = current(path)
  if (link.embed && note && !visited.includes(note.path) && visited.length < 5) {
    const range = anchorRange(note.body, link.anchors)
    if (range) {
      const block = document.createElement('span')
      block.className = 'embed'
      block.append(
        renderMarkdown(note.body.replaceAll('\r\n', '\n').slice(range.from, range.to), note.path, {
          visited: [...visited, note.path],
          offset: () => range.from,
          imageLifetime,
        }),
      )
      return block
    }
  }
  const button = document.createElement('button')
  button.className = 'link' + (!path && !webAddress(link.path) ? ' missing' : '')
  button.title = link.path
  button.onclick = () => void follow(link, source, offset()).catch(notice)
  if (link.embed && path && image(path)) {
    const element = new Image()
    const width = Number(link.label)
    element.alt = link.label && !(width > 0) ? displayLabel(link.label) : link.path
    if (width > 0) element.width = width
    button.append(element)
    void loadImage(element, path, imageLifetime).catch(notice)
  } else
    button.textContent = link.label
      ? displayLabel(link.label)
      : link.path + (link.anchors.length ? '#' + link.anchors.join('#') : '')
  onLink?.(button, link)
  return button
}

const noteParser = new Marked({ breaks: true })

export function noteBlocks(source: string) {
  return noteParser.lexer(source).flatMap((token) => {
    if (token.type !== 'list' || !token.loose) return [token]

    // Only blanks between sibling items split a list. Reparse each part to drop loose-list paragraphs.
    const blocks: Token[] = []
    let start = 0
    let end = 0
    for (const item of token.items) {
      end += item.raw.length
      if (!/\n[ \t]*\n$/.test(item.raw)) continue
      blocks.push(...noteParser.lexer(token.raw.slice(start, end)))
      start = end
    }
    if (!start) return [token]
    return blocks.concat(noteParser.lexer(token.raw.slice(start)))
  })
}

const answerParser = new Marked({
  renderer: {
    html: () => '',
    image({ tokens }) {
      return this.parser.parseInline(tokens)
    },
  },
})

export function renderAnswer(markdown: string) {
  const html = answerParser.parse(markdown, { async: false, breaks: true })
  const container = sanitizedMarkdown(html)
  configureTasks(container)
  return container
}

const codeHighlights = new WeakMap<HTMLElement, Promise<void>>()

export function waitForCodeHighlights(container: HTMLElement) {
  const blocks = container.querySelectorAll<HTMLElement>('pre > code')
  return Promise.all(Array.from(blocks, (block) => codeHighlights.get(block)))
}

function sanitizedMarkdown(html: string, highlight = false) {
  const container = document.createElement('div')
  container.className = 'rendered'
  container.innerHTML = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'p',
      'br',
      'pre',
      'code',
      'strong',
      'em',
      'del',
      'blockquote',
      'ol',
      'ul',
      'li',
      'input',
      'table',
      'thead',
      'tbody',
      'tr',
      'td',
      'th',
      'hr',
      'a',
    ],
    ALLOWED_ATTR: ['type', 'disabled', 'checked', 'start', 'href', 'align'],
    ADD_ATTR: (attribute, tag) => highlight && tag === 'code' && attribute === 'class',
    ALLOW_DATA_ATTR: false,
  })
  for (const code of container.querySelectorAll<HTMLElement>('code[class]')) {
    const language = /^language-(\S+)$/.exec(code.className)?.[1]
    code.removeAttribute('class')
    if (language && code.parentElement?.matches('pre'))
      codeHighlights.set(code, highlightPreview(code, language))
  }
  for (const anchor of container.querySelectorAll('a')) {
    const url = anchor.getAttribute('href') || ''
    if (!webAddress(url)) {
      anchor.replaceWith(...anchor.childNodes)
      continue
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'link'
    button.title = url
    button.append(...anchor.childNodes)
    button.onclick = () => external(url)
    anchor.replaceWith(button)
  }
  return container
}

function configureTasks(container: HTMLElement) {
  container.querySelectorAll('input').forEach((input) => {
    if (input.type !== 'checkbox') {
      input.remove()
      return
    }
    input.disabled = true
    const parent = input.parentElement!
    const nested = parent.matches('li') && parent.querySelector(':scope > :is(ul, ol)')
    if (nested) {
      const label = document.createElement('span')
      label.className = 'taskLabel'
      parent.insertBefore(label, input)
      while (label.nextSibling && label.nextSibling !== nested) label.append(label.nextSibling)
    }
    input.setAttribute('aria-label', input.parentElement?.textContent || t('Task'))
  })
}

export function renderMarkdown(
  markdown: string,
  path: string,
  { visited = [path], offset = () => 0, imageLifetime, onLink }: Partial<RenderOptions> = {},
) {
  const options = { visited, offset, imageLifetime, onLink }
  markdown = markdown.replaceAll('\r\n', '\n')
  const found = links(markdown)
  let cursor = 0
  const marker = crypto.randomUUID().replaceAll('-', '')
  const source =
    found
      .map((link, index) => {
        const position = link.offset
        const prefix = markdown.slice(cursor, position)
        cursor = position + link.raw.length
        return prefix + marker + index + 'X'
      })
      .join('') + markdown.slice(cursor)
  const html = noteParser.parser(noteBlocks(source))
  const container = sanitizedMarkdown(html, true)
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  for (const node of nodes) {
    const parts = node.data.split(new RegExp(marker + '(\\d+)X', 'g'))
    if (parts.length > 1)
      node.replaceWith(
        ...parts.map((part, index) =>
          index % 2 ? renderLink(found[Number(part)], path, options) : part,
        ),
      )
  }
  configureTasks(container)
  return container
}
