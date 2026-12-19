import { isMap, isScalar, isSeq, parseDocument, Scalar } from 'yaml'
import { splitNoteText } from './noteText'

export type Info = { created: number | null; modified: number | null; size: number }
export type Inventory = { notes: number; folders: number; others: number; revision: string }
export type Snapshot = {
  notes: Record<string, Info & { text: string }>
  attachments: Record<string, Info>
  folders: Record<string, Inventory>
  errors: string[]
}
export type Preferences = {
  theme: string
  mode: string
  links: { name: string; url: string }[]
  properties: string[]
  recent: string[]
  marks: string[]
  home: string
  positions: Record<string, number>
  ai: boolean
  provider: string
  servers: Server[]
  history: Message[]
  question: string
}
export type Server = {
  name: string
  url: string
  enabled: boolean
  oauth?: boolean
  reconnect?: boolean
}
export type McpCall = { server: string; tool: string; success: boolean; preview: string }
export type Message = { question: string; answer: string; sources: string[]; calls?: McpCall[] }
export function defaults(): Preferences {
  return {
    theme: 'modern',
    mode: 'light',
    links: [],
    properties: ['Author', 'Source'],
    recent: [],
    marks: [],
    home: '',
    positions: {},
    ai: false,
    provider: '',
    servers: [],
    history: [],
    question: '',
  }
}
export const parent = (path: string) => path.split('/').slice(0, -1).join('/')
export const name = (path: string) => path.split(/[\\/]/).at(-1) || path
export const title = (path: string) => name(path).replace(/\.md$/i, '')
export const join = (folder: string, file: string) => (folder ? folder + '/' + file : file)
export const clean = (tag: string) =>
  tag
    .trim()
    .replace(/^#+/, '')
    .split('/')
    .map((part) => part.trim())
    .join('/')
export const key = (tag: string) => clean(tag).normalize().toLowerCase()
export const under = (tag: string, base: string) =>
  key(tag) === key(base) || key(tag).startsWith(key(base) + '/')
export const inDotFolder = (path: string) =>
  parent(path)
    .split('/')
    .some((part) => part.startsWith('.'))
export const validPath = (path: string) =>
  !inDotFolder(path) &&
  path
    .split('/')
    .every(
      (part) =>
        !!part.trim() &&
        !/[\\:*?"<>|\x00-\x1F]|[. ]$/.test(part) &&
        !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part),
    ) &&
  !/^attachments(\/|$)/i.test(path)
export const validTag = (tag: string) =>
  !!tag && tag.split('/').every(Boolean) && !/[#,\[\]\n]/.test(tag)
export function folderTag(path: string) {
  return path
    .split('/')
    .map((part) => {
      const words = part.trim().split(/\s+/u)
      return words.length === 1
        ? words[0]
        : words.map((word) => word.replace(/^./u, (first) => first.toUpperCase())).join('')
    })
    .join('/')
}
export function reordered<Item>(items: Item[], from: number, to: number) {
  const result = [...items]
  result.splice(from, 1)
  result.splice(to, 0, items[from])
  return result
}

export function distinct(values: string[]) {
  const seen = new Set<string>()
  return values.filter((value) => {
    if (!value || seen.has(key(value))) return false
    seen.add(key(value))
    return true
  })
}
export function front(text: string) {
  const { bom, raw, header, newline, yaml, body } = splitNoteText(text)
  const document = parseDocument(yaml, { schema: 'core', prettyErrors: false })
  const invalid = !!(
    document.errors.length ||
    (document.contents && !isMap(document.contents)) ||
    (!header && /^---[ \t]*\r?\n/.test(raw))
  )
  return { bom, newline, document, invalid, header, body }
}
export function metadata(text: string, field: string, value: string | string[] | null) {
  const { document, bom, newline, invalid, body } = front(text)
  if (invalid) throw Error('Invalid YAML')
  if (value === null || !value.length) document.delete(field)
  else if (typeof value === 'string') {
    const previous = document.get(field, true)
    const scalar = new Scalar(value)
    if (isScalar(previous)) {
      scalar.comment = previous.comment
      scalar.commentBefore = previous.commentBefore
      scalar.spaceBefore = previous.spaceBefore
    }
    scalar.type = Scalar.QUOTE_DOUBLE
    document.set(field, scalar)
  } else {
    const previous = document.get(field, true)
    if (isSeq(previous)) {
      const items = previous.items
      previous.items = value.map(
        (tag) => items.find((item) => isScalar(item) && item.value === tag) ?? document.createNode(tag),
      )
    } else document.set(field, value)
  }
  if (
    !document.contents ||
    (isMap(document.contents) &&
      !document.contents.items.length &&
      !document.commentBefore &&
      !document.comment)
  )
    return bom + body
  const content = document.toString({ lineWidth: 0 }).replace(/\n/g, newline)
  return bom + '---' + newline + content + '---' + newline + newline + body
}
export function parseNote(path: string, text: string) {
  const { document, body, invalid, bom, header, newline } = front(text)
  const properties: Record<string, string> = Object.create(null)
  const structured = new Set<string>()
  const list = (field: string) => {
    const node = document.get(field, true)
    return (isSeq(node) ? node.items : [node])
      .filter(isScalar)
      .map((item) => String(item.value ?? ''))
      .filter(Boolean)
  }
  if (isMap(document.contents))
    for (const pair of document.contents.items) {
      const field = String(pair.key)
      if (field === 'tags') continue
      if (!isScalar(pair.value)) structured.add(field)
      properties[field] = isScalar(pair.value) ? String(pair.value.value ?? '') : String(pair.value)
    }
  const manual = list('tags')
  const folder = folderTag(parent(path))
  return {
    path,
    text,
    folder,
    manual,
    tags: distinct([folder, ...manual.map(clean)]),
    aliases: list('aliases'),
    properties,
    structured,
    invalid,
    body,
    prefix: bom + header,
    newline,
  }
}
export type Note = ReturnType<typeof parseNote>

export function orderedProperties(note: Note, order: string[], editing = '') {
  const remaining = new Set(Object.keys(note.properties))
  if (editing) remaining.add(editing)
  const configured = order.filter((field) => remaining.delete(field))
  return [...configured, ...remaining]
}

function matchesBranch(note: Note, query: string) {
  if (!query || query === '/') return false
  function matches(path: string) {
    const normalized = key(path)
    if (query.endsWith('/')) return ('/' + normalized + '/').includes('/' + query)
    return normalized.includes(query)
  }
  return matches(parent(note.path)) || note.tags.some(matches)
}

export function searchNotes(
  notes: Note[],
  query: string,
  indexedPaths: string[],
  mode: 'everything' | 'filenames' | 'contents' = 'everything',
) {
  const needle = query.toLowerCase()
  const branchQuery = mode === 'everything' ? key(query) : ''
  const branchMatches: Note[] = []
  const directMatches: Note[] = []
  for (const note of notes) {
    const inBranch = matchesBranch(note, branchQuery)
    const content = inBranch ? note.body : note.text
    if (inBranch && branchQuery.endsWith('/')) branchMatches.push(note)
    else if (
      (mode !== 'contents' && name(note.path).toLowerCase().includes(needle)) ||
      (mode !== 'filenames' && content.toLowerCase().includes(needle))
    )
      directMatches.push(note)
    else if (inBranch) branchMatches.push(note)
  }
  const ranked = rankSearchResults(directMatches, mode === 'contents' ? '' : query, indexedPaths)
  return branchQuery.endsWith('/') ? [...branchMatches, ...ranked] : [...ranked, ...branchMatches]
}

function rankSearchResults(matches: Note[], query: string, indexedPaths: string[]) {
  const needle = query.toLowerCase()
  const indexed = new Set(indexedPaths)
  const exactTitleMatches: Note[] = []
  const titlePrefixMatches: Note[] = []
  const partialTitleMatches: Note[] = []
  const indexedMatches: Note[] = []
  const remaining: Note[] = []
  for (const note of matches) {
    const noteTitle = needle ? title(note.path).toLowerCase() : undefined
    if (noteTitle === needle) exactTitleMatches.push(note)
    else if (noteTitle?.startsWith(needle)) titlePrefixMatches.push(note)
    else if (noteTitle?.includes(needle)) partialTitleMatches.push(note)
    else if (indexed.has(note.path)) indexedMatches.push(note)
    else remaining.push(note)
  }
  return [
    ...exactTitleMatches,
    ...titlePrefixMatches,
    ...partialTitleMatches,
    ...indexedMatches,
    ...remaining,
  ]
}
type Branch = {
  tag: string
  folders: string[]
  notes: string[]
  directNotes: string[]
}

export function branches(notes: Note[], directories: string[]) {
  const result = new Map<string, Branch>()
  function register(tag: string, path?: string) {
    let prefix = ''
    for (const part of tag.split('/')) {
      prefix = join(prefix, part)
      if (!result.has(key(prefix)))
        result.set(key(prefix), { tag: prefix, folders: [], notes: [], directNotes: [] })
      const branch = result.get(key(prefix))!
      if (path && !branch.notes.includes(path)) branch.notes.push(path)
    }
    return result.get(key(tag))!
  }
  for (const directory of directories) register(folderTag(directory)).folders.push(directory)
  for (const note of notes) {
    for (const tag of note.tags) register(tag, note.path).directNotes.push(note.path)
  }
  return result
}
export function childBranches(tree: Map<string, Branch>, prefix: string) {
  const parentKey = key(prefix)
  return [...tree.values()]
    .filter((item) => key(parent(item.tag)) === parentKey)
    .sort((a, b) => a.tag.localeCompare(b.tag))
}
export function recent(order: string[], paths: string[]) {
  return [...new Set(order)].filter((path) => paths.includes(path)).slice(0, 10)
}
export function webAddress(value: string) {
  try {
    const url = new URL(value)
    return (
      /^https?:\/\/[^/\s]/i.test(value) &&
      !!url.hostname &&
      !url.username &&
      !url.password &&
      !/\s/.test(value)
    )
  } catch {
    return false
  }
}

export function serverAddress(value: string) {
  if (/^stdio:[a-zA-Z0-9-]+$/.test(value)) return value
  if (!webAddress(value) || value.includes('#')) return
  const url = new URL(value)
  if (url.protocol === 'https:' || url.hostname === 'localhost') return url.href
}
