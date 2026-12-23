import { marked } from 'marked'
import { join, key, name, parent, title, type Note } from './model'

export function withoutCode(source: string) {
  return source.replace(
    /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[ \t]*\r?$|(?![\s\S]))|^(?:\t| {4}).*$|(`+)[^\n]*?\2/gm,
    (value) => value.replace(/[^\n]/g, ' '),
  )
}
export function links(source: string) {
  const matches = withoutCode(source).matchAll(
    /!?\[\[([^\]\n]+)\]\]|!?\[([^\]\n]*)\]\((<[^>]+>|[^()\n]+)\)/g,
  )
  return Array.from(matches, (match) => {
    const wiki = !!match[1]
    const [target, label] = wiki ? match[1].split('|') : [match[3].replace(/^<|>$/g, ''), match[2]]
    const [path, ...anchors] = target.split('#')
    const start =
      match.index! + match[0].indexOf(wiki ? '[[' : '](') + 2 + Number(!wiki && match[3].startsWith('<'))
    return {
      offset: match.index!,
      raw: match[0],
      path,
      label,
      anchors,
      wiki,
      embed: match[0].startsWith('!'),
      start,
      end: start + path.length,
    }
  })
}
export type Link = ReturnType<typeof links>[number]
export function resolve(link: Pick<Link, 'path' | 'wiki'>, source: string, files: string[]) {
  let target = link.path.trim()
  if (!target) return source
  if (/^([a-z]+:|\/\/)/i.test(target)) return
  try {
    if (!link.wiki) target = decodeURIComponent(target)
  } catch {
    return
  }
  const parts: string[] = []
  for (const part of (target.startsWith('/') ? target : join(parent(source), target)).split('/')) {
    if (part === '..') {
      if (!parts.length) return
      parts.pop()
    } else if (part && part !== '.') parts.push(part)
  }
  const candidates = [parts.join('/'), target.replace(/^\//, '')]
  if (link.wiki && !target.startsWith('.')) candidates.reverse()
  const matches = (file: string, value: string) =>
    key(file) === key(value) || (!file.startsWith('Attachments/') && key(file) === key(value + '.md'))
  for (const candidate of candidates) {
    const exact = files.filter((file) => matches(file, candidate))
    if (exact.length === 1) return exact[0]
  }
  if (!link.wiki) return
  const alternatives = files.filter((file) =>
    matches(file.split('/').slice(-target.split('/').length).join('/'), target),
  )
  if (alternatives.length === 1) return alternatives[0]
}
export function attachmentLink(
  path: string,
  source: string,
  files: string[],
  selected: string,
  embed: boolean,
) {
  const filename = name(path)
  const target = resolve({ path: filename, wiki: true }, source, files) === path ? filename : path
  const prefix = embed ? '!' : ''
  if (/[#\]`|\r\n]/.test(target)) {
    const label = linkLabel(selected || filename, embed)
    return `${prefix}[${label}](${markdownPath(relative(source, path))})`
  }
  const label = selected ? '|' + linkLabel(selected, embed) : ''
  return `${prefix}[[${target}${label}]]`
}

