import { renderMarkdown, waitForCodeHighlights } from './markdown'
import { orderedProperties, title, type Note } from './model'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Tag, Folder } from 'lucide-react'
import type { jsPDF } from 'jspdf'
import { measureNote, type PdfText } from './pdfLayout'
import type { PdfOptions } from './settingsStorage'
import { noteDates, t } from './store'

async function loadFont(pdf: jsPDF, style: 'normal' | 'italic', signal: AbortSignal) {
  const name = style === 'normal' ? 'Lora-Regular.ttf' : 'Lora-Italic.ttf'
  const response = await fetch('/' + name, { signal })
  if (!response.ok) throw Error(name)
  const bytes = new Uint8Array(await response.arrayBuffer())
  let font = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    font += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  }
  pdf.addFileToVFS(name, font)
  pdf.addFont(name, 'Lora', style)
}

function preserveSymbols(sheet: HTMLElement, pdf: jsPDF) {
  const font = pdf.setFont('Lora', 'normal').getFont().metadata
  const italic = pdf.setFont('Lora', 'italic').getFont().metadata
  const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  for (const node of nodes) {
    const parts: (string | HTMLElement)[] = []
    let start = 0
    for (const match of node.data.matchAll(/[^\x00-\x7f]/gu)) {
      const code = match[0].codePointAt(0)!
      if (font.characterToGlyph(code) && italic.characterToGlyph(code)) continue
      const index = match.index!
      const previous = parts.at(-1)
      if (start === index && previous instanceof HTMLElement)
        (previous.firstChild as Text).appendData(match[0])
      else {
        const symbol = document.createElement('span')
        symbol.className = 'printSymbol'
        symbol.textContent = match[0]
        parts.push(node.data.slice(start, index), symbol)
      }
      start = index + match[0].length
    }
    if (parts.length) node.replaceWith(...parts, node.data.slice(start))
  }
}

function pdfStream(pdf: jsPDF) {
  return pdf.internal as typeof pdf.internal & { write(command: string): void }
}

function fitWidthOnOpen(pdf: jsPDF) {
  pdf.setDisplayMode('fullwidth')
  // Papers and Evince can open at a named destination even when they ignore the PDF's OpenAction.
  pdf.internal.events.subscribe('putCatalog', () => {
    const firstPage = pdf.getPageInfo(1).objId
    const top = pdf.getVerticalCoordinateString(0)
    pdfStream(pdf).write(`/Dests << /FitWidth [${firstPage} 0 R /FitH ${top}] >>`)
  })
}

