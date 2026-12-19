import { isMap, isScalar, isSeq, parseDocument, Scalar, stringify } from 'yaml'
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

function replaceTagValues(text: string, changes: Map<string, string>) {
  const { document, invalid, bom, header } = front(text)
  if (invalid) throw Error('Invalid YAML')
  const tags = document.get('tags', true)
  const items = isSeq(tags) ? tags.items : [tags]
  const offset = bom.length + header.indexOf('\n') + 1
  for (const item of [...items].reverse()) {
    if (!isScalar(item) || !item.range) continue
    const next = changes.get(String(item.value))
    if (!next) continue
    const start = offset + item.range[0]
    const end = offset + item.range[1]
    const scalar = new Scalar(next)
    if (item.type === Scalar.QUOTE_SINGLE || item.type === Scalar.QUOTE_DOUBLE) scalar.type = item.type
    const value = stringify(scalar, { collectionStyle: 'flow', lineWidth: 0 }).trimEnd()
    const ending = text.slice(start, end).match(/(?:\r?\n)+$/)?.[0] ?? ''
    text = text.slice(0, start) + value + ending + text.slice(end)
  }
  return text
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
  const folder = parent(path)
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
  return note.tags.some(matches)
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
  path: string
  folders: string[]
  notes: string[]
  directNotes: string[]
}

export type PathRename = { from: string; to: string }

export function folderRenames(from: string, to: string) {
  if (from.split('/').length !== to.split('/').length) return [{ from, to }]
  const renames: PathRename[] = []
  while (from !== to) {
    if (name(from) !== name(to)) renames.push({ from, to })
    from = parent(from)
    to = parent(to)
  }
  return renames
}

export function renamedPath(path: string, renames: PathRename[]) {
  const match = renames.find(({ from }) => path.startsWith(from + '/'))
  return match ? match.to + path.slice(match.from.length) : path
}

export function renamedTag(tag: string, renames: PathRename[]) {
  const match = renames.find(({ from }) => under(tag, from))
  if (!match) return tag
  const suffix = clean(tag).split('/').slice(match.from.split('/').length)
  return (tag.startsWith('#') ? '#' : '') + [match.to, ...suffix].join('/')
}

export function renameTags(note: Note, renames: PathRename[], text = note.text) {
  const changes = new Map<string, string>()
  for (const tag of note.manual) {
    const next = renamedTag(tag, renames)
    if (next !== tag) changes.set(tag, next)
  }
  return changes.size ? replaceTagValues(text, changes) : text
}

export function canonicalTag(tree: Map<string, Branch>, value: string) {
  const tag = clean(value)
  if (!validTag(tag)) return tag
  let path = ''
  for (const part of tag.split('/')) {
    const next = join(path, part)
    path = tree.get(key(next))?.path ?? next
  }
  return path
}

export function tagChoices(
  tree: Map<string, Branch>,
  existing: string[],
  folder: string,
  input: string,
) {
  const assigned = distinct([folder, ...existing.map(clean)])
  const assignedKeys = new Set(assigned.map(key))
  const query = key(input)
  const choices: { value: string; folder: boolean }[] = []
  for (const [id, branch] of tree) {
    if (!id.includes(query)) continue
    const value = assignedKeys.has(id) ? branch.path + '/' : branch.path
    choices.push({ value, folder: !!branch.folders.length })
  }
  for (const tag of assigned) {
    if (!tree.has(key(tag)) && key(tag).includes(query))
      choices.push({ value: tag + '/', folder: tag === folder })
  }
  return choices
}

export function branches(notes: Note[], directories: string[]) {
  const tree = new Map<string, Branch>()
  function register(path: string, note?: string) {
    let prefix = ''
    for (const part of path.split('/')) {
      prefix = join(prefix, part)
      const id = key(prefix)
      let branch = tree.get(id)
      if (!branch) {
        branch = { path: prefix, folders: [], notes: [], directNotes: [] }
        tree.set(id, branch)
      }
      prefix = branch.path
      if (note && branch.notes.at(-1) !== note) branch.notes.push(note)
    }
    const branch = tree.get(key(path))!
    if (note && branch.directNotes.at(-1) !== note) branch.directNotes.push(note)
    return branch
  }
  for (const directory of directories) register(directory).folders.push(directory)
  for (const note of notes) {
    for (const tag of note.tags) register(tag, note.path)
  }
  return tree
}

export function childBranches(tree: Map<string, Branch>, prefix: string) {
  const parentKey = key(prefix)
  return [...tree.values()]
    .filter((item) => key(parent(item.path)) === parentKey)
    .sort((a, b) => a.path.localeCompare(b.path))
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