export function linkLabel(text: string, image = false) {
  const encode = (character: string) => `&#${character.charCodeAt(0)};`
  const label = text.replace(/[\[\]|`\n]|&(?=#\d+;)/g, encode)
  // A positive number after the pipe normally sets an image's width.
  return image && Number(label) > 0 ? label.replace(/\S/, encode) : label
}

export function displayLabel(label: string) {
  return label.replace(/&#(\d{1,5});/g, (_, value) => String.fromCodePoint(Number(value)))
}

export function webLink(url: string, selection: string) {
  const target = url.replaceAll('<', '%3C').replaceAll('>', '%3E')
  return `[${linkLabel(selection)}](${/[()]/.test(target) ? '<' + target + '>' : target})`
}

export function shortest(path: string, files: string[]) {
  const parts = path.replace(/\.md$/i, '').split('/')
  for (let count = 1; count < parts.length; count++) {
    const suffix = parts.slice(-count).join('/')
    if (
      files.filter(
        (file) => key(file.replace(/\.md$/i, '').split('/').slice(-count).join('/')) === key(suffix),
      ).length === 1
    )
      return suffix
  }
  return parts.join('/')
}
function originalOffset(body: string, position: number) {
  for (const newline of body.matchAll(/\r\n/g)) {
    if (newline.index >= position) break
    position++
  }
  return position
}

export function retargetWikilink(note: Note, link: Link, offset: number, path: string, files: string[]) {
  const position = originalOffset(note.body, offset + link.offset)
  if (!note.body.startsWith(link.raw, position)) return
  const updated = [...files, path]
  const keepTarget = title(link.path) === title(path) && resolve(link, note.path, updated) === path
  const reference = keepTarget
    ? link.path
    : shortest(path, updated) + (/\.md$/i.test(link.path) ? '.md' : '')
  const start = position + link.start - link.offset
  const rest = note.body.slice(start + link.path.length)
  const closing = link.raw.endsWith(']]') || rest.startsWith(']]') ? '' : ']]'
  return note.prefix + note.body.slice(0, start) + reference + closing + rest
}

function relative(source: string, target: string) {
  const from = source.split('/').slice(0, -1),
    to = target.split('/')
  while (from.length && from[0] === to[0]) {
    from.shift()
    to.shift()
  }
  return '../'.repeat(from.length) + to.join('/')
}

function markdownPath(path: string) {
  return encodeURI(path).replaceAll('#', '%23').replaceAll('(', '%28').replaceAll(')', '%29')
}

function attachmentReference(link: Link, path: string, source: string, files: string[]) {
  const prefix = link.path.slice(0, link.path.lastIndexOf('/') + 1)
  const candidate = prefix + (link.wiki ? name(path) : markdownPath(name(path)))
  if (resolve({ path: candidate, wiki: link.wiki }, source, files) === path) return candidate
  return link.wiki ? path : markdownPath(relative(source, path))
}

export function rewrite(note: Note, files: string[], mapping: Map<string, string>) {
  const moved = (path: string) => mapping.get(path) ?? path
  const updated = files.map(moved)
  const source = moved(note.path)
  let body = note.body
  for (const link of links(body).reverse()) {
    const target = resolve(link, note.path, files)
    if (!target || !link.path) continue
    const path = moved(target)
    const attachment = /^attachments\//i.test(path)
    const renamedAttachment = attachment && target !== path
    if (!renamedAttachment && resolve(link, source, updated) === path) continue
    const reference = attachment
      ? attachmentReference(link, path, source, updated)
      : link.wiki
        ? shortest(path, updated) + (/\.md$/i.test(link.path) ? path.slice(-3) : '')
        : markdownPath(relative(source, path))
    body = body.slice(0, link.start) + reference + body.slice(link.end)
  }
  return note.prefix + body
}
export function headings(source: string) {
  let offset = 0
  return marked.lexer(source.replaceAll('\r\n', '\n')).flatMap((token) => {
    const start = offset
    offset += token.raw.length
    if (token.type !== 'heading') return []
    const text = token.text
      .replace(/!?\[\[([^\]|]*\|)?([^\]]+)\]\]/g, '$2')
      .replace(/\[([^\]]*)\]\(.*?\)/g, '$1')
      .replace(/[*`~_]/g, '')
      .trim()
    return text ? [{ start, text, level: token.depth as number }] : []
  })
}
export function anchorRange(body: string, anchors: string[]) {
  const source = body.replaceAll('\r\n', '\n')
  if (anchors[0]?.startsWith('^')) {
    const block = source.split('\n').find((line) => line.trimEnd().endsWith(anchors[0]))
    if (block) return { from: source.indexOf(block), to: source.indexOf(block) + block.length }
    return
  }
  let from = 0,
    to = source.length
  const outline = headings(source)
  for (const anchor of anchors) {
    const heading = outline.find(
      (item) => item.start >= from && item.start < to && key(item.text) === key(anchor),
    )
    if (!heading) return
    from = heading.start
    to = outline.find((item) => item.start > from && item.level <= heading.level)?.start ?? source.length
  }
  return { from, to }
}
export function referenceIndex(notes: Note[], files: string[]) {
  const index = new Map<string, Note[]>()
  for (const note of notes) {
    const targets = new Set(links(note.body).map((link) => resolve(link, note.path, files)))
    for (const path of targets) {
      if (!path || path === note.path) continue
      const sources = index.get(path) ?? []
      sources.push(note)
      index.set(path, sources)
    }
  }
  return index
}
export function references(target: string, notes: Note[], files: string[]) {
  return referenceIndex(notes, files).get(target) ?? []
}
export function folderReferences(directory: string, notes: Note[], files: string[]) {
  const prefix = directory + '/'
  return notes.filter(
    (note) =>
      !note.path.startsWith(prefix) &&
      links(note.body).some((link) => resolve(link, note.path, files)?.startsWith(prefix)),
  )
}
export function label(path: string, files: string[]) {
  return files.filter((file) => name(file) === name(path)).length > 1 ? path : title(path)
}
