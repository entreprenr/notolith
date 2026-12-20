export type PdfText = {
  text: string
  left: number
  width: number
  top: number
  bottom: number
  size: number
  bold: boolean
  italic: boolean
  strike: boolean
  code: boolean
  symbol: boolean
  color: [number, number, number]
}

type Band = { top: number; bottom: number; keepNext?: boolean }

function lineEnd(range: Range, node: Text, start: number, end: number) {
  range.setStart(node, start)
  let high = Math.min(start + 128, end)
  range.setEnd(node, high)
  while (range.getClientRects().length < 2) {
    if (high === end) return end
    high = Math.min(end, high + (high - start))
    range.setEnd(node, high)
  }
  const firstBottom = range.getClientRects()[0].bottom
  let low = start + 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    range.setEnd(node, middle)
    if (range.getBoundingClientRect().bottom <= firstBottom + 0.5) low = middle
    else high = middle - 1
  }
  return low
}

function textLines(node: Text, origin: DOMRect, range: Range, lines: PdfText[]) {
  const parent = node.parentElement!
  const style = getComputedStyle(parent)
  const [red, green, blue] = style.color.match(/\d+/g)!.map(Number)
  const code = !!parent.closest('code, pre')
  const strike = !!parent.closest(
    'del, .taskLabel:has(> input:checked), p:has(> input:checked), li:has(> input:checked)',
  )
  const preserve = style.whiteSpace.startsWith('pre')
  for (const match of node.data.matchAll(/[^\n]+/g)) {
    let start = match.index!
    const end = start + match[0].length
    while (start < end) {
      const next = lineEnd(range, node, start, end)
      range.setEnd(node, next)
      const rect = range.getBoundingClientRect()
      const text = node.data.slice(start, next)
      if (rect.width && text.trim()) {
        lines.push({
          text: preserve ? text.replaceAll('\t', '    ') : text.replace(/\s+/g, ' '),
          left: rect.left - origin.left,
          width: rect.width,
          top: rect.top - origin.top,
          bottom: rect.bottom - origin.top,
          size: parseFloat(style.fontSize),
          bold: Number(style.fontWeight) >= 600,
          italic: style.fontStyle === 'italic',
          strike,
          code,
          symbol: parent.classList.contains('printSymbol'),
          color: [red, green, blue],
        })
      }
      start = next
    }
  }
}

export function measureNote(sheet: HTMLElement, pageHeight: number) {
  const origin = sheet.getBoundingClientRect()
  const text: PdfText[] = []
  const range = document.createRange()
  const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (node.data.trim()) textLines(node, origin, range, text)
  }
  const bands: Band[] = text.map(({ top, bottom }) => ({ top, bottom }))
  const artwork: Band[] = []
  const headings = 'h1,h2,h3,h4,h5,h6,dt'
  const graphics = '.printTags,dl,img,input,hr,table,pre,code,blockquote,.embed,.link,.printSymbol'
  for (const element of sheet.querySelectorAll([headings, graphics, 'tr,svg'].join(','))) {
    const rect = element.getBoundingClientRect()
    if (!rect.height) continue
    const bounds = { top: rect.top - origin.top, bottom: rect.bottom - origin.top }
    if (element.matches(graphics)) artwork.push(bounds)
    const maximum = element.matches('pre') ? pageHeight / 4 : pageHeight
    if (rect.height <= maximum && element.matches(headings + ',img,svg,input,hr,tr,pre'))
      bands.push({ ...bounds, keepNext: element.matches(headings) })
  }
  return { text, artwork, pages: paginate(bands, sheet.scrollHeight, pageHeight) }
}

export function paginate(bands: Band[], height: number, pageHeight: number) {
  const rows: Band[] = []
  for (const band of bands.sort((first, second) => first.top - second.top)) {
    const row = rows.at(-1)
    if (row && band.top < row.bottom) {
      row.bottom = Math.max(row.bottom, band.bottom)
      row.keepNext ||= band.keepNext
    } else rows.push({ ...band })
  }

  const pages: { top: number; bottom: number }[] = []
  let top = 0
  for (const [index, row] of rows.entries()) {
    const next = rows[index + 1]
    const bottom = row.keepNext && next && next.bottom - row.top <= pageHeight ? next.bottom : row.bottom
    if (bottom <= top + pageHeight) continue
    const previous = rows[index - 1]
    const gap = previous ? Math.round((previous.bottom + row.top) / 2) : 0
    if (previous && gap > top) {
      pages.push({ top, bottom: Math.min(top + pageHeight, gap) })
      top = Math.max(gap, Math.ceil(bottom - pageHeight))
    }
  }
  pages.push({ top, bottom: Math.min(top + pageHeight, height) })
  return pages
}