function drawSymbol(pdf: jsPDF, line: PdfText, x: number, y: number) {
  // ActualText lets readers copy the original Unicode for symbols painted by the system font.
  const stream = pdfStream(pdf)
  const unicode = line.text
    .split('')
    .map((unit) => unit.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('')
  stream.write('/Span << /ActualText <FEFF' + unicode + '> >> BDC')
  pdf.text(' ', x, y, {
    baseline: 'middle',
    horizontalScale: line.width / pdf.getTextWidth(' '),
    renderingMode: 'invisible',
  })
  stream.write('EMC')
}

function drawText(pdf: jsPDF, line: PdfText, margin: number, top: number) {
  if (line.code && /^[\x20-\x7e]+$/.test(line.text)) pdf.setFont('courier', 'normal')
  else pdf.setFont('Lora', line.italic ? 'italic' : 'normal')
  pdf.setFontSize(line.size * pdf.internal.scaleFactor)
  const x = margin + line.left
  const y = margin + (line.top + line.bottom) / 2 - top
  if (line.symbol) return drawSymbol(pdf, line, x, y)
  pdf.setTextColor(...line.color)
  if (line.bold) pdf.setDrawColor(...line.color).setLineWidth(line.size * 0.035)
  const width = pdf.getTextWidth(line.text)
  if (!width) return
  pdf.text(line.text, x, y, {
    baseline: 'middle',
    horizontalScale: line.width / width,
    renderingMode: line.bold ? 'fillThenStroke' : 'fill',
  })
  if (line.strike) {
    pdf
      .setDrawColor(...line.color)
      .setLineWidth(1)
      .line(x, y, x + line.width, y)
  }
}

function waitForImage(image: HTMLImageElement, signal: AbortSignal) {
  if (image.src && image.complete) return
  return new Promise<void>((resolve) => {
    const timeout = window.setTimeout(finish, 5000)
    function finish() {
      clearTimeout(timeout)
      image.removeEventListener('load', finish)
      image.removeEventListener('error', finish)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    image.addEventListener('load', finish)
    image.addEventListener('error', finish)
    signal.addEventListener('abort', finish)
  })
}

async function allowCancellation(signal: AbortSignal) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  signal.throwIfAborted()
}

function addListMarkers(body: HTMLElement) {
  for (const list of body.querySelectorAll('ul, ol')) {
    let number = list instanceof HTMLOListElement ? list.start : 1
    for (const item of list.children) {
      const label = list instanceof HTMLOListElement ? number++ + '.' : '•'
      if (item.querySelector(':scope > input, :scope > :is(p, .taskLabel) > input')) continue
      const marker = document.createElement('span')
      marker.className = 'printMarker'
      marker.textContent = label
      item.prepend(marker)
    }
  }
}

type ContentsLink = { entry: HTMLElement; heading: HTMLElement }

function linkContents(
  pdf: jsPDF,
  sheet: HTMLElement,
  links: ContentsLink[],
  pages: { top: number; bottom: number }[],
  margin: number,
) {
  const origin = sheet.getBoundingClientRect()
  for (const { entry, heading } of links) {
    const headingTop = heading.getBoundingClientRect().top - origin.top
    const destination = pages.findIndex((page) => headingTop < page.bottom)
    if (destination < 0) continue
    const rect = entry.getBoundingClientRect()
    for (const [index, page] of pages.entries()) {
      if (page.top >= rect.bottom - origin.top) break
      const top = Math.max(rect.top - origin.top, page.top)
      const bottom = Math.min(rect.bottom - origin.top, page.bottom)
      if (bottom <= top) continue
      pdf.setPage(index + 1)
      pdf.link(margin + rect.left - origin.left, margin + top - page.top, rect.width, bottom - top, {
        pageNumber: destination + 1,
        top: margin + headingTop - pages[destination].top,
      })
    }
  }
}

function add(parent: HTMLElement, tag: string, value: string) {
  const element = document.createElement(tag)
  element.textContent = value
  parent.append(element)
  return element
}

function addContents(sheet: HTMLElement, body: HTMLElement): ContentsLink[] {
  const headings = Array.from(
    body.querySelectorAll<HTMLElement>(':scope > :is(h1,h2,h3,h4,h5,h6)'),
  ).filter((heading) => heading.textContent.trim())
  if (!headings.length) return []
  const contents = add(sheet, 'div', '')
  contents.className = 'printContents'
  add(contents, 'h2', t('Table of contents'))
  const firstLevel = Math.min(...headings.map((heading) => Number(heading.tagName[1])))
  return headings.map((heading) => {
    const entry = add(contents, 'div', heading.textContent.trim())
    entry.style.marginLeft = (Number(heading.tagName[1]) - firstLevel) * 18 + 'px'
    return { entry, heading }
  })
}

function populateSheet(
  sheet: HTMLElement,
  note: Note,
  propertyOrder: string[],
  options: PdfOptions,
  width: number,
  height: number,
  imageLifetime: AbortSignal,
) {
  sheet.className = 'printNote export'
  sheet.style.width = width + 'px'
  sheet.style.setProperty('--page-height', height + 'px')
  if (options.title) add(sheet, 'h1', title(note.path))
  const labels = options.folderAndTags ? note.tags : []
  if (options.title || labels.length) {
    const tags = add(sheet, 'div', '')
    tags.className = 'printTags'
    for (const tag of labels) {
      const chip = add(tags, 'span', tag)
      chip.insertAdjacentHTML(
        'afterbegin',
        renderToStaticMarkup(createElement(tag === note.folder ? Folder : Tag)),
      )
    }
  }
  const body = renderMarkdown(note.body, note.path, { imageLifetime })
  const links = options.tableOfContents ? addContents(sheet, body) : []
  addListMarkers(body)
  sheet.append(body)
  if (options.properties) {
    const list = add(sheet, 'dl', '')
    for (const field of orderedProperties(note, propertyOrder)) {
      add(list, 'dt', field)
      add(list, 'dd', note.properties[field])
    }
    for (const [label, value] of noteDates(note.path)) {
      add(list, 'dt', label)
      add(list, 'dd', value)
    }
  }
  return links
}

export async function preparePdf(
  note: Note,
  propertyOrder: string[],
  options: PdfOptions,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const [{ jsPDF }, { default: canvas }] = await Promise.all([import('jspdf'), import('html2canvas')])
  signal.throwIfAborted()
  const pdf = new jsPDF({ unit: 'px', hotfixes: ['px_scaling'], compress: true, putOnlyUsedFonts: true })
  fitWidthOnOpen(pdf)
  const margin = 68
  const width = Math.floor(pdf.internal.pageSize.width - 2 * margin)
  const height = Math.floor(pdf.internal.pageSize.height - 2 * margin)
  const images = new AbortController()
  const sheet = document.createElement('div')
  const removeSheet = () => {
    images.abort()
    sheet.remove()
  }
  signal.addEventListener('abort', removeSheet)
  try {
    const links = populateSheet(sheet, note, propertyOrder, options, width, height, images.signal)
    document.body.append(sheet)
    await Promise.all([
      waitForCodeHighlights(sheet),
      ...Array.from(sheet.querySelectorAll('img'), (image) => waitForImage(image, signal)),
      loadFont(pdf, 'normal', signal),
      loadFont(pdf, 'italic', signal),
      document.fonts.load('16px Lora'),
      document.fonts.load('italic 16px Lora'),
    ])
    await allowCancellation(signal)
    preserveSymbols(sheet, pdf)
    const { text, pages, artwork } = measureNote(sheet, height)
    for (const [index, { top, bottom }] of pages.entries()) {
      if (index) pdf.addPage()
      if (artwork.some((item) => item.top < bottom && item.bottom > top)) {
        const page = await canvas(sheet, {
          y: top,
          width,
          height: bottom - top,
          scale: 1.5,
          backgroundColor: '#fff',
          onclone: (document, clone) => {
            // html2canvas also parses the body background and cannot read OKLCH colors.
            document.body.style.backgroundColor = '#fff'
            clone.classList.add('printArtwork')
          },
        })
        await allowCancellation(signal)
        pdf.addImage(page, 'PNG', margin, margin, width, bottom - top)
      }
      for (const line of text) {
        const middle = (line.top + line.bottom) / 2
        if (middle >= top && middle < bottom) drawText(pdf, line, margin, top)
      }
      if (options.pageNumbers && pages.length > 1) {
        const size = pdf.internal.pageSize
        pdf.setFont('Lora', 'normal').setFontSize(10).setTextColor('#53634f')
        pdf.text(String(index + 1), size.width / 2, size.height - margin / 2, {
          align: 'center',
          baseline: 'middle',
          horizontalScale: 1,
          renderingMode: 'fill',
        })
      }
      await allowCancellation(signal)
    }
    linkContents(pdf, sheet, links, pages, margin)
    const bytes = Array.from(new Uint8Array(pdf.output('arraybuffer')))
    await allowCancellation(signal)
    return bytes
  } finally {
    signal.removeEventListener('abort', removeSheet)
    removeSheet()
  }
}
