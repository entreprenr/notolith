export function splitNoteText(text: string) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const raw = text.slice(bom.length)
  const match = /^---[ \t]*\r?\n([\s\S]*?)^(?:---|\.\.\.)[ \t]*(?:\r?\n(?:[ \t]*\r?\n)?|$)/m.exec(raw)
  const header = match?.index === 0 ? match[0] : ''
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  return { bom, raw, header, newline, yaml: header ? match![1] : '', body: raw.slice(header.length) }
}

export function withBody(prefix: string, body: string) {
  if (!body || !prefix || prefix === '\uFEFF') return prefix + body
  const newline = prefix.includes('\r\n') ? '\r\n' : '\n'
  if (!prefix.endsWith('\n')) return prefix + newline + newline + body
  if (/^[ \t]*\r?\n/.test(body) && !/\n[ \t]*\r?\n$/.test(prefix)) return prefix + newline + body
  return prefix + body
}
