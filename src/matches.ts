import { withBody } from './noteText'
export type Match = {
  index: number
  value: string
  groups: (string | undefined)[]
  named?: Record<string, string>
}
export type Row = { path: string; before: string; prefix: string; body: string; matches: Match[] }
export type Job = { query: string; regex: boolean; notes: Omit<Row, 'matches'>[] }
export function scan({ query, regex, notes }: Job) {
  if (!query) return []
  const pattern = new RegExp(
    regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    regex ? 'gmu' : 'giu',
  )
  let count = 0
  return notes
    .map((note) => {
      const matches: Match[] = []
      for (const match of note.body.matchAll(pattern)) {
        if (++count > 100000) throw Error('Too many matches. Narrow your search.')
        matches.push({
          index: match.index!,
          value: match[0],
          groups: match.slice(1),
          named: match.groups,
        })
      }
      return { ...note, matches }
    })
    .filter((row) => row.matches.length)
}
export function expansion(match: Match, replacement: string, regex: boolean) {
  if (!regex) return replacement
  return replacement.replace(/\$(\$|&|\d{1,2}|<[^>]+>)/g, (raw, token: string) => {
    if (token === '$') return '$'
    if (token === '&') return match.value
    if (token.startsWith('<')) return match.named ? (match.named[token.slice(1, -1)] ?? '') : raw
    return Number(token) > 0 && Number(token) <= match.groups.length
      ? (match.groups[Number(token) - 1] ?? '')
      : raw
  })
}
export function replace(row: Row, replacement: string, regex: boolean) {
  let cursor = 0
  const after =
    row.matches
      .map((match) => {
        const result = row.body.slice(cursor, match.index) + expansion(match, replacement, regex)
        cursor = match.index + match.value.length
        return result
      })
      .join('') + row.body.slice(cursor)
  return { path: row.path, before: row.before, after: withBody(row.prefix, after) }
}
